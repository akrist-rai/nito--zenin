---
title: Trip planner guide
description: Run the separate map, pick stops and compare route options.
group: Getting started
order: 2
---

## Start both sites

Use Node 22, Python 3.12 and Linux from the repository root. The map reads private data from the local collector. The documentation is a static export and needs no data files.

```bash
python -m pip install -r requirements-india.txt -r requirements-api.txt
python -m scripts.india_overpass bengaluru
python -m india.pipeline --city bengaluru
npm --prefix nito-zenin/web ci
npm --prefix nito-zenin/web run build
python -m uvicorn nito-zenin.web.server:app --host 127.0.0.1 --port 8787
```

Open [the trip planner](http://127.0.0.1:8787). The map download is optional. Repeat the map and collection commands for delhi, mumbai, hyderabad and chennai. Use the city switcher after loading their snapshots. The map runs on localhost and exposes route data to the local browser. Do not expose this server directly to the public internet.

In a second terminal, build the docs separately. The static server below serves only the exported manual.

```bash
cd nito-zenin
npm ci
npm run build
npx astryx doctor --built out
python3 -m http.server 8788 --bind 127.0.0.1 --directory out
```

Open [the documentation](http://127.0.0.1:8788).

## Compare corridors

Start with the example pair or type part of a stop name. Pick a result from each list. The map picker finds the closest covered start and destination within 900 metres. Direction matters. Reversing a pair may fail because buses follow different streets or one direction has too little service. The planner refuses a disconnected request. No missing road is drawn as a direct shortcut.

The three objectives use the same supported links. Fastest minimises total time, shortest minimises metres and lowest fuel minimises a configurable petrol estimate. The same route can win all three. Values are scenarios for a fixed observation period. Travel times use bus speeds including stops. They omit service schedules, walking, actual transfers and turn legality. Petrol values use an assumed car and cannot guarantee a saving.

The observed hour uses the trailing median at the displayed time. Next hour uses the selected forecast for each link. Typical hour uses the corresponding seven-day median. A missing hour removes a link from that comparison. The bar chart holds the selected path fixed and recalculates its duration at each clock hour. Selecting a bar runs a fresh search, so the path can change.

## Understand the layers

The traffic overlay colours observed links by percentage speed loss against their own reference. The signals and bumps layers show OpenStreetMap point features. Several nodes can represent one intersection. A flyover may pass within the search radius. These counts do not tell you how many times a vehicle stopped.

Use Traffic explorer to search for unusual slowdowns, recurring congestion and historical hotspots. Selecting a link shows observed speed, support, typical speed and which model produced the next-hour value. Survey candidates are unverified. An empty list can mean insufficient evidence.

## Update observations and protect location data

The refresh button offers two options. Reload the saved file or collect a fresh observation from Reclaim. Collection is limited to once per minute per city. If the upstream data is stale, the previous snapshot remains available. Use the command below to collect on a schedule while the host is awake. The control layer stays cached until explicitly replaced.

```bash
python scripts/kaggle_resume_watch.py --mode local --city bengaluru --cycles 120 --interval 4200
```

The map requests only visible street tiles from OpenStreetMap and retains local overview imagery for connectivity failures. Driving route sends the selected endpoints to the [OSRM demo server](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server) after confirmation. It shows a separate street path and directions, with no live car traffic. Use a dedicated routing service for production traffic. Exported GeoJSON contains geometry and estimated speeds, so keep it private. The research forecasts are independent of the external road service.
