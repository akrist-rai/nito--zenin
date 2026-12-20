from datetime import datetime, timedelta, timezone

from india.gate import coverage, tier

IST = timezone(timedelta(hours=5, minutes=30))


def pair(year, month, day, hour, minute=0):
    """A temporal pair whose old observation is at the given IST wall-clock time."""
    t = datetime(year, month, day, hour, minute, tzinfo=IST).timestamp()
    return {"source_updated": t}, {"source_updated": t + 3600}


# 2026-03-02 is a Monday; 2026-03-07 is a Saturday.
def afternoon_weekday_pairs(n=12):
    return [pair(2026, 3, 2 + (i % 3), 11 + (i % 5), 10 * (i % 6)) for i in range(n)]


def spread(hours, day, count=1):
    return [pair(2026, 3, day, h, m) for h in hours for m in range(0, 60, 60 // count)]


def test_empty_pairs_are_tier_zero():
    assert tier([]) == 0
    assert coverage([]) == dict(windows=0, day_parts=frozenset(), days=0, has_weekday=False, has_weekend=False)


def test_afternoon_only_data_never_passes_tier_one():
    pairs = afternoon_weekday_pairs(12)
    cov = coverage(pairs)
    assert cov["windows"] == 12
    assert cov["day_parts"] == frozenset({2})
    assert cov["has_weekday"] and not cov["has_weekend"]
    assert tier(pairs) == 0


def test_tier_one_needs_four_day_parts_and_weekend():
    weekday = spread([1, 7, 12, 17, 22], day=2, count=2)  # Monday, all 5 parts, 10 windows
    assert coverage(weekday)["windows"] == 10
    assert tier(weekday) == 0  # no weekend
    weekend = weekday + [pair(2026, 3, 7, 12)]
    assert tier(weekend) == 1
    three_parts = spread([1, 7, 12], day=2, count=4) + [pair(2026, 3, 7, 12)]
    assert coverage(three_parts)["windows"] >= 10
    assert tier(three_parts) == 0  # only 3 day-parts
    four_parts = spread([1, 7, 12, 17], day=2, count=3) + [pair(2026, 3, 7, 12)]
    assert tier(four_parts) == 1


def test_tier_two_needs_three_distinct_days():
    two_days = spread([1, 7, 12, 17, 22], day=2, count=5) + spread([2, 8, 13], day=7, count=2)
    cov = coverage(two_days)
    assert cov["windows"] >= 24 and cov["days"] == 2
    assert tier(two_days) == 1
    three_days = two_days + [pair(2026, 3, 3, 12)]
    assert coverage(three_days)["days"] == 3
    assert tier(three_days) == 2


def test_tier_three_needs_48_windows_and_all_day_parts():
    base = spread([1, 7, 12, 17, 22], day=2, count=12) + spread([3, 9, 14], day=7, count=5) + [pair(2026, 3, 3, 12)]
    assert coverage(base)["windows"] >= 48
    assert tier(base) == 3
    no_night = [p for p in base if coverage([p])["day_parts"] != frozenset({4})]
    assert coverage(no_night)["windows"] >= 48 and 4 not in coverage(no_night)["day_parts"]
    assert tier(no_night) == 2


def test_ist_not_utc_defines_the_day_part():
    # 2026-03-06 20:00 UTC (a Friday) is 01:30 IST on Saturday 2026-03-07.
    epoch = datetime(2026, 3, 6, 20, 0, tzinfo=timezone.utc).timestamp()
    cov = coverage([({"source_updated": epoch}, {"source_updated": epoch + 3600})])
    assert cov["day_parts"] == frozenset({0})
    assert cov["has_weekend"] and not cov["has_weekday"]
    assert cov["days"] == 1


def test_day_boundaries_in_ist():
    just_before = pair(2026, 3, 2, 23, 59)
    just_after = pair(2026, 3, 3, 0, 0)
    cov = coverage([just_before, just_after])
    assert cov["days"] == 2
    assert cov["day_parts"] == frozenset({0, 4})
    edge = coverage([pair(2026, 3, 2, 6, 0), pair(2026, 3, 2, 5, 59)])
    assert edge["day_parts"] == frozenset({0, 1})
