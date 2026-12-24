"""Fifty small sharing problems and the answers of controllers/coordination.py: python route-server/scripts/examples.py"""
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from controllers.coordination import Batch, Link, allocate  # noqa: E402


def examples():
    r, out = random.Random(23), []
    for _ in range(50):
        links = {f"l{i}": [r.randint(20, 300), r.choice([6, 12, 20, 30]), r.randint(0, 15)] for i in range(8)}
        batches = [
            {"trips": r.randint(1, 25), "routes": {f"{b}{n}": sorted(r.sample(sorted(links), r.randint(1, 4))) for n in range(r.randint(2, 4))}}
            for b in "ab"
        ]
        answer = allocate({k: Link(*v) for k, v in links.items()}, [Batch(b["trips"], {n: tuple(p) for n, p in b["routes"].items()}) for b in batches])
        out.append({"links": links, "batches": batches, "counts": answer["counts"], "overflow": answer["overflow_trips"]})
    return out


if __name__ == "__main__":
    (ROOT / "route-server/tests/examples.json").write_text(json.dumps(examples(), separators=(",", ":")) + "\n")
