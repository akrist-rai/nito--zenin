"""Learn recurring waits from timestamps and detect abrupt changes in route share."""

import math
from dataclasses import dataclass

import numpy as np
from sklearn.metrics import mean_absolute_error


@dataclass(frozen=True)
class WaitProfile:
    period_s: int | None
    waits: tuple[float, ...]
    typical_s: float
    validation_mae_s: float
    baseline_mae_s: float

    def predict(self, arrival_s):
        if self.period_s is None:
            return self.waits[0]
        return self.waits[int(arrival_s % self.period_s // 5)]


def learn_wait(arrivals, waits):
    """Search candidate cycles on an early block. Select on later arrivals only."""
    t, y = np.asarray(arrivals, dtype=float), np.asarray(waits, dtype=float)
    if (
        t.ndim != 1
        or t.shape != y.shape
        or len(t) < 80
        or not np.all(np.isfinite(t))
        or not np.all(np.isfinite(y))
        or np.any(y < 0)
        or np.any(np.diff(t) < 0)
    ):
        raise ValueError(
            "Need at least 80 ordered, finite arrival and wait observations"
        )
    cut = len(y) * 3 // 4
    typical = float(np.median(y[:cut]))
    baseline = mean_absolute_error(y[cut:], np.full(len(y) - cut, typical))
    best = WaitProfile(None, (typical,), typical, baseline, baseline)
    for period in range(40, 151, 5):
        bins = (t % period // 5).astype(int)
        if np.bincount(bins[:cut], minlength=period // 5).min() < 3:
            continue
        profile = np.array(
            [np.median(y[:cut][bins[:cut] == i]) for i in range(period // 5)]
        )
        error = mean_absolute_error(y[cut:], profile[bins[cut:]])
        if error < min(best.validation_mae_s, 0.85 * baseline):
            best = WaitProfile(
                period, tuple(profile.tolist()), typical, error, baseline
            )
    return best


@dataclass
class ShareMonitor:
    """Monitor an independent reference cohort. Never feed back our own diversions."""

    expected: float | None = None
    samples: int = 0
    lows: int = 0
    recoveries: int = 0
    alert: bool = False

    def observe(self, chosen: int, total: int):
        if not 0 <= chosen <= total:
            raise ValueError("Invalid choice counts")
        if total < 20:
            self.lows = self.recoveries = 0
            return None
        share = chosen / total
        if self.expected is None:
            self.expected = share
        low = (
            self.samples >= 6 and self.expected >= 0.15 and share < self.expected * 0.45
        )
        self.lows = self.lows + 1 if low else 0
        self.recoveries = self.recoveries + 1 if share >= self.expected * 0.75 else 0
        if self.lows >= 2:
            self.alert = True
        elif self.recoveries >= 3:
            self.alert = False
        if not self.alert and not low:
            self.expected += (share - self.expected) / min(self.samples + 1, 12)
        self.samples += 1
        return self.alert


@dataclass
class ShareCusum:
    """One-sided binomial CUSUM for a drop in a route's share.

    Monitor an independent reference cohort only. Never feed back our own diversions.

    Each window adds the log-likelihood ratio of "share fell to drop * p0" against
    "share is still p0", so small windows carry proportionally less evidence and
    any total >= 1 is usable. The score is floored at 0, the alert latches once it
    reaches ``threshold`` (in nats) and clears when the score is back at 0.
    ``reference`` is p0; when unset it is learned from the first ``warmup`` windows
    that carry choices. 20 windows, not 6: at the default threshold a p0 learned from
    6 windows (noise sd ~0.045) misses 2.5% of 0.40 -> 0.24 drops and false-alarms
    about 4x as often (research/2026-12-20/11). A reference outside [0.05, 0.95]
    never alerts.
    """

    reference: float | None = None
    drop: float = 0.6
    threshold: float = 8.0
    warmup: int = 20
    score: float = 0.0
    alert: bool = False
    _seen: int = 0
    _chosen: int = 0
    _total: int = 0

    def observe(self, chosen: int, total: int):
        if not 0 <= chosen <= total:
            raise ValueError("Invalid choice counts")
        if total == 0:
            return None
        if self.reference is None:
            self._chosen += chosen
            self._total += total
            self._seen += 1
            if self._seen >= self.warmup:
                self.reference = self._chosen / self._total
            return None
        p0 = self.reference
        if not 0.05 <= p0 <= 0.95:
            return None
        p1 = self.drop * p0
        evidence = chosen * math.log(p1 / p0) + (total - chosen) * math.log(
            (1 - p1) / (1 - p0)
        )
        self.score = max(0.0, self.score + evidence)
        if self.score >= self.threshold:
            self.alert = True
        elif self.score == 0.0:
            self.alert = False
        return self.alert
