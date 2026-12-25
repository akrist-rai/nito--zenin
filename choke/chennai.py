"""Two Chennai choke points, from published counts (Parkavi and Parthiban 2025, Frontiers in Sustainable Cities 7:1684489, CC BY).

The study counted every turn and gives the degree of saturation: traffic divided by what the green can carry. It does not give the
signal plan. So we work backwards: green share = traffic / (saturation x flow at green), for a cycle assumed to be 120 s.
"""

import numpy as np

from choke import fit, sim

CYCLE = 120
SITES = {
    "Kathipara": dict(
        approaches=["Guindy", "Ashok Pillar", "Airport Road", "Mount Road"], turns=[[530, 610, 140], [450, 240, 190], [310, 500, 420], [390, 320, 440]],
        lanes=[3, 2, 3, 2], saturation=[2.48, 1.36, 1.07, 1.40],
        hourly=[1020, 1530, 1620, 1500, 1470, 1480, 1420, 1480, 1460, 1480, 1520, 1260]),
    "Panagal Park": dict(
        approaches=["Usman Road", "Venkatanarayana Road", "G.N. Chetty Road", "Ranganathan Street"], turns=[[420, 210, 360], [270, 160, 130], [190, 270, 110], [250, 420, 210]],
        lanes=[2, 2, 2, 2], saturation=[1.76, 1.225, 0.72, 1.33],
        hourly=[860, 1180, 1120, 1050, 1010, 970, 940, 950, 930, 890, 850, 770]),
}


def balance(site):
    """Worst saturation today, and if the same green time were shared so that every approach is equally full. Needs no assumption
    about the flow at green, only that it is the same for every lane."""
    counts, lanes, full = np.sum(site["turns"], 1), np.array(site["lanes"]), np.array(site["saturation"])
    per_lane = counts / lanes
    return float(full.max()), float(per_lane.sum() / (per_lane / full).sum())


def spec(name):
    site = SITES[name]
    counts, lanes = np.sum(site["turns"], 1), np.array(site["lanes"])
    share = counts / lanes / np.array(site["saturation"])              # green each approach gets, in vehicles per hour and lane
    room = CYCLE - 4 * sim.LOST
    lane_flow = share.sum() / (room / CYCLE)                           # so one lane carries this many vehicles per hour of green
    plan = [*(share / share.sum() * room + sim.LOST)]
    day = np.interp(np.arange(6, 23) + 0.5, np.arange(7, 19) + 0.5, site["hourly"]) / max(site["hourly"])
    day[0], day[13:] = day[1] * 0.5, day[12] * np.linspace(1, 0.55, 4)  # before 07:00 and after 19:00 nobody counted: assumed
    unit = lane_flow / 3600 / sim.LANE_S                               # vehicles per PCU
    s = dict(key=f"chennai-{name}", name=name, plan=[plan] * 17, crossing=[], lanes={a: int(n) for a, n in enumerate(lanes)},
             streams=[dict(approach=a, kind="all", phases=[a]) for a in range(4)])
    demand = np.outer(day, counts / 3600 / unit)
    return s, demand, lane_flow


def run(name, options, days):
    s, demand, _ = spec(name)
    _, came = sim.run(sim.junction(s, demand), sim.option(sim.POLICE), fit.LEARN_DAYS, counts=True)
    pattern = came[0][:, :4]
    net = sim.junction(s, demand, pattern, fit.stored(s, demand, pattern, 230))
    return {n: sim.summary(sim.run(net, sim.option(**o), days)[:, 0]) for n, o in options.items()}


if __name__ == "__main__":
    for name, site in SITES.items():
        print(name, "worst saturation today %.2f, balanced %.2f" % balance(site), "flow per lane %.0f veh/h" % spec(name)[2], "plan", np.round(spec(name)[0]["plan"][0]))
