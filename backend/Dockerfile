# Playwright's official image ships Chromium + every system dependency it needs.
# The image tag MUST match the playwright version in requirements.txt.
FROM mcr.microsoft.com/playwright/python:v1.49.0-jammy

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    DATA_DIR=/data

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY entrypoint.sh ./entrypoint.sh
RUN chmod +x ./entrypoint.sh

# entrypoint starts as root only to fix /data ownership, then drops to the
# unprivileged "pwuser" account so Chromium never runs as root.
EXPOSE 8000
CMD ["./entrypoint.sh"]
