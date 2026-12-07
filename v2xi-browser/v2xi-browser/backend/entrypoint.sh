#!/bin/sh
set -e
mkdir -p "${DATA_DIR:-/data}" 2>/dev/null || true
chown -R pwuser:pwuser "${DATA_DIR:-/data}" 2>/dev/null || true
exec runuser -u pwuser -- env HOME=/home/pwuser \
  uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" --proxy-headers --forwarded-allow-ips="*"
