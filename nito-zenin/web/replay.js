// Only synthetic settings travel in a replay link. Ignore unknown or invalid values.
export function replaySettings(search) {
  const params = new URLSearchParams(search)
  const event = params.get('event')
  const integer = (name, max, fallback) => {
    const value = params.get(name)
    return /^\d+$/.test(value) && Number(value) <= max ? Number(value) : fallback
  }
  return {
    event:['delay','none','shift'].includes(event) ? event : 'delay',
    demand:integer('demand',120,36),
    seed:integer('seed',9999,7),
    step:integer('step',35,13),
  }
}
