"""Join each choke point's published signal plan to its jam record.

    python -m choke.plans        writes output/choke/junctions.json

A junction needs both: a police signal plan (phases and greens by time of day) and a police jam log (all 168 hours of the week).
The pairs were matched by name and then checked by hand.
"""

import json
from pathlib import Path

import numpy as np

from india.streets import load

OUT = Path("output/choke")
HOURS = range(6, 23)     # the day we study: 06:00 to 23:00
MIN_JAM = 20             # a choke point is jammed in at least 20% of weekday checks, 07:00 to 22:00
LANE_S = 525 * 3.5 / 3600  # PCU per second for one 3.5 m lane at green (Indian Roads Congress: 525 PCU per hour per metre)

PAIRS = {  # plan -> police place
    "cdeae23a#1": (31, "Silk Board"), "3468a55f#0": (0, "Gokuldas Images"), "3468a55f#1": (1, "Goruguntepalya"),
    "c71ad557#1": (5, "Kundalahalli Gate"), "471f0fdd#0": (6, "ISRO Junction"), "20c3a2e6#1": (16, "Uttam Sagar"),
    "c6fbec19#1": (2, "Ayyappa Temple"), "0b4f97a0#1": (11, "Johnson Market"), "c71ad557#0": (7, "Hope Farm"),
    "0b4f97a0#0": (9, "D'Souza Circle"), "55028f60#0": (12, "Kanakapura Rd x Ring Rd"), "00b22e25#1": (21, "Naganathapura"),
    "efc6b288#1": (29, "Mekhri Circle"), "b3622d4a#0": (17, "Marathahalli Bridge"), "d59fdf39#0": (20, "Sadashivanagar"),
    "c8b2c298#1": (4, "Arts and Crafts Circle"), "471f0fdd#1": (23, "Kadubeesanahalli"), "310a38c0#0": (36, "Hoodi"),
    "257d4ef5#0": (32, "Trinity Circle"), "0c9bd345#0": (35, "Banashankari Bus Stand"), "2e675176#0": (45, "Bagalur Cross"),
    "70ee8669#0": (44, "Veerannapalya"), "55f66eee#1": (60, "Nagavara"), "715f09e9#1": (52, "Rajalakshmi"),
    "e748c6c4#1": (55, "BM Shri"), "d5f2bfdd#1": (42, "Arbindo Circle"), "176f9707#0": (50, "Hebbal Flyover"),
    "0d236eef#1": (74, "CMP Gate"), "88f90133#1": (69, "Yelahanka Circle"), "f2b7753e#0": (65, "Hudson Circle"),
    "8edc2794#0": (76, "Vinayaka Circle"), "1b59eb81#0": (73, "Bommanahalli"), "7f021f1b#1": (56, "Iblur"),
    "96874670#0": (78, "Briyand Circle"), "19dd1607#0": (143, "Lower Agaram"), "f9daf0fd#1": (97, "Shivananda Circle"),
    "c7a2ffa4#1": (108, "Devanga Hostel"), "b62539dd#0": (59, "KR Market"), "1ba36d55#0": (80, "Haines Road"),
    "eb4f139d#0": (84, "Kalyan Nagar"),
}


def minutes(text):
    h, m = text.split(":")
    return int(h) * 60 + int(m)


def windows(block):
    """Greens for every hour of the day we study. A gap in the plan takes the nearest window."""
    day = next(d for d in block["day_plans"] if any(w["mode"] == "timed" for w in d["windows"]))
    timed = [w for w in day["windows"] if w["mode"] == "timed" and any(w["phases"])]
    rows = []
    for hour in HOURS:
        t = hour * 60 + 30
        gap = lambda w: max(minutes(w["start"]) - t, t - (minutes(w["end"]) or 1440), 0)
        rows.append([p or 0 for p in min(timed, key=gap)["phases"]])
    return rows


def streams(block, count):
    """Queues that build up separately. An approach has one, or two when its right turn gets a green of its own.

    Free left turns do not queue at the signal, so an approach that only turns left is dropped.
    """
    found = []
    for a, row in enumerate(block["approach_rows"]):
        served = {move: sorted(int(p) for p, m in row["movements_by_phase"].items() if move in m) for move in "SR"}
        ahead, right = served["S"], served["R"]
        if ahead and right and ahead != right:
            found += [(a, "ahead", ahead), (a, "right", right)]
        elif ahead or right:
            found.append((a, "all", ahead or right))
    if not found:  # the document's movement table could not be read: one approach for each vehicle phase
        crossing = block["pedestrian_phase_index"]
        found = [(p, "all", [p]) for p in range(count) if p != crossing]
    return found


def lanes(network, lon, lat):
    """Lanes in one direction on the widest and on the median mapped street within 120 m."""
    header, arrays, mid = network
    metres = np.hypot((mid[:, 0] - lon) * 108_400, (mid[:, 1] - lat) * 110_600)
    near = (metres < 120) & (arrays["kind"] < 5)
    one_way = arrays["twin"][near] == 0xFFFFFFFF
    count = arrays["lanes"][near].astype(float)
    count = np.where(one_way, count, count / 2)[count > 0]
    if not len(count):
        return 3, 2, False
    return int(np.clip(round(count.max()), 2, 4)), int(np.clip(round(np.median(count)), 2, 3)), True


def build():
    places = {f["properties"]["id"]: f for f in json.loads((OUT / "raw/police.json").read_text())["features"]}
    blocks = {j["junction_key"][:8] + j["junction_key"][-2:]: (j, s) for s in json.loads((OUT / "raw/plans.json").read_text())["sources"]
              for j in s["junctions"]}
    header, arrays = load("output/streets/bengaluru.streets")
    xy = arrays["xy"].reshape(-1, 2) / 1e6
    network = header, arrays, (xy[arrays["from"]] + xy[arrays["to"]]) / 2
    found = []
    for key, (place, name) in PAIRS.items():
        block, source = blocks[key]
        spot = places[f"btp:{place}"]
        week = np.array([np.nan if v is None else v for v in spot["properties"]["jam_share_pct_by_hour_of_week"]]).reshape(7, 24)
        jam = np.nanmean(week[:5], axis=0)
        plan = windows(block)
        flow = streams(block, len(plan[0]))
        used = {p for _, _, phases in flow for p in phases}
        # a phase that moves no queue is the pedestrian phase
        crossing = [p for p in range(len(plan[0])) if p not in used]
        main, minor, mapped = lanes(network, *spot["geometry"]["coordinates"])
        green = {a: sum(plan[4][p] for p in {p for b, _, ps in flow if b == a for p in ps}) for a, _, _ in flow}
        wide = sorted(green, key=green.get)[-2:]
        found.append(dict(
            key=key, id=f"btp:{place}", name=name, lon=spot["geometry"]["coordinates"][0], lat=spot["geometry"]["coordinates"][1],
            road=spot["properties"]["corridor"], control=block["control_label_in_document"], plan_date=source.get("document_date"),
            plan=plan, crossing=crossing, table_read=bool(block["approach_rows"]),
            streams=[dict(approach=a, kind=kind, phases=phases) for a, kind, phases in flow],
            lanes={a: main if a in wide else minor for a in green}, lanes_mapped=mapped,
            jam=[round(float(jam[h]), 1) for h in HOURS], jam_day=round(float(np.nanmean(jam[7:22])), 1),
            queue_m=spot["properties"]["typical_queue_m"],
        ))
    found = sorted((j for j in found if j["jam_day"] >= MIN_JAM), key=lambda j: -j["jam_day"])
    for i, j in enumerate(found):
        j["role"] = "practice" if i % 3 == 1 else "exam"  # a fixed rule, so nobody picks favourites
    return found


if __name__ == "__main__":
    rows = build()
    (OUT / "junctions.json").write_text(json.dumps(rows, indent=1))
    for j in rows:
        print(f"{j['name']:26}{j['role']:9} jam {j['jam_day']:5.1f}%  queue {j['queue_m']} m  lanes {sorted(j['lanes'].values())} {'' if j['lanes_mapped'] else '(assumed) '}"
              f"{'' if j['table_read'] else 'no movement table '}| {[(s['approach'], s['kind'], s['phases']) for s in j['streams']]} crossing {j['crossing']} plan 09h {j['plan'][3]}")
    print(len(rows), "choke points,", sum(j["role"] == "exam" for j in rows), "for the exam")
