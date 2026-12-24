// What can be heard on the drive: the next turn, and a siren. Both are silent until somebody switches them on.
import { long } from './words.js';

const DO = { left: 'turn left', right: 'turn right', back: 'turn round', straight: 'go straight on' };
/** What to say about the next turn, or null. next: its turn, street, how far it is and where along the trip. said: what has been said already. pace: at 8 times the speed there is only time for one sentence. */
export function announce(next, said, pace = 1) {
  if (!next) return null;
  const what = DO[next.turn] ?? DO.straight, into = !next.street ? '' : what === DO.straight ? `, on ${next.street}` : ` into ${next.street}`;
  for (const [name, from, words] of pace > 1 ? [['near', 190, `${what}${into}`]] : [['near', 45, what], ['far', 230, `in ${long(next.metres).replace(/ m$/, ' metres')}, ${what}${into}`]]) {
    if (next.metres > from) continue;
    const key = `${name} ${next.at}`; if (said.has(key)) return null;
    said.add(key); if (name === 'near') said.add(`far ${next.at}`);
    return words;
  }
  return null;
}

/** Speaks with the voice of the device. */
export function say(words, synth = globalThis.speechSynthesis, Words = globalThis.SpeechSynthesisUtterance) {
  if (!synth || !Words) return false;
  synth.cancel(); // the newest turn is the one that counts
  const u = new Words(words); u.lang = 'en-IN'; u.rate = 1.05; synth.speak(u);
  return true;
}
export const hush = (synth = globalThis.speechSynthesis) => synth?.cancel();

/** A siren that rises and falls. Returns how to stop it. */
export function siren(Sound = globalThis.AudioContext) {
  if (!Sound) return () => {};
  const c = new Sound(), tone = c.createOscillator(), wave = c.createOscillator(), depth = c.createGain(), soft = c.createBiquadFilter(), loud = c.createGain();
  tone.type = 'sawtooth'; tone.frequency.value = 900; wave.type = 'triangle'; wave.frequency.value = 0.55; depth.gain.value = 360; soft.type = 'lowpass'; soft.frequency.value = 1700;
  loud.gain.setValueAtTime(0, c.currentTime); loud.gain.linearRampToValueAtTime(0.035, c.currentTime + 0.4);
  wave.connect(depth).connect(tone.frequency); tone.connect(soft).connect(loud).connect(c.destination); tone.start(); wave.start();
  return () => { loud.gain.cancelScheduledValues(c.currentTime); loud.gain.setTargetAtTime(0, c.currentTime, 0.08); setTimeout(() => c.close(), 400); };
}
