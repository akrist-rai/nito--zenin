"""Network-free collection, validation, notebook and route contracts."""

import json
import time

import pytest

pytest.importorskip("sklearn")
pytest.importorskip("requests")

from india.corridors import Petrol, compare
from india.maps import BOXES
from india.models import future, review, temporal_pairs
from india.observe import digest, metrics, observe
from india.pipeline import archive, verify, write
from scripts.india_kaggle import build

CITY = "bengaluru"
NOW = 1797486131


def feed():
    return dict(
        city=CITY,
        when="now",
        now_window_min=60,
        window_days=7,
        freshness=dict(source_updated=NOW, ok=True),
        count=1,
        features=[
            dict(
                geometry=dict(type="LineString", coordinates=[[77.5, 13], [77.51, 13]]),
                properties=dict(
                    id="bengaluru:a|b",
                    length_m=1000,
                    buses_last_hour=4,
                    speed_kmph_now=10,
                    free_flow_kmph=20,
                    from_stop="</script><script>alert(1)</script>",
                    typical_kmph_by_hour=[15] * 24,
                ),
            )
        ],
    )


def test_geometry_and_missing_coverage():
    layer = dict(
        city=CITY, bbox=BOXES[CITY], nodes=[[77.505, 13.0001, "signal", 1], [77.5, 13.0003, "bump", 2]]
    )
    row = observe(CITY, feed(), layer, now=NOW)["rows"][0]
    assert row["signal"] == [[1, 11.1]]
    assert row["bump"] == []
    assert row["seconds"] == 360 and row["delay_s"] == 180 and row["tti"] == 2
    assert row["congestion"] == 50 and row["pattern"] == "unusually slow"
    assert observe(CITY, feed(), now=NOW)["rows"][0]["signal"] is None
    assert metrics(20, None, None, 1000)["congestion"] is None
    assert metrics(25, 20, 20, 1000)["delay_s"] == 0


def test_rejects_stale_duplicates_and_low_support():
    for now in (NOW - 121, NOW + 1801):
        with pytest.raises(ValueError, match="timestamp"):
            observe(CITY, feed(), now=now)
    bad = feed()
    bad["features"][0]["properties"]["buses_last_hour"] = 2
    with pytest.raises(ValueError, match="valid"):
        observe(CITY, bad, now=NOW)
    bad = feed()
    bad["features"] *= 2
    bad["count"] = 2
    with pytest.raises(ValueError, match="valid"):
        observe(CITY, bad, now=NOW)


def test_snapshot_integrity_history_and_safe_render(tmp_path):
    data = observe(CITY, feed(), now=NOW)
    write(tmp_path / "snapshot.json", data)
    write(tmp_path / "receipt.json", dict(city=CITY, job="one", sha256=digest(data)))
    with pytest.raises(ValueError, match="Mismatched"):
        verify(tmp_path, CITY, "two")
    assert verify(tmp_path, CITY, "one") == data
    write(tmp_path / "snapshot.json", dict(data, collected=NOW + 1))
    with pytest.raises(ValueError):
        verify(tmp_path, CITY)
    result = archive(data, tmp_path, now=NOW)
    assert result["next_hour"]["policy"] == "profile"
    assert archive(data, tmp_path, now=NOW)["status"] == "unchanged"
    assert len(list((tmp_path / CITY / "history").glob("*"))) == 1
    assert "</script><script>" not in (tmp_path / CITY / "index.html").read_text()


def test_time_pair_boundaries_and_model():
    def snap(t):
        return dict(
            city=CITY,
            source_updated=t,
            collected=t + 60,
            rows={str(i): [20, 500, 30, 22, 4, 24] for i in range(50)},
        )

    assert not list(temporal_pairs([snap(0), snap(3600), snap(9000)]))
    history = [snap(4200 * i) for i in range(32)]
    report = future(history)
    assert report["pairs"] == 31
    assert report["validation_mae_kmh"]["persistence"] == 0
    assert report["policy"] == "persistence"
    assert report["train_rows"] + report["audit_rows"] == 30 * 50
    assert future(history[:2])["policy"] == "profile"


def test_spatial_folds_and_review_eligibility():
    rows = []
    for i in range(300):
        pt = [77.4 + (i % 10) * 0.025, 13]
        rows.append(
            dict(
                line=[pt, pt],
                profile=[20 + i % 2 * 10] * 24,
                signal=[1] if i % 2 else [],
                bump=[],
                length_m=400,
            )
        )
    # Tiles must contain variation or there are no useful labels in the held-out geography.
    for i, row in enumerate(rows):
        row["signal"] = [1] if (i // 10) % 2 else []
        row["profile"] = [20 if row["signal"] else 35] * 24
    result = review(rows)
    assert result["signal"]["review_count"] == 20
    assert result["bump"]["status"].startswith("too few")
    assert all(not r["signal"] for r in rows if r["review"])


def test_corridor_costs_and_no_connectivity():
    def edge(key, length, speed):
        return dict(id=CITY + ":" + key, length_m=length, **metrics(speed, 40, 30, length))

    rows = [edge("a|b", 1000, 35), edge("b|c", 1000, 35), edge("a|c", 1500, 12)]
    result = compare(rows, "a", "c")
    assert result["time"]["metres"] == 2000 and result["distance"]["metres"] == 1500
    assert result["fuel"]["litres"] <= result["time"]["litres"]
    assert result["fuel"]["inr"] == result["fuel"]["litres"] * 100
    with pytest.raises(ValueError):
        compare(rows, "c", "a")
    with pytest.raises(ValueError):
        Petrol(efficiency=0)


def test_private_notebook_compiles_and_has_no_other_inputs(tmp_path):
    build(tmp_path / "kernel")
    meta = json.loads((tmp_path / "kernel/kernel-metadata.json").read_text())
    assert meta["is_private"] and not meta["enable_gpu"] and not meta["dataset_sources"]
    notebook = json.loads((tmp_path / "kernel" / meta["code_file"]).read_text())
    for cell in notebook["cells"]:
        if cell["cell_type"] == "code":
            compile("".join(cell["source"]), "india", "exec")


def test_india_api_opt_in_and_stale_guard(tmp_path, monkeypatch):
    pytest.importorskip("onnxruntime")
    from fastapi.testclient import TestClient

    from service.app import create_app

    monkeypatch.setenv("INDIA_DIR", str(tmp_path))
    monkeypatch.setenv("API_KEY", "test")
    data = observe(CITY, feed(), now=NOW)
    data["source_updated"] = int(time.time())
    archive(dict(data, collected=data["source_updated"]), tmp_path)
    with TestClient(create_app()) as client:
        url = "/v1/india/bengaluru/"
        assert client.get(url + "summary").status_code == 401
        client.headers["X-API-Key"] = "test"
        assert client.get(url + "summary").json()["rows"] == 1
        body = dict(origin="a", destination="b")
        assert client.post(url + "corridors", json=body).json()["costs"]["time"]["seconds"] == 360
        write(tmp_path / CITY / "snapshot.json", dict(data, source_updated=0))
        assert client.post(url + "corridors", json=body).status_code == 503


def test_archive_tracks_realised_forecasts(tmp_path):
    from scripts.kaggle_resume_watch import progress

    archive(observe(CITY, feed(), now=NOW), tmp_path, now=NOW)
    follow = feed()
    follow["freshness"]["source_updated"] += 4200
    result = archive(observe(CITY, follow, now=NOW + 4200), tmp_path, now=NOW + 4200)
    assert result["realised"]["mae_kmh"] == 5
    assert result["realised"]["outliers"] == 1
    assert progress(tmp_path, CITY)["pairs_needed"] == 71


def test_watcher_isolates_city_failures(tmp_path, monkeypatch):
    from argparse import Namespace
    from scripts import kaggle_resume_watch as watcher

    called = []

    def collect(args, work):
        called.append(args.city)
        if args.city == CITY:
            raise ValueError("stale")
        return {}

    monkeypatch.setattr(watcher, "india_cycle", collect)
    with pytest.raises(SystemExit, match=CITY):
        watcher.run_cities(Namespace(output=tmp_path, cycles=1), [CITY, "delhi"], tmp_path)
    assert called == [CITY, "delhi"]
