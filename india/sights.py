"""Add the landmarks of a city to what the search of the map app finds.

    python -m india.sights delhi

Needs the street file of the city (india.streets) and the raw files that india.buildings has downloaded. It only touches
output/streets/<city>.places.json, and can be run again. india.streets writes that file new, so run this after it.
"""

import argparse
import difflib
import json
import math
import re
from pathlib import Path

from .maps import BOXES

ROOT = Path(__file__).resolve().parent.parent
PLACES, RAW = ROOT / "output/streets", ROOT / "output/buildings/raw"
# kinds of place that people go to see, and how sure the map has to be. Many a block of flats calls itself a historic site.
SURE = {"monument": 0.75, "fort": 0.75, "museum": 0.9, "zoo": 0.85, "beach": 0.9, "stadium_arena": 0.9, "historic_site": 0.75, "park": 0.9, "garden": 0.9, "national_park": 0.85}
OLD = r"\b(fort|qila|quila|gate|gateway of india|tombs?|maqbara|minar|memorial|baoli|cathedral|basilica|bhavan|darwaza|caves?|monument|mausoleum|lighthouse|church|temple|masjid|fountain|soudha|statue|clock tower|pillar|arch|palace|mahal)\b"
# and what a name of each kind has to say
SAYS = {
    "monument": OLD, "historic_site": OLD, "fort": r"\b(fort|qila|quila)\b", "museum": r"museum|museo|gallery|science cent|sangrahal|heritage cent|planetarium", "zoo": r"\b(zoo|zoological|biological|safari|snake park|bird park)\b",
    "stadium_arena": r"\bstadium\b", "beach": r"\bbeach\b(?!.*(entrance|resort))", "national_park": r"\b(sanjay gandhi|bannerghatta|sultanpur|mrugavani|kbr|guindy)\b",
    "park": r"\b(lalbagh|cubbon|lodh?i|nehru|sanjay gandhi|botanical|horniman|kbr|biological)\b", "garden": r"\b(lalbagh|lodh?i|hanging|botanical|mughal|garden of five senses)\b",
}
HOMES = re.compile(r"\b(palace|mahal)\b", re.I)  # the name of many a block of flats, so the map has to be surer
NOT = re.compile(r"\d{5,}|\b(pvt|ltd|llp|shop|store|classes|academy|agency|services?|tours?|travels?|restaurant|cafe|salon|parking|toilet|society|chsl|lounge|entertainment|apartments?|heights|towers?|residency|hotel|banquet|resort|pg|chs|circle|junction|chowk|station|building|annex|sankul|estate|walks|temple (bells|town|waves)|gateway(?! of india))\b"
    r"|\b(main|back|front|side|exit|entry|[a-z]) gate\b|\bgate (no|\d)|\bblock\b", re.I)
# places far away that somebody put into one of these cities by mistake
AWAY = re.compile(r"\b(kanha|pench|corbett|nagarahole|gingee|badami|chitradurga|mangalore|goa|sarnath|alibag|nainital|ahmedabad|mysore|mysuru|agra|jaipur|kolkata|pune|zurich|nagpur|mehrangarh|jodhpur|rajasthan|lohagad|harishchandra|hargad|murudeshwara)\b", re.I)
CITY = {"mumbai": r"mumbai|juhu", "delhi": r"delhi", "bengaluru": r"bengaluru|bangalore", "hyderabad": r"hyderabad", "chennai": r"chennai|madras"}
# What everybody asks for, from general knowledge: only the names. Where they are comes from the data.
FAMOUS = {
    "delhi": {"Red Fort, Lal Qila": r"red fort|lal qila", "Lotus Temple": r"lotus temple", "Akshardham Temple": r"(swaminarayan )?akshardham( temple| mandir)?", "Humayun's Tomb": r"humayun'?s? tomb", "Qutub Minar, Qutb Minar": r"qut(u)?b minar", "Jama Masjid": r"jama masjid", "Rashtrapati Bhavan": r"rashtrapati bhava?n", "Connaught Place": r"connaught place", "Safdarjung Tomb": r"safdarjung'?s? tomb", "Dilli Haat": r"dilli haat", "India Gate": r"india gate", "Indira Gandhi International Airport": r"indira gandhi international airport.*"},
    "mumbai": {"Gateway of India": r"gateway of india", "Taj Mahal Palace": r"(the )?taj mahal palace.*", "Siddhivinayak Temple": r"(shree |shri )?siddhivinayak (temple|mandir).*", "Haji Ali Dargah": r"haji ali dargah", "Juhu Beach": r"juhu (beach|chowpatty)", "Girgaon Chowpatty": r"girgaon chowpatty", "Wankhede Stadium": r"wankhede stadium", "Bandra Fort": r"bandra fort", "Mahalaxmi Temple": r"mahalaxmi (temple|mandir)", "Hanging Gardens": r"hanging gardens?", "Chhatrapati Shivaji Maharaj International Airport": r"chh?atrapath?i shivaji (maharaj )?international airport.*"},
    "bengaluru": {"Vidhana Soudha": r"vidhana soudha", "Bangalore Palace": r"bangalore palace", "Cubbon Park": r"cubbon park", "Lalbagh Botanical Garden": r"lal ?bagh botanical gardens?", "ISKCON Temple": r"iskcon (temple )?bangalore|iskcon temple", "Bull Temple": r"bull temple", "Ulsoor Lake": r"(ulsoor|halasuru) lake", "Commercial Street": r"commercial street", "M. Chinnaswamy Stadium": r"m\.? ?chinnaswamy stadium", "Kempegowda International Airport": r"(kempegowda|bengaluru|bangalore) international airport.*"},
    "hyderabad": {"Charminar": r"charminar", "Golconda Fort": r"golconda fort", "Mecca Masjid": r"(mecca|makkah|makka) masjid", "Birla Mandir": r"birla (mandir|temple)", "Hussain Sagar": r"hussain ?sagar( lake)?", "Tank Bund": r"tank bund( road)?", "Salar Jung Museum": r"salar jung museum", "Ramoji Film City": r"ramoji film city", "Falaknuma Palace": r"(taj )?falaknuma palace", "Qutb Shahi Tombs": r"qut(u)?b shahi tombs?", "Rajiv Gandhi International Airport": r"rajiv gandhi international airport.*"},
    "chennai": {"Marina Beach": r"marina beach", "Kapaleeshwarar Temple": r"(arulmigu )?kapaleeshwarar temple", "Fort St. George": r"fort st\.? george", "San Thome Basilica": r"san(thome| thome).*(basilica|cathedral|church)", "Elliot's Beach": r"elliot'?s beach", "Chennai Lighthouse": r"(chennai |marina )?light ?house", "Valluvar Kottam": r"valluvar kottam", "Guindy National Park": r"guindy national park", "Vadapalani Murugan Temple": r"vadapalani (murugan )?temple", "Chennai International Airport": r"(chennai|anna) international airport.*"},
}


def wanted(kind, sure, name):
    if not name or len(name) > 60 or NOT.search(name) or sure < max(SURE.get(kind, 2), 0.9 if HOMES.search(name) else 0):
        return False
    return re.search(SAYS[kind], name, re.I) is not None


def clean(name):
    """Without a second name in another script, and without the city behind a comma."""
    name = re.split(r"\s[-|–/(]\s?|,", name)[0].strip()
    latin = re.sub(r"[^\x00-\u024f]+", "", name).strip()
    return latin or name


def agreed(spots, near=400):
    """Of several places with the same name, the one with the most others around it. spots: (how sure, longitude, latitude)."""
    def others(p):
        return sum(math.hypot((p[1] - q[1]) * math.cos(math.radians(p[2])), p[2] - q[2]) * 111320 < near for q in spots)
    return max(spots, key=lambda p: (others(p), p[0]), default=None)


def add(places, found, near=300):
    """places: what the search has. found: (name, longitude, latitude), the surest first. Returns the places with the landmarks in front, each once."""
    kept = [p for p in places if p[1] != "landmark"]
    areas = [p for p in kept if p[1] in ("area", "neighbourhood")]

    def far(a, b):
        return math.hypot((a[0] - b[0]) * math.cos(math.radians(a[1])), a[1] - b[1]) * 111320

    out = []
    for name, lon, lat in found:
        # another place with one of the two names inside the other, close by, is the same one
        def same(p):
            d, a, b = far((lon, lat), p[2:4]), p[0].lower(), name.lower()
            both = all("airport" in n for n in (a, b))  # one airport has many names, and shops that carry them
            alike = difflib.SequenceMatcher(None, a, b).ratio()
            return (d < 9000 and both) or (d < 4000 and a == b) or (d < 1500 and (alike > 0.8 or b in a.split(", "))) or (d < near and (a in b or b in a))
        if any(same(p) for p in out):
            continue
        close = min(areas, key=lambda p: far((lon, lat), p[2:4]), default=None)
        out.append([name, "landmark", round(lon, 6), round(lat, 6), close[0] if close and far((lon, lat), close[2:4]) < 2500 and close[0] != name else ""])
    return out + kept


def look(city, raw):
    """The landmarks in the raw files: places of the kinds above, and buildings that are drawn as monuments."""
    import pyarrow.parquet as pq
    import shapely

    from .buildings import MONUMENT, kind

    found, (west, south, east, north) = [], BOXES[city]
    wrong = re.compile(rf"\b({'|'.join(w for c, w in CITY.items() if c != city)})\b", re.I)

    def here(name):
        return not AWAY.search(name) and not wrong.search(name)

    p = pq.read_table(raw / "place.parquet", columns=["basic_category", "confidence", "names", "geometry"])
    known, spots = {n: re.compile(rf"^({r})$", re.I) for n, r in FAMOUS[city].items()}, {n: [] for n in FAMOUS[city]}
    any_of, exact, exact_area = re.compile("|".join(FAMOUS[city].values()), re.I), {}, {}
    for row in (r for r in p.to_pylist() if (r["confidence"] or 0) >= 0.5 and any_of.search((r["names"] or {}).get("primary") or "")):
        for n, words in known.items():
            if words.search(clean(row["names"]["primary"])):
                at = shapely.from_wkb(row["geometry"])
                spots[n].append((row["confidence"], at.x, at.y))
    p = p.filter([k in SURE for k in p["basic_category"].to_pylist()])
    for row, at in zip(p.to_pylist(), shapely.from_wkb(p["geometry"].to_pylist())):
        name = (row["names"] or {}).get("primary") or ""
        if wanted(row["basic_category"], row["confidence"] or 0, name) and here(name) and wanted(row["basic_category"], row["confidence"], clean(name)):
            found.append((row["confidence"], clean(name), at.x, at.y))
    b = pq.read_table(raw / "building.parquet", columns=["names", "class", "subtype", "has_parts", "geometry"])
    b = b.filter([bool(n and n.get("primary")) and (bool(parts) or any_of.search(n["primary"]) is not None or MONUMENT.search(n["primary"]) is not None) for n, parts in zip(b["names"].to_pylist(), b["has_parts"].to_pylist())])
    for row, shape in zip(b.to_pylist(), shapely.from_wkb(b["geometry"].to_pylist())):
        name, at = row["names"]["primary"], shape.centroid
        for n, words in known.items():
            if words.search(clean(name)) and shape.area > exact_area.get(n, 0):  # the largest building of that name
                exact[n], exact_area[n] = (at.x, at.y), shape.area
        if kind(100, 6, row["class"], row["subtype"], name, (), bool(row["has_parts"])) == "monument" and here(name) and wanted("monument", 0.8, name):
            found.append((0.8, clean(name), at.x, at.y))
    # the outline of the building says best where it is, and otherwise the places that agree
    for n, list_ in spots.items():
        best = exact.get(n) or (agreed(list_) or (0,))[1:]
        if best:
            found.append((2.0, n, *best))
    return [f[1:] for f in sorted(found, key=lambda f: -f[0]) if len(f[1]) > 3 and west < f[2] < east and south < f[3] < north]


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("city", choices=sorted(BOXES))
    city = parser.parse_args().city
    path = PLACES / f"{city}.places.json"
    places = add(json.loads(path.read_text()), look(city, RAW / city))
    path.write_text(json.dumps(places, ensure_ascii=False, separators=(",", ":")))
    names = [p[0] for p in places if p[1] == "landmark"]
    print(f"{city}: {len(names)} landmarks. {'; '.join(names[:200])}")


if __name__ == "__main__":
    main()
