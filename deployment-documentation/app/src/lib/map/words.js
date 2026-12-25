// The sentences of the map page.
export const urgent = (who) => who === 'ambulance' || who === 'fire';
/** What is said on the way. keeps: other trips are sent around. steady: the online copy, which does not show how fast each road is. */
export function riding({ keeps, steady }, who) {
  if (urgent(who)) return keeps ? ['road kept clear', 'other trips are sent around these roads from 3 minutes before to 3 minutes after.'] : ['the quickest way', 'roads are only kept clear for a crew with a code.'];
  return ['on the way', steady ? 'drawn at one steady speed.' : 'looks for a better way every 2 minutes and offers it. never switches by itself.'];
}
export const long = (metres) => (metres >= 995 ? `${(metres / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(metres / 10) * 10)} m`);
export const clock = (seconds) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }).format(seconds * 1000);

/** What the times stand on: the start of the sentence, and the rest. */
export function stands({ at, mode }) {
  if (mode === 'forecast') return ['forecast', `from readings of ${clock(at)}.`];
  if (mode === 'typical') return ['typical speeds', `for this hour. the last readings are from ${clock(at)}, too old for a forecast.`];
  return ['assumed speeds', 'because there are no readings for this city yet.'];
}

export function say({ minutes, km, quickest, shortest, cleared, avoided }, who) {
  const later = minutes - quickest.minutes;
  if (urgent(who)) return `${km} km. every way weighed by the time each road will take. ${shortest.km < km ? `the shortest is ${shortest.km} km and ${shortest.minutes > minutes ? `${shortest.minutes - minutes} min slower` : 'takes as long'}.` : 'it is also the shortest.'}`;
  const than = later > 0 ? `${later} min slower than the quickest way` : 'as quick as the quickest way';
  if (cleared) return `${km} km. ${than}, which is kept clear for an ambulance.`;
  return avoided.length ? `${km} km. ${than}, so ${avoided[0].toLowerCase()} does not take every trip.` : `${km} km. the quickest way right now.`;
}
