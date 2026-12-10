FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/models

WORKDIR /app

COPY requirements.txt .

RUN pip install --no-cache-dir \
    --disable-pip-version-check \
    --timeout 60 \
    --retries 3 \
    --index-url https://pypi.org/simple/ \
    -r requirements.txt

COPY . .

RUN useradd -m app && \
    mkdir -p /models && \
    chown -R app /app /models

USER app

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
    CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://localhost:8000/api/health').status==200 else 1)"

CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
