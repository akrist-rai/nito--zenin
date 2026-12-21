"""Create the synthetic METR-LA-like world:  python -m experiments.legacy.generate_data --nodes 100 --days 60"""
import argparse
import os

from dataset.synthetic import generate, save

ap = argparse.ArgumentParser()
ap.add_argument("--nodes", type=int, default=100)
ap.add_argument("--days", type=int, default=60)
ap.add_argument("--seed", type=int, default=0)
ap.add_argument("--out", default="data/synthetic_la.npz")
a = ap.parse_args()

os.makedirs(os.path.dirname(a.out), exist_ok=True)
w = generate(a.nodes, a.days, a.seed)
save(a.out, w)
d = w["data"][..., 0]
print(f"{a.out}: {d.shape}, missing {(d == 0).mean():.1%}, mean speed {d[d > 0].mean():.1f}, "
      f"edges {int(w['adj'].sum() // 2)}")
