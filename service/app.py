"""Run: uvicorn service.app:app --host 0.0.0.0 --port 8000 --workers 1."""
from collections import deque
from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path
import secrets
import threading
import time
import uuid

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from service.runtime import load_runtime
from service.schemas import ForecastRequest, ForecastResponse

LOG = logging.getLogger('nito.api')
DEFAULT_ARTIFACT = Path(__file__).resolve().parents[1] / 'artifacts' / 'synthetic-stmamba-v1'


class RequestLimits:
    """Bound streamed bodies and total forecast rate for one process. No client IP trust."""
    def __init__(self, app, max_bytes=262144, per_minute=30):
        self.app, self.max_bytes, self.per_minute = app, max_bytes, per_minute
        self.calls = deque()

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http' or scope['method'] != 'POST':
            return await self.app(scope, receive, send)
        if scope['path'] == '/v1/forecast' or scope['path'].startswith('/v1/india/'):
            now = time.monotonic()
            while self.calls and now - self.calls[0] > 60:
                self.calls.popleft()
            if len(self.calls) >= self.per_minute:
                return await JSONResponse({'error': {'code': 'rate_limited', 'message': 'Shared demo limit reached; retry later.'}},
                                          status_code=429, headers={'Retry-After': '60'})(scope, receive, send)
            self.calls.append(now)
        chunks, size = [], 0
        while True:
            message = await receive()
            if message['type'] == 'http.disconnect':
                return
            chunk = message.get('body', b'')
            size += len(chunk)
            if size > self.max_bytes:
                return await JSONResponse({'error': {'code': 'body_too_large', 'message': 'Maximum request body is 256 KiB.'}},
                                          status_code=413)(scope, receive, send)
            chunks.append(chunk)
            if not message.get('more_body', False):
                break
        sent = False

        async def replay():
            nonlocal sent
            if not sent:
                sent = True
                return {'type': 'http.request', 'body': b''.join(chunks), 'more_body': False}
            return await receive()
        await self.app(scope, replay, send)


def create_app(artifact_dir=None, rate_limit=30):
    @asynccontextmanager
    async def lifespan(app):
        app.state.runtime = None
        try:
            app.state.runtime = load_runtime(artifact_dir or os.environ.get('ARTIFACT_DIR', DEFAULT_ARTIFACT))
        except Exception:
            LOG.exception('Artifact failed startup validation')
        yield
        app.state.runtime = None

    app = FastAPI(title='Nito Zenin Traffic Forecast API', version='1.0.0', lifespan=lifespan,
                  description='Research demo. The bundled model is synthetic-trained, not real-traffic validated. '
                              'No live traffic feed or navigation. All forecast matrices are [horizon, sensor].')
    app.state.runtime = None
    if os.environ.get('INDIA_DIR'):
        from service.india import routes
        app.include_router(routes(os.environ['INDIA_DIR']))
    app.add_middleware(RequestLimits, per_minute=rate_limit)
    origins = os.environ.get('CORS_ORIGINS', 'https://akrist-rai.github.io,http://localhost:3000,http://127.0.0.1:3000')
    app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in origins.split(',') if o.strip()],
                       allow_methods=['GET', 'POST'], allow_headers=['Content-Type', 'X-API-Key'],
                       expose_headers=['X-Request-ID'], allow_credentials=False)
    capacity = threading.BoundedSemaphore(2)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        details = [{'field': '.'.join(map(str, e['loc'])), 'message': e['msg']} for e in exc.errors()]
        return JSONResponse({'error': {'code': 'invalid_request', 'message': 'Request validation failed', 'details': details}}, status_code=422)

    @app.exception_handler(HTTPException)
    async def http_error(request, exc):
        return JSONResponse({'error': exc.detail if isinstance(exc.detail, dict) else {'code': 'request_failed', 'message': str(exc.detail)}},
                            status_code=exc.status_code, headers=exc.headers)

    def runtime():
        if app.state.runtime is None:
            raise HTTPException(503, {'code': 'model_unavailable', 'message': 'Model is not ready.'})
        return app.state.runtime

    def require_model(model_id):
        engine = runtime()
        if model_id != engine.manifest['model_id']:
            raise HTTPException(404, {'code': 'unknown_model', 'message': 'Choose a model_id from /v1/models.'})
        return engine

    @app.get('/healthz', tags=['Operations'])
    def health():
        return {'status': 'ok'}

    @app.get('/readyz', tags=['Operations'])
    def ready():
        engine = runtime()
        return {'status': 'ready', 'model_id': engine.manifest['model_id']}

    @app.get('/v1/models', tags=['Models'])
    def models():
        return {'models': [runtime().manifest]}

    @app.get('/v1/examples/{model_id}', tags=['Models'])
    def example(model_id: str):
        return require_model(model_id).example()

    @app.post('/v1/forecast', response_model=ForecastResponse, tags=['Forecasts'])
    def forecast(payload: ForecastRequest, request: Request):
        expected_key = os.environ.get('API_KEY')
        if expected_key and not secrets.compare_digest(request.headers.get('X-API-Key', ''), expected_key):
            raise HTTPException(401, {'code': 'unauthorized', 'message': 'A valid X-API-Key is required.'})
        engine = require_model(payload.model_id)
        if not capacity.acquire(blocking=False):
            raise HTTPException(429, {'code': 'busy', 'message': 'Inference capacity is busy; retry later.'}, headers={'Retry-After': '2'})
        request_id, start = str(uuid.uuid4()), time.perf_counter()
        try:
            result = engine.predict(payload)
            result['request_id'] = request_id
            LOG.info('request_id=%s model=%s status=200 duration_ms=%.1f', request_id, payload.model_id, (time.perf_counter()-start)*1000)
            return JSONResponse(result | {'observed_at': result['observed_at'].isoformat(),
                                        'forecast_timestamps': [x.isoformat() for x in result['forecast_timestamps']]},
                                headers={'X-Request-ID': request_id})
        except ValueError as exc:
            raise HTTPException(422, {'code': 'invalid_history', 'message': str(exc)}) from exc
        except Exception as exc:
            LOG.exception('Inference failed request_id=%s', request_id)
            raise HTTPException(503, {'code': 'inference_failed', 'message': 'Inference failed; retry later.'}) from exc
        finally:
            capacity.release()

    return app


app = create_app()
