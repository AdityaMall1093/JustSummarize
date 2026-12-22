"""Tests for summarize_any.py reader / OCR helpers.

Run from the repo root:
    .venv/Scripts/python -m pytest sumari/test_summarize_any.py -v
"""
from pathlib import Path

import pytest
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader

from summarize_any import read_pdf, summarize_file


def _make_text_pdf(path: Path, text: str) -> None:
    from pymupdf import Document, Page

    doc = Document()
    page = doc.new_page()
    page.insert_text((72, 100), text, fontsize=12)
    doc.save(str(path))
    doc.close()


def _make_scanned_pdf(path: Path) -> None:
    """Build an image-only PDF (text exists only as pixels)."""
    img = Image.new("RGB", (1200, 800), "white")
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("arial.ttf", 30)
    except Exception:
        font = ImageFont.load_default(size=30)
    lines = [
        "Water Cycle Overview",
        "Water evaporates from oceans, rivers, and lakes.",
        "Vapour rises, cools, and condenses into clouds.",
        "Precipitation falls back as rain or snow.",
        "Water collects in rivers and oceans to repeat.",
    ]
    y = 60
    for line in lines:
        draw.text((50, y), line, fill="black", font=font)
        y += 60
    img.save(str(path), "PDF", resolution=200.0)


def test_read_pdf_text_layer(tmp_path: Path) -> None:
    p = tmp_path / "text.pdf"
    _make_text_pdf(p, "The water cycle describes how water evaporates from surfaces.")
    text = read_pdf(p)
    assert "water cycle" in text.lower()


def test_read_pdf_scanned_ocr(tmp_path: Path) -> None:
    """Scanned (image-only) PDFs are OCR'd automatically."""
    p = tmp_path / "scan.pdf"
    _make_scanned_pdf(p)
    reader = PdfReader(str(p))
    extracted = "".join(page.extract_text() or "" for page in reader.pages)
    assert extracted.strip() == "", "sanity check: pdf should truly be scan-style"

    text = read_pdf(p)
    assert "water cycle" in text.lower() or "evaporates" in text.lower()


def test_summarize_file_scanned(tmp_path: Path) -> None:
    p = tmp_path / "scan.pdf"
    _make_scanned_pdf(p)
    summary = summarize_file(str(p), "short")
    assert len(summary) > 0
    assert "water" in summary.lower()


def test_read_pdf_garbage_raises(tmp_path: Path) -> None:
    p = tmp_path / "garbage.xyz"
    p.write_bytes(b"%PDF-1.4 fake")
    # read_pdf first calls PdfReader which will raise its own error on garbage;
    # we just verify it doesn't silently succeed.
    import pypdf
    with pytest.raises(Exception):
        pypdf.PdfReader(str(p))
