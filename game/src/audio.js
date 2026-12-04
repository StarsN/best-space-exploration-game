// audio.js — one clear job: tiny synthesized sounds, no audio files.
// Every sound is an oscillator blip made in code, so the game ships no assets
// and loads nothing over the network. Audio starts only after a user gesture.
export function createAudio() {
  return { ctx: null, enabled: true, thrustOsc: null, thrustGain: null };
}

function ensureContext(audio) {
  if (audio.ctx) return audio.ctx;
  try {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    audio.ctx = new Ctor();
  } catch {
    return null;
  }
  return audio.ctx;
}

export function unlockAudio(audio) {
  const ctx = ensureContext(audio);
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
}

function blip(audio, frequency, duration, type, volume, slideTo) {
  if (!audio.enabled) return;
  const ctx = ensureContext(audio);
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + duration);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // Sound is garnish: a failure here must never break the game.
  }
}

export function playScanPing(audio) {
  blip(audio, 880, 0.5, 'sine', 0.12, 440);
}

export function playDiscoveryChime(audio) {
  blip(audio, 523, 0.18, 'triangle', 0.14);
  setTimeout(() => blip(audio, 784, 0.3, 'triangle', 0.14), 120);
  setTimeout(() => blip(audio, 1046, 0.4, 'triangle', 0.12), 260);
}

export function playMineTick(audio) {
  blip(audio, 220, 0.08, 'square', 0.05, 180);
}

export function playDockClunk(audio) {
  blip(audio, 140, 0.2, 'sine', 0.16, 70);
}

export function playAlarm(audio) {
  blip(audio, 330, 0.25, 'sawtooth', 0.08, 220);
}

export function setThrustHum(audio, on) {
  const ctx = ensureContext(audio);
  if (!ctx) return;
  try {
    if (on && !audio.thrustOsc) {
      audio.thrustOsc = ctx.createOscillator();
      audio.thrustGain = ctx.createGain();
      audio.thrustOsc.type = 'sawtooth';
      audio.thrustOsc.frequency.value = 55;
      audio.thrustGain.gain.value = 0.035;
      audio.thrustOsc.connect(audio.thrustGain);
      audio.thrustGain.connect(ctx.destination);
      audio.thrustOsc.start();
    } else if (!on && audio.thrustOsc) {
      audio.thrustOsc.stop();
      audio.thrustOsc.disconnect();
      audio.thrustGain.disconnect();
      audio.thrustOsc = null;
      audio.thrustGain = null;
    }
  } catch {
    // Hum is garnish too.
  }
}
