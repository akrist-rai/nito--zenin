import json
from datetime import datetime

from india.gate import IST
from india.status_snapshot import REQUIRED_PAIRS, snapshot


def write_history(root, city, moments):
    folder = root / city / "history"
    folder.mkdir(parents=True)
    for moment in moments:
        stamp = int(moment.timestamp())
        (folder / f"{stamp}.json").write_text(
            json.dumps(dict(city=city, source_updated=stamp, collected=stamp + 60, rows={}))
        )


def at(day, hour, minute=0):
    return datetime(2026, 12, day, hour, minute, tzinfo=IST)


def test_counts_pairs_and_day_parts_without_reading_rows(tmp_path):
    # Snapshots 70 minutes apart (the pair rule needs 60-80) give 3 usable pairs, all in day-part 2.
    write_history(tmp_path, "delhi", [at(21, 12), at(21, 13, 10), at(21, 14, 20), at(21, 15, 30)])
    result = snapshot(tmp_path, now=at(21, 16))
    assert result["required_pairs"] == REQUIRED_PAIRS == 72
    assert result["generated_at"] == "2026-12-21T16:00+05:30"
    (city,) = result["cities"]
    assert city["city"] == "delhi"
    assert city["snapshots"] == 4
    assert city["usable_pairs"] == 3
    assert city["pairs_by_day_part"] == [0, 0, 3, 0, 0]
    assert city["first_source"] == "2026-12-21T12:00+05:30"
    assert city["last_source"] == "2026-12-21T15:30+05:30"
    assert city["tier"] == 0
    assert set(city) == {
        "city", "snapshots", "first_source", "last_source", "usable_pairs",
        "pairs_by_day_part", "days", "has_weekday", "has_weekend", "tier",
    }


def test_a_gap_breaks_the_chain_and_empty_folders_are_skipped(tmp_path):
    write_history(tmp_path, "mumbai", [at(21, 9), at(21, 10, 10), at(21, 15), at(21, 16, 10)])
    (tmp_path / "pune").mkdir()
    result = snapshot(tmp_path, now=at(21, 17))
    assert [c["city"] for c in result["cities"]] == ["mumbai"]
    assert result["cities"][0]["usable_pairs"] == 2
