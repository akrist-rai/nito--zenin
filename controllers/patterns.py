"""Learn recurring waits from timestamps and detect abrupt changes in route share."""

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
