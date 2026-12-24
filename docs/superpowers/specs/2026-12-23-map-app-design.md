# Map app: design

Written 2026-12-23. Status: approved by the owner on 23 December 2026, being built.

![How a trip gets its route](2026-12-23-map-app-flow.svg)

## What it is and why

The main Nito Zenin application: a real map where someone picks a start and an end and gets a route. It is a page of the
website app, next to `/city`, `/proof` and the docs, in the same poster style. It is a personal project and runs on the
owner's laptop only. It is not deployed.

Two groups use it, and they need different rules.

| Who | Rule |
|---|---|
| Ambulance, fire | The quickest way by forecast. Every way is weighed by the speed expected when the vehicle reaches each road. It may be longer in kilometres. No detour cap, no sharing. |
| Cabs, everyone else | At most 20% slower than the quickest way, chosen so trips do not pile up on one road, and kept off roads an ambulance is about to use. |

## Goals

- A route from any street to any street in Bengaluru, Delhi, Mumbai, Hyderabad and Chennai. Bengaluru first.
- The project's own forecast changes which route is chosen.
- Works on a phone in a vehicle: large type, one hand, few taps.
- Looks like the landing page: paper, one strong blue, red for urgent, yellow highlighter, Inter Tight and Courier Prime.

## Not in this version

- Hosting, or anything that only a public copy needs.
- Spoken directions, offline maps, accounts, trip history, dispatch of vehicles.
- Turn bans. One-way streets are obeyed. The page tells drivers to follow the signs.
- Emergency vehicles breaking one-way rules, and any claim about how much faster they drive.

## It has failed if

- The measured bus speeds leave the laptop (decision D32).
- An assumed number looks measured.
- The emergency mode looks ready for real dispatch.

## Approaches

| Approach | For | Against | |
|---|---|---|---|
| Page plus a small private server | the real forecast drives every route, speeds stay private | a second program to run, only as fresh as the collector | **picked** |
| Everything in the browser | nothing to host | no live forecast, so the ambulance route loses its point | |

## Decided by the owner

Next.js for the server, Svelte for the page, three.js for the map drawing, Bun to run and install everything.

Nothing is taken from the old planner in `nito-zenin/`: no code, design or text. Its public copy was removed on 23 December 2026.

Next.js was removed from the project in D45 and D62. It returns only for the server, and gets its own decision entry.

## The parts

### 1. Street builder (Python, run once per city)

Reads streets from OpenStreetMap through Overpass. Writes one compact
file per city: junctions, directed streets, length, road type, name, and a place list for search. These files are public data
and carry the OpenStreetMap credit. They are rebuilt with one command, so they stay out of git (`output/streets/`).

Which streets each bus link runs along is worked out in part 2 and stays in the git-ignored `output/india/` folder, because it
holds feed geometry.

### 2. Speeds (Python, after every collection)

The watcher already works out a next-hour speed for each bus link. A new step turns that into a flow for each street,
from 1 (free) down towards 0 (stuck):

`flow = bus speed / that link's own free speed`

The street's expected speed is its assumed free speed by road type times its flow. Bus speeds include stops, so using them
directly would make every car trip look too slow.

- Streets without a bus link take the city's median flow for the same road type.
- Up to one hour ahead: from the current reading to the forecast. Later than that: the typical speed for that hour.
- Readings older than 90 minutes: typical speeds only, and the page says so.

Coverage on the 23 December 21:16 to 21:22 readings, approximate: 44 to 100% of motorway, trunk and primary length by city,
34 to 50% of secondary and tertiary, 7 to 13% of small streets.

### 3. Server (Next.js on Bun, in `route-server/`)

Listens on this machine only. Reads the street files and the speeds from disk.

| Address | Does |
|---|---|
| `POST /api/route` | start, end, who, city → route line, minutes, kilometres, street-by-street list, and how it compares with the quickest and the shortest |
| `POST /api/start` | counts the trip on its roads, and for an ambulance or fire engine reserves them |
| `GET /api/search` | places and streets of a city by name |
| `GET /api/status` | per city: age of the readings, live or typical |

- **Quickest by forecast:** a shortest-path search where each street's time depends on when the vehicle gets there.
- **Cabs and everyone:** up to seven clearly different ways, drop those over 20% slower, then the least added delay with the
  existing rule in `src/lib/allocation.js`. With one user nothing is crowded, so this is simply the quickest way.
- **Keeping roads clear:** ordinary routes avoid a reserved road from three minutes before to three minutes after the ambulance.
- **Memory:** trips per road in five-minute windows and reserved roads are held while the server runs, and expire by themselves.

### 4. Page (Svelte, `/map`)

MapLibre moves the map and draws streets and names, restyled to the poster colours, from OpenFreeMap (already the source of the
site's street maps). three.js draws on top of it: the tilted city, buildings along the route, the route as a ribbon, and trips
moving along it at the forecast speed. three.js loads only on this page.

Changed since: buildings are drawn from real outlines and heights (D78), and the drive runs on the city's own streets with lanes,
junctions and traffic that keeps left (D79). Landmarks are drawn from their mapped parts, large buildings in the levels that were
measured, and vehicles at their true size (D82). The city is chosen in the panel, not on the sign.

```
+--------------------------------------------------+
|                                                  |
|   24                                             |
|   minutes                 ~ map, tilted ~        |
|   3 slower than the          ====o               |
|   quickest, keeps               \\               |
|   Hosur Road open                 \\====o        |
|                                                  |
|  from [ Majestic            ]                    |
|  to   [ Indiranagar         ]                    |
|  ambulance  fire  cab  everyone        [ start ] |
|  readings 21:16 · forecast · free speeds assumed |
+--------------------------------------------------+
```

- Ambulance and fire turn the page red, as "alone" does on `/city`, with "not for real dispatch" always visible.
- Start and end by search, by tapping the map, or by "where I am". Search uses our own place list, so no outside service
  sees an address. In ambulance mode hospitals come first.
- While a trip is on, the page asks again every two minutes and offers a better way. It never switches by itself.
- Server off: the map still opens and says routing is off. Weak phone or reduced motion: flat map, no movement.

## Limits to respect

- The forecast is fresh only while the watcher runs on the laptop. The cloud collector stores readings but makes no forecast.
- The docs say not to use the project for emergency vehicles, because forecasts are weakest in sudden slowdowns. That page
  will say the mode exists as a demonstration, and why it is not for dispatch.
- On 120 random trips per city on the bus network that evening, the forecast route differed from the shortest one on 42 to 82%
  of trips and was 0.7 to 4.3% quicker on average, if the forecast is right. Rush hour is not measured.

## How we know it works

- The TypeScript rule gives the same answers as `controllers/coordination.py` on shared examples.
- On small networks the quickest route matches a check of every possible way.
- No route uses a one-way street backwards.
- The published website contains neither `/map` nor any speed.
- A route request takes under one second for the whole of Bengaluru, on the laptop.
- The page is checked at phone and desktop size.

## Order of work

Each step is its own merge, so any one can be undone alone. Nothing is pushed or published without a yes.

1. Bengaluru's street network, and a test that a search across it is quick enough.
2. Rendered pictures of the page, phone and desktop, to approve before it is wired up.
3. Server: quickest route, then the shared rule, then reserved roads.
4. Speeds from the watcher, turned into a flow per street.
5. Page, map and three.js drawing.
6. The other four cities.
7. Docs page on emergency use, README, decision entry.

## If it is ever published

Done on 24 December 2026, see decision D81. The counts live in the server's memory instead of a store.

A public copy would need what was left out here: a host and a store for the counts, a crew code so nobody can clear a road for
themselves, a request limit, times in whole minutes only, and trips drawn at one steady speed. Without the last two, many small
requests could rebuild the private bus speeds.

## Left to the builder

File format of the street network, search algorithm details, assumed free speeds and capacities by road type (written down
with their source), exact three.js effects within the look above.

## Calls made here, not by the owner

The 90-minute limit, the three-minute gap, the two-minute re-check, MapLibre under three.js, our own place search, `/map` as the
address, keeping `/map` out of the published site, and turn bans left for later.

## Added on 24 December (D84, D85)

Night by the real sun, rain, three cameras, spoken turns and a siren on the drive. On the plan a race of every way, a hundred drivers
who are shared out, landmarks in the search, and a trip as a link. Keys: `n` night, `r` rain, `c` camera, `v` voice, `s` siren.
