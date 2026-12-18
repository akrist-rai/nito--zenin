"""Streaming validation diagnostics. All denominators count observed targets."""
import numpy as np

from utils.metrics import SLOW_MPH


def ratio(value, n):
    return float(value / n) if n else None


class Diagnostics:
    def __init__(self):
        self.slices = {}
        self.events = {}
        self.intervals = {}
        self.windows = self.complete = self.partial = 0

    def add(self, history, truth, point, scale=None, probability=None):
        """history is raw [batch,time,node], forecasts and truth [batch,horizon,node]."""
        observed = history > 0
        silent = ~observed.any(axis=1)
        enough = observed.mean((1, 2)) >= 0.5
        self.windows += len(history)
        self.complete += int((enough & ~silent.any(axis=1)).sum())
        self.partial += int((enough & (silent.mean(axis=1) <= .10)).sum())
        valid = truth > 0
        slow = truth < SLOW_MPH
        fast_start = history[:, -1:] >= 50
        error = point - truth
        absolute = np.abs(error)
        if scale is not None:
            for level in (.5, .8, .9):
                half = -np.log1p(-level) * scale
                score = 2 * half + (2 / (1 - level)) * np.maximum(absolute - half, 0)
                rows = self.intervals.setdefault(str(level), np.zeros((4, truth.shape[1])))
                for row, quantity in zip(rows, (valid, valid & (absolute <= half), valid * 2 * half, valid * score)):
                    row += quantity.sum((0, 2), dtype=np.float64)
        groups = {
            'all': valid, 'below_35': slow, 'at_least_35': ~slow,
            'from_50_plus_to_below_35': fast_start & slow,
            'silent_sensor': silent[:, None], 'missing_latest_with_history': ~observed[:, -1:] & ~silent[:, None],
            'latest_observed': observed[:, -1:],
        }
        for name, condition in groups.items():
            mask = valid & condition
            row = self.slices.setdefault(name, np.zeros(4))
            row += [mask.sum(), absolute[mask].sum(dtype=np.float64), error[mask].sum(dtype=np.float64),
                    (absolute[mask] <= np.log(5) * scale[mask]).sum() if scale is not None else 0]
        if probability is None:
            return
        if not np.isfinite(probability).all() or np.any((probability < 0) | (probability > 1)):
            raise ValueError('Invalid slow traffic probability')
        for name, mask in [('all', valid), ('from_50_plus', valid & fast_start)]:
            p, y = probability[mask], slow[mask]
            row = self.events.setdefault(name, np.zeros(4))
            row += [len(y), y.sum(), p.sum(dtype=np.float64), np.square(p - y).sum(dtype=np.float64)]
            for cutoff in (.1, .5):
                alert = p >= cutoff
                counts = self.events.setdefault((name, cutoff), np.zeros(3, dtype=np.int64))
                counts += [(alert & y).sum(), (alert & ~y).sum(), (~alert & y).sum()]

    def report(self):
        events = {}
        for name in ('all', 'from_50_plus'):
            if name not in self.events:
                continue
            n, positives, prob, brier = self.events[name]
            alerts = {}
            for cutoff in (.1, .5):
                tp, fp, fn = self.events[name, cutoff]
                alerts[str(cutoff)] = dict(hits=int(tp), false_alarms=int(fp), misses=int(fn),
                    precision=ratio(tp, tp + fp), recall=ratio(tp, tp + fn))
            events[name] = dict(count=int(n), prevalence=ratio(positives, n),
                                mean_probability=ratio(prob, n), brier=ratio(brier, n), alerts=alerts)
        return dict(
            input_windows=dict(total=self.windows, accepted_strict=self.complete,
                               accepted_up_to_10pct_silent=self.partial),
            slices={k: dict(count=int(n), mae=ratio(a, n), bias_mph=ratio(b, n),
                            nominal_80_coverage=ratio(c, n) if self.intervals else None)
                    for k, (n, a, b, c) in self.slices.items()},
            nominal_intervals={level: [
                dict(minutes=5 * (h + 1), count=int(n), coverage=ratio(c, n), width_mph=ratio(w, n),
                     interval_score_mph=ratio(score, n))
                for h, (n, c, w, score) in enumerate(rows.T)] for level, rows in self.intervals.items()},
            below_35_mph=events)
