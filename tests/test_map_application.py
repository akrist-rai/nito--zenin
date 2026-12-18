import json

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")
pytest.importorskip("requests")
from fastapi.testclient import TestClient

from india.observe import metrics
from web import server


def test_plan_modes_time_and_coverage(tmp_path, monkeypatch):
    root = tmp_path / "bengaluru"
    root.mkdir()
    monkeypatch.setattr(server, "STORE", tmp_path)
    monkeypatch.setattr(server, "MAPS", tmp_path)
    (tmp_path / "india.json").write_text(
        json.dumps({"bengaluru": {"center": [77.5, 13, 4000], "places": []}})
    )

    def row(key, speed, forecast):
        return dict(
            id="bengaluru:" + key,
            length_m=1000,
            speed=speed,
            next_hour_kmh=forecast,
            free=50,
            profile=[20] * 21 + [None] * 3,
            signal=[[31, 5.5]],
            bump=[],
            **metrics(speed, 50, 20, 1000),
        )

    rows = [row("a|b", 30, 15), row("b|c", 30, 10), row("a|c", 5, 40)]
    (root / "snapshot.json").write_text(
        json.dumps(
            dict(schema=1, city="bengaluru", source_updated=900, rows=rows, ist="2026-12-17T15:36:48+05:30")
        )
    )
    with TestClient(server.app) as c:
        assert c.get("/api/cities").json() == ["bengaluru"]
        assert set(c.get("/api/cities?include_empty=true").json()) == set(server.BOXES)
        assert c.get("/api/bengaluru/network").json()["rows"] == rows
        assert c.get("/api/bogus/network").status_code == 404
        endpoint = "/api/bengaluru/plan"
        payload = dict(origin="a", destination="c", stamp=900)
        costs = c.post(endpoint, json=payload).json()["paths"]
        assert costs["time"]["seconds"] == 240 and costs["time"]["signal"] == 1
        assert costs["time"]["profile"][21] is None
        assert costs["time"]["observed_seconds"] == 240
        assert costs["time"]["forecast_seconds"] == 600
        forecast = c.post(endpoint, json=dict(payload, period="forecast")).json()["paths"]
        assert forecast["time"]["seconds"] == 90
        assert forecast["time"]["observed_seconds"] == 720
        assert forecast["time"]["forecast_seconds"] == 90
        assert forecast["time"]["delay"] == 18
        assert c.post(endpoint, json=dict(payload, period="typical", hour=21)).status_code == 422
        assert c.post(endpoint, json=dict(payload, stamp=30)).status_code == 409
        assert c.post(endpoint, json=dict(payload, origin="z")).status_code == 422
        assert c.post(endpoint, json=dict(payload, idle=2)).status_code == 422


def test_refresh_requires_explicit_request_and_keeps_old_data(tmp_path, monkeypatch):
    monkeypatch.setattr(server, "STORE", tmp_path)
    monkeypatch.setattr(server, "last_refresh", {})

    def broken(*args):
        raise ValueError("stale")

    monkeypatch.setattr(server, "collect", broken)
    with TestClient(server.app) as c:
        url = "/api/bengaluru/collect"
        assert c.post(url).status_code == 403
        assert c.post(url, headers={"x-nito-refresh": "1"}).status_code == 503
        assert c.post(url, headers={"x-nito-refresh": "1"}).status_code == 429
        assert not list(tmp_path.glob("**/snapshot.json"))
