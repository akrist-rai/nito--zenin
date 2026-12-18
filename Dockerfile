FROM python:3.12-slim
WORKDIR /app
COPY requirements-api.txt .
RUN pip install --no-cache-dir -r requirements-api.txt && useradd --create-home --uid 1000 app
COPY service/__init__.py service/app.py service/runtime.py service/router.py service/schemas.py service/india.py ./service/
COPY india/__init__.py india/corridors.py ./india/
COPY artifacts/synthetic-stmamba-v1 ./artifacts/synthetic-stmamba-v1
USER app
ENV PORT=7860 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
EXPOSE 7860
CMD ["sh", "-c", "uvicorn service.app:app --host 0.0.0.0 --port ${PORT} --workers 1 --no-access-log"]
