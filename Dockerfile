FROM python:3.13-slim AS backend

# 1) Install backend deps (venv so we don't pollute the image)
WORKDIR /app
COPY sumari/requirements.txt .
RUN python -m venv .venv && \
    .venv/bin/python -m pip install --no-cache-dir -r requirements.txt

# Copy backend code
COPY sumari/ ./sumari/

EXPOSE 8000
CMD [".venv/bin/python", "-m", "uvicorn", "api:app", "--port", "8000"]

FROM node:22-slim AS frontend

WORKDIR /app
COPY Frontend/package.json Frontend/package-lock.json* ./
RUN npm ci --omit=dev

COPY Frontend/ ./
# NOTE: Next.js collects telemetry on first run; set NEXT_TELEMETRY_DISABLE=1 for CI/Docker
ENV NEXT_TELEMETRY_DISABLE=1

EXPOSE 3000
CMD ["npm", "run", "dev"]

# Multi-stage combined image (optional; you can just run the two stages separately)
FROM python:3.13-slim AS combined
WORKDIR /app
COPY --from=backend /app/.venv /app/.venv
COPY --from=frontend /app/.next /app/.next  # optional: pre-built static files
COPY sumari/ ./sumari/
COPY Frontend/ ./Frontend/

EXPOSE 8000 3000
CMD [".venv/bin/python", "-m", "uvicorn", "api:app", "--port", "8000"] & \
    npx next dev --port 3000
