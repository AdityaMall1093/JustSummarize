#!/usr/bin/env bash
# JustSummarizer - one-command startup for backend + frontend.
#   ./start.sh        # backend (8000) + frontend (3000) together
#   ./start.sh back   # backend only
#   ./start.sh front  # frontend only

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/sumari"
FRONTEND_DIR="$ROOT_DIR/Frontend"
VENV_PYTHON="$BACKEND_DIR/.venv/Scripts/python.exe"
NODE_BIN="$(command -v node || true)"

usage() {
  echo "Usage: $0 [back|front|both]"
  echo "  back   - start only the FastAPI backend on port 8000"
  echo "  front  - start only the Next.js frontend on port 3000"
  echo "  both   - start both (default)"
}

backend() {
  if [ ! -x "$VENV_PYTHON" ]; then
    echo "ERROR: venv python not found at $VENV_PYTHON" >&2
    exit 1
  fi
  echo "==> Starting JustSummarizer backend on port 8000..."
  (cd "$BACKEND_DIR" && "$VENV_PYTHON" -m uvicorn api:app --port 8000)
}

frontend() {
  if [ -z "$NODE_BIN" ]; then
    echo "ERROR: node not found on PATH" >&2
    exit 1
  fi
  echo "==> Starting JustSummarizer frontend on port 3000..."
  (cd "$FRONTEND_DIR" && npm run dev)
}

mode="${1:-both}"
case "$mode" in
  back)
    backend
    ;;
  front)
    frontend
    ;;
  both)
    backend &
    BACK_PID=$!
    frontend &
    FRONT_PID=$!
    echo "==> Both services started (backend PID $BACK_PID, frontend PID $FRONT_PID)."
    echo "    Backend:   http://localhost:8000"
    echo "    Frontend:  http://localhost:3000"
    echo "    Press Ctrl+C to stop both."
    wait
    ;;
  *)
    usage
    exit 1
    ;;
esac
