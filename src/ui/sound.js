// Alert sounds, generated on the spot: nothing to download. The user's own sound (wav, mp3, ogg) plays the same way.
const SOUNDS = { sino: 'Sino', gota: 'Gota', pop: 'Pop', moeda: 'Moeda', harpa: 'Harpa' };
let audio = null, soundAt = 0, soundRest = 0;
const own = new Map();
async function playSound(id, volume = 50, data = '') {
  if (!id || (!SOUNDS[id] && !data)) return false;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') await audio.resume();
  clearTimeout(soundRest); soundRest = setTimeout(() => audio.suspend(), 9000); // while silent, audio doesn't keep using the processor
  const t = audio.currentTime + 0.02, out = audio.createGain();
  out.gain.value = (volume / 100) ** 1.6; out.connect(audio.destination);
  if (data) {
    if (!own.has(data)) { own.clear(); own.set(data, await audio.decodeAudioData(Uint8Array.from(atob(data.split(',')[1]), (c) => c.charCodeAt(0)).buffer)); }
    const s = audio.createBufferSource(); s.buffer = own.get(data); s.connect(out); s.start(); s.stop(audio.currentTime + 8);
    return true;
  }
  // tone: frequency, start, duration, strength, type, final frequency
  const tone = (f, at, len, g, type = 'sine', to = f) => {
    const o = audio.createOscillator(), v = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t + at); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + at + len * 0.6);
    v.gain.setValueAtTime(0.0001, t + at); v.gain.exponentialRampToValueAtTime(g, t + at + 0.008); v.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
    o.connect(v).connect(out); o.start(t + at); o.stop(t + at + len + 0.02);
  };
  ({
    sino() { for (const [m, g, l] of [[1, 0.31, 1.4], [2, 0.13, 0.9], [3.01, 0.07, 0.5], [4.2, 0.03, 0.3]]) { tone(880 * m, 0, l, g); tone(1174.7 * m, 0.13, l, g * 0.9); } },
    gota() { tone(520, 0, 0.18, 0.82, 'sine', 1250); tone(700, 0.13, 0.24, 0.55, 'sine', 1650); },
    pop() { tone(460, 0, 0.17, 0.8, 'sine', 190); tone(920, 0, 0.07, 0.14, 'sine', 420); },
    moeda() { tone(987.8, 0, 0.11, 0.42, 'triangle'); tone(1318.5, 0.08, 0.6, 0.56, 'triangle'); tone(2637, 0.08, 0.35, 0.1); },
    harpa() { [523.3, 659.3, 784, 1046.5].forEach((f, i) => { tone(f, i * 0.075, 0.9, 0.34, 'triangle'); tone(f * 2, i * 0.075, 0.4, 0.07); }); },
  })[id]();
  return true;
}
// Several alerts at once: a single sound.
function alertSound(x) { const now = Date.now(); if (now - soundAt < 1500) return; soundAt = now; playSound(x.id, x.volume, x.data).catch(() => {}); }
