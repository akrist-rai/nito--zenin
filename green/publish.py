"""What may leave this laptop: averages, ranges and unnamed junctions. No names, no police record of a place.

    python -m green.publish [SUMO.json]       writes green/results.json from output/green/exam.json
"""

import json
import sys
import warnings
from pathlib import Path

import numpy as np

from green import exam

warnings.filterwarnings("ignore", "Mean of empty slice")


def results(r):
    s, low = exam.read(r)
    own = exam.made(r)
    jam = lambda g, n: s[g, n][:, 0]
    rows = [{"group": g, "name": n, "jam": exam.interval(v[:, 0]), "queue_m": float(v[:, 2].mean()), "waited_h": float(v[:, 3].mean()), "through": float(v[:, 4].mean()),
             "longest_red_s": float(v[:, -1].max()), "ambulance_s": float(np.nanmean(v[:, 8])) if np.isfinite(v[:, 8]).any() else None} for (g, n), v in s.items()]
    steps = [{"name": n, "jam": exam.interval(own[:, k, 0]), "moved": float(own[:, k, 3].mean()), "wait_min": float(np.nanmean(own[:, k, 4])) if k > 2 else None}
             for k, n in enumerate(("shared weights", "new turn order", "order and weights", "shared, asking", "everything"))]
    each = np.stack([jam("main", "Police plan"), jam("main", "Actuated"), jam("main", "Learned"), own[:, 4, 0]], 1)
    broken = [g for g in dict.fromkeys(g for g, _ in s) if (g, "Learned, no fallback") in s]
    return {"taken": json.loads((exam.OUT / "frozen.json").read_text())["when"][:10], "junctions": len(each), "floor": float(low.mean()), "rows": rows, "steps": steps,
            "claims": [{"claim": n, "held": bool(h), "value": v} for n, h, v in exam.judge(r)],
            "each": np.round(each[np.argsort(-each[:, 0], kind="stable")], 1).tolist(),
            "worse_than_police": {"main": int((jam("main", "Learned") > jam("main", "Police plan")).sum()), **{g: [int((jam(g, n) > jam(g, "Police plan")).sum()) for n in ("Learned", "Learned, second eye")] for g in broken}},
            "worse_than_actuated": int((jam("main", "Learned") > jam("main", "Actuated") + 0.05).sum()),
            "over_unlimited": exam.interval(jam("main", "Actuated, no red limit") - jam("main", "Learned")),
            "order_changed": float(np.mean([o["changed"] for o in r["own"]])), "weights_changed": float(np.mean([o["tuned"] for o in r["own"]]))}


def sumo(rows):
    names = list(rows[0]["rows"])
    x = np.array([[np.mean(r["rows"][n], 0) for n in names] for r in rows])
    return {"junctions": len(rows), "miss": float(np.mean([abs(r["found"] - r["target"]) for r in rows])),
            "rows": [{"name": n, "jam": exam.interval(x[:, k, 0]), "queue_m": float(x[:, k, 1].mean()), "waited_h": float(x[:, k, 2].mean()), "through": float(x[:, k, 3].mean())} for k, n in enumerate(names)],
            "lead": exam.interval(x[:, names.index("Actuated"), 0] - x[:, names.index("Learned"), 0]), "lead_police": exam.interval(x[:, 0, 0] - x[:, names.index("Learned"), 0]),
            "worse_than_police": int((x[:, names.index("Learned"), 0] > x[:, 0, 0]).sum())}


if __name__ == "__main__":
    out = results(json.loads((exam.OUT / "exam.json").read_text()))
    target = Path(__file__).with_name("results.json")
    if len(sys.argv) > 1:
        out["sumo"] = sumo(json.loads(Path(sys.argv[1]).read_text()))
    elif target.exists() and "sumo" in (old := json.loads(target.read_text())):
        out["sumo"] = old["sumo"]
    target.write_text(json.dumps(out, indent=1))
    print("over unlimited actuated", np.round(out["over_unlimited"], 2), "| worse than police", out["worse_than_police"])
