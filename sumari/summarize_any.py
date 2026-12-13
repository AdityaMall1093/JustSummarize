"""Summarize PDF, text, and image files, or pasted text.

Run with no arguments for an interactive menu:
    python summarize_any.py

Or pass one or more files directly:
    python summarize_any.py report.pdf notes.txt photo.png

- Text files (.txt, .md): read directly
- PDF files: text extracted page by page with pypdf; scanned/image-only
  pages (no text layer) are rendered to images and OCR'd automatically
- Images: text extracted with OCR (RapidOCR, or Tesseract if installed);
  if the image has little or no text (a photo, for example), a short
  caption is generated with BLIP instead

Extracted text goes through the LangChain + BART map-reduce summarizer in
summarize_langchain.py (keep both files in the same folder).
"""

import sys
from pathlib import Path

import pytesseract
from PIL import Image
from pypdf import PdfReader

# Optional: OCR fallback for scanned/image-based PDFs.
# Preferred stack needs no system binaries: PyMuPDF renders pages and
# RapidOCR reads them. pdf2image (poppler) / pytesseract (Tesseract binary)
# are kept as fallbacks when those programs happen to be installed.
try:
    from pdf2image import convert_from_path

    _PDF2IMAGE_OK = True
except ImportError:
    _PDF2IMAGE_OK = False

try:
    import pymupdf as fitz  # PyMuPDF (formerly imported as fitz)

    _PYMUPDF_OK = True
except ImportError:
    try:
        import fitz

        _PYMUPDF_OK = True
    except ImportError:
        _PYMUPDF_OK = False

try:
    from rapidocr_onnxruntime import RapidOCR

    _RAPIDOCR_OK = True
except ImportError:
    _RAPIDOCR_OK = False

try:
    from .summarize_langchain import summarize
except ImportError:
    from summarize_langchain import summarize

# Windows: use the default Tesseract install location if it isn't on PATH
_WIN_TESSERACT = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
if sys.platform == "win32" and _WIN_TESSERACT.exists():
    pytesseract.pytesseract.tesseract_cmd = str(_WIN_TESSERACT)

TEXT_EXTS = {".txt", ".md", ".text"}
PDF_EXTS = {".pdf"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".bmp", ".tiff", ".webp"}

MIN_OCR_CHARS = 50  # below this, treat the image as a photo and caption it

_captioner = None
_rapidocr = None


def _get_rapidocr():
    global _rapidocr
    if _rapidocr is None:
        _rapidocr = RapidOCR()
    return _rapidocr


def _ocr_image(image: Image.Image) -> str:
    """OCR one PIL image. Tries RapidOCR first, then the Tesseract binary."""
    errors = []

    if _RAPIDOCR_OK:
        try:
            import numpy as np

            result, _ = _get_rapidocr()(np.array(image.convert("RGB")))
            if not result:
                return ""
            # Sort boxes top-to-bottom, left-to-right for natural reading order
            def _key(item):
                box = item[0]
                return (min(p[1] for p in box), min(p[0] for p in box))

            return "\n".join(text for _, text, _ in sorted(result, key=_key)).strip()
        except Exception as e:
            errors.append(f"RapidOCR: {e}")

    try:
        return pytesseract.image_to_string(image).strip()
    except Exception as e:
        errors.append(f"Tesseract: {e}")

    raise RuntimeError(
        "OCR isn't available. Install it with: pip install rapidocr-onnxruntime "
        "(no system program needed), or install Tesseract. "
        + " | ".join(errors)
    )


# ---------- Readers ----------

def read_text_file(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="ignore")


def _pdf_page_images(path: Path) -> list[list[Image.Image]]:
    """Return one list of images per PDF page (for OCR of scanned pages).

    Tries, in order: PyMuPDF page rendering, images embedded in the PDF
    (typical for scans), then pdf2image/poppler if available.
    """
    if _PYMUPDF_OK:
        try:
            doc = fitz.open(str(path))
            pages: list[list[Image.Image]] = []
            for page in doc:
                pix = page.get_pixmap(dpi=200)
                img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
                pages.append([img])
            doc.close()
            if pages:
                return pages
        except Exception:
            pass

    # Embedded images — scanned PDFs usually store one image per page
    try:
        reader = PdfReader(str(path))
        pages = []
        for page in reader.pages:
            imgs = []
            for embedded in page.images:
                try:
                    imgs.append(embedded.image.convert("RGB"))
                except Exception:
                    continue
            pages.append(imgs)
        if any(pages):
            return pages
    except Exception:
        pass

    if _PDF2IMAGE_OK:
        images = convert_from_path(str(path))
        return [[img.convert("RGB")] for img in images]

    raise RuntimeError(
        "Couldn't render this PDF's pages to images. Install PyMuPDF with: "
        "pip install pymupdf"
    )


def read_pdf(path: Path) -> str:
    reader = PdfReader(str(path))
    page_texts = [(page.extract_text() or "").strip() for page in reader.pages]

    # Pages with a real text layer keep it; scanned pages fall back to OCR,
    # so mixed PDFs (some text pages, some scanned) also work.
    if any(len(t) >= 20 for t in page_texts) and all(
        len(t) >= 20 or not t for t in page_texts
    ):
        return "\n".join(t for t in page_texts if t).strip()

    try:
        page_images = _pdf_page_images(path)
    except Exception as e:
        raise ValueError(
            "No readable text found in this PDF and its pages couldn't be "
            f"rendered for OCR: {e}"
        ) from e

    out: list[str] = []
    ocr_errors: list[str] = []
    for i, text in enumerate(page_texts):
        if len(text) >= 20:
            out.append(text)
            continue
        images = page_images[i] if i < len(page_images) else []
        for img in images:
            try:
                t = _ocr_image(img)
            except Exception as e:
                ocr_errors.append(str(e))
                continue
            if t:
                out.append(t)
                break  # first image that reads well is the page scan

    combined = "\n".join(out).strip()
    if combined:
        return combined

    detail = f" OCR failed: {ocr_errors[-1]}" if ocr_errors else ""
    raise ValueError(
        "No text found in this PDF, and OCR couldn't read its pages."
        f"{detail} Try a clearer scan, or upload a page as an image instead."
    )


def caption_image(image: Image.Image) -> str:
    """Describe an image with BLIP (loaded only when needed)."""
    global _captioner
    if _captioner is None:
        from transformers import BlipForConditionalGeneration, BlipProcessor

        name = "Salesforce/blip-image-captioning-base"
        _captioner = (
            BlipProcessor.from_pretrained(name),
            BlipForConditionalGeneration.from_pretrained(name),
        )
    processor, blip = _captioner
    inputs = processor(images=image, return_tensors="pt")
    output_ids = blip.generate(**inputs, max_new_tokens=40)
    return processor.decode(output_ids[0], skip_special_tokens=True).strip()


def summarize_image(path: Path, length: str = "medium") -> str:
    image = Image.open(path).convert("RGB")
    try:
        text = _ocr_image(image)
    except Exception:
        text = ""

    if len(text) >= MIN_OCR_CHARS:
        return summarize(text, length)

    # Little or no text: describe what the image shows instead
    return f"Image description: {caption_image(image)}"


def summarize_file(path_str: str, length: str = "medium") -> str:
    path = Path(path_str)
    if not path.is_file():
        raise FileNotFoundError(f"File not found: {path}")

    ext = path.suffix.lower()
    if ext in TEXT_EXTS:
        return summarize(read_text_file(path), length)
    if ext in PDF_EXTS:
        return summarize(read_pdf(path), length)
    if ext in IMAGE_EXTS:
        return summarize_image(path, length)

    raise ValueError(f"Unsupported file type: {ext}")


# ---------- User input ----------

def clean_path(raw: str) -> str:
    """Remove quotes added by drag-and-drop or 'Copy as path'."""
    return raw.strip().strip('"').strip("'")


def browse_for_file(exts: set[str]) -> str:
    """Open a file-picker window. Returns '' if unavailable or cancelled."""
    try:
        import tkinter as tk
        from tkinter import filedialog

        root = tk.Tk()
        root.withdraw()
        root.attributes("-topmost", True)
        patterns = " ".join(f"*{e}" for e in sorted(exts))
        path = filedialog.askopenfilename(filetypes=[("Supported files", patterns)])
        root.destroy()
        return path
    except Exception:
        print("File browser isn't available here. Please type the path instead.")
        return ""


def ask_for_file(kind: str, exts: set[str]) -> str | None:
    prompt = f"Enter the {kind} path (or drag the file here), or press Enter to browse: "
    raw = clean_path(input(prompt))
    if not raw:
        raw = browse_for_file(exts)
    if not raw:
        print("No file chosen.")
        return None
    if Path(raw).suffix.lower() not in exts:
        print(f"That doesn't look like a {kind} file (expected: {', '.join(sorted(exts))}).")
        return None
    return raw


def read_pasted_text() -> str:
    print("Paste your text below. When finished, type END on a new line and press Enter.")
    lines = []
    while True:
        try:
            line = input()
        except EOFError:
            break
        if line.strip().upper() == "END":
            break
        lines.append(line)
    return "\n".join(lines).strip()


def show(summary: str) -> None:
    print("\n" + "=" * 60)
    print("SUMMARY")
    print("=" * 60)
    print(summary)
    print("=" * 60 + "\n")


MENU = """
What do you want to summarize?
  1) PDF file
  2) Text file
  3) Paste text
  4) Image (text is read with OCR, or the image is described)
  5) Quit
"""


def interactive() -> None:
    while True:
        print(MENU)
        choice = input("Choose 1-5: ").strip().lower()

        if choice in {"5", "q", "quit", "exit"}:
            print("Goodbye!")
            return

        try:
            if choice == "1":
                path = ask_for_file("PDF", PDF_EXTS)
                result = summarize_file(path) if path else None
            elif choice == "2":
                path = ask_for_file("text", TEXT_EXTS)
                result = summarize_file(path) if path else None
            elif choice == "3":
                text = read_pasted_text()
                if not text:
                    print("Nothing was pasted.")
                    continue
                result = summarize(text)
            elif choice == "4":
                path = ask_for_file("image", IMAGE_EXTS)
                result = summarize_file(path) if path else None
            else:
                print("Please enter a number from 1 to 5.")
                continue

            if result:
                print("\nSummarizing... (the first run can take a while)")
                show(result)
        except Exception as e:  # keep the menu running after any error
            print(f"\nCould not summarize: {e}\n")


if __name__ == "__main__":
    try:
        if len(sys.argv) > 1:
            for arg in sys.argv[1:]:
                print(f"\n--- {arg} ---")
                print(summarize_file(clean_path(arg)))
        else:
            interactive()
    except KeyboardInterrupt:
        print("\nStopped.")
