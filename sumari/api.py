"""FastAPI backend for the JustSummarizer UI.

Start it from the folder that holds summarize_any.py and summarize_langchain.py:
    python -m uvicorn api:app --port 8000

The model loads when the server starts, so wait for
"Application startup complete" before using the web page.
"""

import tempfile
import threading
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool

try:
    from .summarize_any import IMAGE_EXTS, PDF_EXTS, TEXT_EXTS, summarize_file
    from .summarize_langchain import summarize
except ImportError:
    from summarize_any import IMAGE_EXTS, PDF_EXTS, TEXT_EXTS, summarize_file
    from summarize_langchain import summarize

ALLOWED_EXTS = TEXT_EXTS | PDF_EXTS | IMAGE_EXTS
MAX_UPLOAD_MB = 20
LENGTHS = {"short", "medium", "long"}

app = FastAPI(title="JustSummarizer API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# The model isn't built for several requests at once, so run one at a time
_model_lock = threading.Lock()


def _run_locked(fn, *args):
    with _model_lock:
        return fn(*args)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/models")
def list_models() -> dict:
    return {
        "models": [
            {
                "id": "facebook/bart-large-cnn",
                "name": "BART large (local, CPU)",
                "default": True,
            }
        ]
    }


@app.post("/summarize")
async def summarize_endpoint(
    file: UploadFile | None = File(default=None),
    text: str | None = Form(default=None),
    length: str = Form(default="medium"),
) -> dict:
    has_file = file is not None and bool(file.filename)
    has_text = bool(text and text.strip())

    if length not in LENGTHS:
        raise HTTPException(status_code=400, detail="length must be short, medium, or long.")

    if not has_file and not has_text:
        raise HTTPException(status_code=400, detail="Provide a file or some text.")

    try:
        if has_file:
            ext = Path(file.filename).suffix.lower()
            if ext not in ALLOWED_EXTS:
                allowed = ", ".join(sorted(ALLOWED_EXTS))
                raise HTTPException(
                    status_code=415,
                    detail=f"Unsupported file type '{ext}'. Allowed: {allowed}",
                )

            data = await file.read()
            if len(data) > MAX_UPLOAD_MB * 1024 * 1024:
                raise HTTPException(
                    status_code=413, detail=f"File is larger than {MAX_UPLOAD_MB} MB."
                )

            # ignore_cleanup_errors: Windows may still hold the file open briefly
            with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
                path = Path(tmp) / f"upload{ext}"
                path.write_bytes(data)
                summary = await run_in_threadpool(_run_locked, summarize_file, str(path), length)
            source = file.filename
        else:
            summary = await run_in_threadpool(_run_locked, summarize, text.strip(), length)
            source = "Pasted text"
    except HTTPException:
        raise
    except ValueError as e:  # e.g. PDF with no extractable text
        raise HTTPException(status_code=422, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Could not summarize: {e}")

    return {"summary": summary, "source": source}
