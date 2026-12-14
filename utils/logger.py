import csv
from pathlib import Path


class CSVLogger:
    def __init__(self, path="training_metrics.csv", reset=False):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if reset or not self.path.exists():
            with open(self.path, "w", newline="") as f:
                csv.writer(f).writerow(["epoch", "train_loss", "val_mae"])

    def log(self, epoch, train_loss, val_mae):
        with open(self.path, "a", newline="") as f:
            csv.writer(f).writerow([epoch, train_loss, val_mae])
