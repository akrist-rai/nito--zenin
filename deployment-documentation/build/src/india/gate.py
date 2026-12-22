"""Coverage report for the adaptive-model training gate (reporting only; nothing enforces it yet)."""

from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
DAY_PART_STARTS = (0, 6, 11, 16, 21)  # IST hours: [0,6) [6,11) [11,16) [16,21) [21,24)


def day_part(hour):
    return sum(hour >= start for start in DAY_PART_STARTS) - 1


def coverage(pairs):
    """Summarise which IST day-parts, dates and weekday/weekend the (old, new) pairs span."""
    parts, dates, windows = set(), set(), 0
    for old, _ in pairs:
        moment = datetime.fromtimestamp(old["source_updated"], IST)
        parts.add(day_part(moment.hour))
        dates.add(moment.date())
        windows += 1
    return dict(
        windows=windows,
        day_parts=frozenset(parts),
        days=len(dates),
        has_weekday=any(d.weekday() < 5 for d in dates),
        has_weekend=any(d.weekday() >= 5 for d in dates),
    )


def tier(pairs):
    """Gate tier 0-3 (report 07 section 2.4); each tier includes the one below."""
    c = coverage(pairs)
    if not (c["windows"] >= 10 and len(c["day_parts"]) >= 4 and c["has_weekday"] and c["has_weekend"]):
        return 0
    if not (c["windows"] >= 24 and c["days"] >= 3):
        return 1
    if not (c["windows"] >= 48 and len(c["day_parts"]) == 5):
        return 2
    return 3
