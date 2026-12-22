import json
from importlib import import_module

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")
pytest.importorskip("requests")
from fastapi.testclient import TestClient

from india.observe import metrics


@pytest.fixture(params=["web.server", "nito-zenin.web.server"])
def server(request):
    """Both previews should honour the same planner and coordination contracts."""
    return import_module(request.param)


def test_plan_modes_time_and_coverage(tmp_path, monkeypatch, server):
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
    # Broken optional control data must not hide a valid corridor snapshot.
    (tmp_path / "bengaluru-osm.json").write_text("{")
    with TestClient(server.app) as c:
        assert c.get("/api/cities").json() == ["bengaluru"]
        assert set(c.get("/api/cities?include_empty=true").json()) == set(server.BOXES)
        network = c.get("/api/bengaluru/network").json()
        assert network["rows"] == rows and network["controls"] == []
        assert c.get("/api/bogus/network").status_code == 404
        endpoint = "/api/bengaluru/plan"
        payload = dict(origin="a", destination="c", stamp=900)
        plan = c.post(endpoint, json=payload).json()
        costs = plan["paths"]
        assert sum(plan["coordination"]["counts"].values()) == 36
        assert plan["coordination"]["capacity"] == 24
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


def test_refresh_requires_explicit_request_and_keeps_old_data(tmp_path, monkeypatch, server):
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


def test_local_coordination_without_city_files(tmp_path, monkeypatch, server):
    monkeypatch.setattr(server, "STORE", tmp_path)
    endpoint = "/api/coordination"
    with TestClient(server.app) as c:
        assert c.get(endpoint + "/replay?event=shift").json()["scope"] == "synthetic"
        assert c.get(endpoint + "/replay?demand=121").status_code == 422
        payload = dict(
            links={"J": dict(seconds=15, capacity=5, background=2)},
            batches=[dict(trips=8, routes={"A": ["J"]})],
        )
        result = c.post(endpoint + "/allocate", json=payload).json()
        assert result["counts"] == {"A": 8} and result["overflow_trips"] == 5
        for path in [["unknown"], ["J", "J"], []]:
            payload["batches"][0]["routes"]["A"] = path
            assert c.post(endpoint + "/allocate", json=payload).status_code == 422
    assert not list(tmp_path.iterdir())


@pytest.mark.parametrize(
    "site, planner, guide, backend",
    [
        (None, "web/dist", "docs/nito-zenin/out", "web.server:app"),
        ("nito-zenin", None, "nito-zenin/build", "nito-zenin.web.server:app"),
    ],
)
def test_preview_pairs_matching_backend_and_guide(tmp_path, site, planner, guide, backend):
    from scripts.preview_sites import preview_targets

    export = tmp_path / guide
    export.mkdir(parents=True)
    if planner:
        (tmp_path / planner).mkdir(parents=True)
        (tmp_path / planner / "index.html").write_text("planner")
    with pytest.raises(SystemExit, match="Build the site first"):
        preview_targets(tmp_path, site)
    (export / "index.html").write_text("guide")
    assert preview_targets(tmp_path, site) == (backend, export)


def test_combined_preview_starts_koa_from_the_app_folder(tmp_path, monkeypatch):
    from scripts import preview_sites

    monkeypatch.setattr(preview_sites.shutil, "which", lambda name: None)
    with pytest.raises(SystemExit, match="Bun is required"):
        preview_sites.koa_command(tmp_path)
    monkeypatch.setattr(preview_sites.shutil, "which", lambda name: "/usr/bin/bun")
    assert preview_sites.koa_command(tmp_path) == (["/usr/bin/bun", "run", "server/index.ts"], tmp_path)


def test_plan_server_reads_the_overview_maps_from_the_app_static_folder():
    from importlib import import_module

    server = import_module("nito-zenin.web.server")
    assert server.MAPS.parts[-2:] == ("static", "maps")
    assert (server.MAPS / "india.json").is_file() and (server.MAPS / "bengaluru-day.webp").is_file()
    # the planner pages are Koa's: a bare create_app() serves no static folder
    assert [route.path for route in server.create_app().routes if getattr(route, "name", "") == "app"] == []


def test_unreadable_city_file_is_reported_without_blocking_replay(tmp_path, monkeypatch, server):
    monkeypatch.setattr(server, "STORE", tmp_path)
    city = tmp_path / "delhi"
    city.mkdir()
    with TestClient(server.app) as client:
        for invalid in ("{", "[]", '{"city":"delhi","schema":1}'):
            (city / "snapshot.json").write_text(invalid)
            assert client.get("/api/delhi/network").status_code == 503
        assert client.get("/api/coordination/replay?demand=0").status_code == 200
