"""Masked metrics on RAW speeds (0 = missing)."""
import torch

SLOW_MPH = 35.0  # Exploratory target for the speed benchmark, not an incident definition.


def _mask(true, thresh=0.0):
    return (true > thresh).float()


def masked_mae(pred, true):
    m = _mask(true)
    return ((pred - true).abs() * m).sum() / m.sum().clamp(min=1)


def masked_rmse(pred, true):
    m = _mask(true)
    return torch.sqrt((((pred - true) ** 2) * m).sum() / m.sum().clamp(min=1))


def masked_mape(pred, true, min_speed=1.0):
    m = _mask(true, min_speed)
    return ((pred - true).abs() / true.clamp(min=min_speed) * m).sum() / m.sum().clamp(min=1) * 100


def laplace_nll(mean, logb, target, mask):
    """Masked Laplace NLL; its median is the MAE-optimal point forecast."""
    e = (mean - target).abs()
    if logb is None:
        return (e * mask).sum() / mask.sum().clamp(min=1)
    return ((e * torch.exp(-logb) + logb) * mask).sum() / mask.sum().clamp(min=1)


def interval_coverage(mean, logb, target, mask, level=0.8):
    """Empirical coverage of the central `level` Laplace interval (calibration check)."""
    half = logb.exp() * torch.log(torch.tensor(1.0 / (1.0 - level)))
    inside = ((target - mean).abs() <= half).float()
    return (inside * mask).sum() / mask.sum().clamp(min=1)
