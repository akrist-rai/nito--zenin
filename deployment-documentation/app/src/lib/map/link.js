// A trip as a link. It only holds what is on the page: the city, who drives, and the two ends. Never the code of a crew.
const end = (p) => [p.lon.toFixed(5), p.lat.toFixed(5), p.name].join(',');

export const write = ({ city, who, from, to }) => `#${new URLSearchParams({ city, who, from: end(from), to: end(to) })}`;

/** Reads such a link. cities: where each city is. Whatever does not fit is left out, and without a city nothing is read. */
export function read(hash, cities, drivers) {
  const q = new URLSearchParams(hash.replace(/^#/, '')), city = q.get('city'), who = q.get('who');
  if (!city || !Object.hasOwn(cities, city)) return null;
  const [lon, lat] = cities[city].at, place = (text) => {
    const [, x, y, name] = /^(-?[\d.]+),(-?[\d.]+),(.*)$/s.exec(text ?? '') ?? [];
    if (!(Math.abs(x - lon) < 1 && Math.abs(y - lat) < 1)) return null; // about 100 km
    return { name: name.replace(/\s+/g, ' ').trim().slice(0, 70) || 'a place', kind: 'place', lon: Number(x), lat: Number(y) };
  };
  return { city, who: drivers.includes(who) ? who : 'everyone', from: place(q.get('from')), to: place(q.get('to')) };
}
