import copy
import json
import shutil
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from service.app import create_app, DEFAULT_ARTIFACT
from service.schemas import ForecastResponse
from service.runtime import ForecastRuntime


@pytest.fixture
def client():
    with TestClient(create_app(rate_limit=200)) as c:
        yield c


def example(client):
    return client.get('/v1/examples/synthetic-stmamba-v1').json()


def test_forecast_contract(client):
    assert client.get('/readyz').status_code == 200
    payload = example(client)
    response = client.post('/v1/forecast', json=payload)
    assert response.status_code == 200, response.text
    result = ForecastResponse.model_validate(response.json())
    assert result.data_kind == 'synthetic'
    assert np.array(result.point).shape == (12, 60)
    assert np.isfinite(result.point).all()
    assert np.all(np.array(result.lower) <= np.array(result.point))
    assert result.request_id == response.headers['x-request-id']
    assert result.warnings
    assert client.get('/openapi.json').status_code == 200


@pytest.mark.parametrize('change,status', [
    ({'model_id': 'missing'}, 404), ({'network_id': 'wrong'}, 422),
    ({'sensor_ids': ['wrong'] * 60}, 422), ({'observed_at': '2012-01-02T08:00:00'}, 422),
    ({'observed_at': '2012-01-02T08:01:00Z'}, 422), ({'units': 'kmh'}, 422),
    ({'speeds': [[None] * 60] * 12}, 422), ({'speeds': [[151.] * 60] * 12}, 422),
    ({'speeds': [[45.] * 59] * 12}, 422), ({'unknown_field': True}, 422),
])
def test_invalid_requests(client, change, status):
    assert client.post('/v1/forecast', json=example(client) | change).status_code == status


def test_missing_partial_and_limits(client):
    payload = example(client)
    payload['speeds'][0] = [None] * 60
    assert client.post('/v1/forecast', json=payload).status_code == 200
    assert client.post('/v1/forecast', content=b'x' * 262145).status_code == 413
    body = json.dumps(example(client)).replace('45.0', 'NaN', 1)
    assert 'NaN' in body
    assert client.post('/v1/forecast', content=body, headers={'content-type': 'application/json'}).status_code == 422


def test_rate_limit():
    with TestClient(create_app(rate_limit=1)) as c:
        p = example(c)
        assert c.post('/v1/forecast', json=p).status_code == 200
        assert c.post('/v1/forecast', json=p).status_code == 429


def test_checksum_and_readiness(tmp_path):
    with TestClient(create_app(tmp_path)) as c:
        assert c.get('/healthz').status_code == 200
        assert c.get('/readyz').status_code == 503
    for f in DEFAULT_ARTIFACT.iterdir():
        shutil.copy(f, tmp_path / f.name)
    with (tmp_path / 'model.onnx').open('ab') as f:
        f.write(b'changed')
    with pytest.raises(ValueError, match='checksum'):
        ForecastRuntime(tmp_path)


def test_api_key_and_cors(client, monkeypatch):
    monkeypatch.setenv('API_KEY', 'test-key')
    p = example(client)
    assert client.post('/v1/forecast', json=p).status_code == 401
    assert client.post('/v1/forecast', json=p, headers={'X-API-Key': 'test-key'}).status_code == 200
    r = client.options('/v1/forecast', headers={'Origin': 'https://akrist-rai.github.io', 'Access-Control-Request-Method': 'POST'})
    assert r.headers['access-control-allow-origin'] == 'https://akrist-rai.github.io'
