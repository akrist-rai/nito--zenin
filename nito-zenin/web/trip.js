// Snapshot coordinates use GeoJSON order. Leaflet expects latitude first.
export const latLng = ([lon,lat]) => [lat,lon]
export const ends = row => row.id.slice(row.id.indexOf(':')+1).split('|')

export function stopIndex(rows) {
  const stops = new Map()
  for (const row of rows) {
    if (!row.free) continue
    const [a,b] = ends(row)
    for (const [id,name,point,side] of [
      [a,row.origin,row.line[0],'origin'], [b,row.destination,row.line.at(-1),'destination']
    ]) {
      const stop = stops.get(id) || {id,name:name || id,pos:latLng(point)}
      stop[side] = true
      stops.set(id,stop)
    }
  }
  return stops
}

export function matchingStops(stops,side,query) {
  const q = query.trim().toLowerCase()
  const rank = stop => {
    const name = stop.name.toLowerCase(), id = stop.id.toLowerCase()
    if (id === q || name === q) return 0
    if (name.startsWith(q) || id.startsWith(q)) return 1
    return name.includes(q) || id.includes(q) ? 2 : Infinity
  }
  return [...stops.values()].filter(stop => stop[side] && Number.isFinite(rank(stop)))
    .sort((a,b) => rank(a)-rank(b)).slice(0,24)
}

export function speedAt(row,period,hour) {
  if (period === 'typical') return row.profile[hour]
  return period === 'forecast' ? row.next_hour_kmh : row.speed
}

// Use the accepted plan throughout. Form controls can change during a request.
export function exportTrip(city,rows,plan,objective) {
  const path = plan.paths[objective]
  return {
    type:'FeatureCollection',
    metadata:{
      city,objective,origin:plan.origin,destination:plan.destination,
      seconds:path.seconds,metres:path.metres,litres:path.litres,inr:path.inr,
      assumptions:plan.assumptions,coordination:plan.coordination,
    },
    features:path.links.map((link,i) => {
      const row = rows.get(link)
      return {
        type:'Feature',
        geometry:{type:'LineString',coordinates:row.line},
        properties:{
          link,sequence:i+1,kmh:speedAt(row,plan.period,plan.hour_ist),
          asOf:plan.as_of,basis:plan.period,hour_ist:plan.hour_ist,
          forecast_kmh:row.next_hour_kmh ?? null,
          slow_probability:row.event_probability?.slow ?? null,
          fast_probability:row.event_probability?.fast ?? null,
          scope:plan.scope,source:'Reclaim',
        },
      }
    }),
  }
}

// A partially returned street route must not replace a usable bus plan.
export function streetRoutes(response) {
  if (response?.code !== 'Ok' || !Array.isArray(response.routes)) return []
  const point = p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])
    && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90
  const positive = value => Number.isFinite(value) && value >= 0
  return response.routes.filter(route =>
    positive(route?.duration) && positive(route.distance)
    && Array.isArray(route.geometry?.coordinates) && route.geometry.coordinates.length >= 2
    && route.geometry.coordinates.every(point)
    && Array.isArray(route.legs) && route.legs.length > 0
    && route.legs.every(leg => Array.isArray(leg?.steps) && leg.steps.length > 0
      && leg.steps.every(step => positive(step?.distance) && point(step.maneuver?.location)
        && typeof step.maneuver.type === 'string' && step.maneuver.type.length > 0)))
}
