import math
import statistics

import pytest

from controllers.patterns import ShareCusum, ShareMonitor
from experiments.detector_compare import (
    arl0,
    detection_trials,
    pooled_onsets,
    stationary_onsets,
)


def test_stationary_share_rarely_alarms():
    # 20 seeds x 2,000 windows: at most 20 onsets means ARL0 >= 2,000 windows
    # (about 17 hours per route at 30 s windows).
    assert stationary_onsets(ShareCusum, n=20, p=0.4) <= 20


def test_detects_024_drop_within_seven_windows():
    delays, misses = detection_trials(ShareCusum, n=20, p_from=0.4, p_to=0.24)
    assert misses == 0
    # 7 is the measured median at threshold 8 (ARL0 >= 2,000); 6 needs threshold 7,
    # whose pooled false-alarm rate is about 1,930 windows between onsets.
    assert statistics.median(delays) <= 7


def test_works_below_the_old_minimum():
    delays, misses = detection_trials(ShareCusum, n=15, p_from=0.4, p_to=0.24)
    assert misses == 0
    assert statistics.median(delays) <= 8
    old, old_misses = detection_trials(ShareMonitor, n=15, p_from=0.4, p_to=0.24)
    assert old == [] and old_misses == 200
    monitor = ShareMonitor()
    assert all(monitor.observe(6, 15) is None for _ in range(50))


def test_cusum_beats_share_monitor_without_more_false_alarms():
    _, cusum_misses = detection_trials(ShareCusum, n=20, p_from=0.4, p_to=0.24)
    _, monitor_misses = detection_trials(ShareMonitor, n=20, p_from=0.4, p_to=0.24)
    assert cusum_misses < monitor_misses
    # Pooled over 14 blocks of 20 seeds x 2,000 windows (measured: ShareCusum 10.6
    # onsets per block, ShareMonitor 13.9): the miss advantage is not bought with
    # more alarms, and the ARL0 >= 2,000 target holds across blocks, not on one.
    cusum = pooled_onsets(ShareCusum, n=20)
    monitor = pooled_onsets(ShareMonitor, n=20)
    assert statistics.mean(cusum) <= statistics.mean(monitor)
    assert arl0(cusum) >= 2000


def test_invalid_counts_and_degenerate_reference():
    cusum = ShareCusum()
    with pytest.raises(ValueError):
        cusum.observe(5, 3)
    with pytest.raises(ValueError):
        cusum.observe(-1, 3)
    assert cusum.observe(0, 0) is None
    low = ShareCusum()
    assert [low.observe(0, 100) for _ in range(30)] == [None] * 30
    assert ShareCusum(reference=0.97).observe(0, 20) is None


def test_alert_latches_then_clears_and_reference_is_explicit():
    cusum = ShareCusum(reference=0.4, threshold=4.0)
    assert cusum.observe(8, 20) is False
    states = [cusum.observe(2, 20) for _ in range(4)]
    assert states[-1] is True and cusum.score >= 4.0
    assert cusum.observe(8, 20) is True  # latched until the score is back at 0
    recovered = [cusum.observe(14, 20) for _ in range(10)]
    assert recovered[-1] is False and cusum.score == 0.0


def test_total_of_one_is_accepted_and_keeps_a_finite_score():
    # Plan-10 review focus: a window with a single choice carries little evidence but is valid.
    cusum = ShareCusum(reference=0.4)
    assert cusum.observe(0, 1) is False
    assert 0.0 < cusum.score < 1.0
    assert cusum.observe(1, 1) is False
    assert math.isfinite(cusum.score) and cusum.score >= 0.0
