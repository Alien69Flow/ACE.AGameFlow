// Shared Web Audio sound effects for minigames and ambient music for the mine.
let sharedCtx: AudioContext | null = null;

const getCtx = (): AudioContext | null => {
  if (sharedCtx && sharedCtx.state !== 'closed') {
    if (sharedCtx.state === 'suspended') sharedCtx.resume().catch(() => {});
    return sharedCtx;
  }
  try {
    const Ctor = window.AudioContext || (window as any).webkitAudioContext;
    sharedCtx = new Ctor();
    return sharedCtx;
  } catch {
    return null;
  }
};

let muted = false;
export const setSoundsMuted = (value: boolean) => { muted = value; };

type OscType = OscillatorType;

const tone = (freq: number, duration: number, opts: { type?: OscType; volume?: number; delay?: number; sweepTo?: number } = {}) => {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  const { type = 'sine', volume = 0.15, delay = 0, sweepTo } = opts;
  try {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (sweepTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, sweepTo), start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.start(start);
    osc.stop(start + duration);
  } catch { /* silent */ }
};

const noise = (duration: number, volume = 0.2, delay = 0) => {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delay;
    const frames = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buffer;
    src.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    src.start(start);
  } catch { /* silent */ }
};

export const gameSounds = {
  hit: () => tone(660, 0.1, { type: 'square', volume: 0.08, sweepTo: 990 }),
  coin: () => { tone(880, 0.08, { type: 'square', volume: 0.07 }); tone(1320, 0.12, { type: 'square', volume: 0.07, delay: 0.06 }); },
  miss: () => tone(220, 0.25, { type: 'sawtooth', volume: 0.1, sweepTo: 80 }),
  explode: () => { noise(0.35, 0.25); tone(90, 0.3, { type: 'sawtooth', volume: 0.15, sweepTo: 40 }); },
  laser: () => tone(1200, 0.12, { type: 'sawtooth', volume: 0.06, sweepTo: 300 }),
  flip: () => tone(500, 0.06, { type: 'triangle', volume: 0.08 }),
  match: () => { tone(523, 0.1, { volume: 0.1 }); tone(784, 0.15, { volume: 0.1, delay: 0.08 }); },
  crash: () => { noise(0.25, 0.3); tone(140, 0.2, { type: 'square', volume: 0.12, sweepTo: 60 }); },
  place: () => tone(350, 0.08, { type: 'triangle', volume: 0.1 }),
  levelUp: () => { tone(523, 0.12, { volume: 0.12 }); tone(659, 0.12, { volume: 0.12, delay: 0.1 }); tone(784, 0.12, { volume: 0.12, delay: 0.2 }); tone(1047, 0.25, { volume: 0.12, delay: 0.3 }); },
  gameOver: () => { tone(392, 0.2, { type: 'triangle', volume: 0.12 }); tone(330, 0.2, { type: 'triangle', volume: 0.12, delay: 0.18 }); tone(262, 0.4, { type: 'triangle', volume: 0.12, delay: 0.36 }); },
  combo: (level: number) => tone(600 + Math.min(level, 10) * 80, 0.09, { type: 'square', volume: 0.07 }),
  countdown: () => tone(440, 0.12, { type: 'triangle', volume: 0.1 }),
};

// --- Ambient mine music: slow evolving pad loop ---
let ambientNodes: { osc: OscillatorNode[]; gain: GainNode; interval: number } | null = null;

// Minor pentatonic drone notes for a sci-fi mining vibe
const AMBIENT_NOTES = [110, 130.81, 146.83, 164.81, 196];

export const startMineMusic = () => {
  if (muted || ambientNodes) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.035, ctx.currentTime + 3);

    const oscs = AMBIENT_NOTES.map((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freq;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 + i * 0.02;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 1.5;
      lfo.connect(lfoGain).connect(osc.frequency);
      lfo.start();
      osc.connect(gain);
      osc.start();
      (osc as any)._lfo = lfo;
      return osc;
    });

    // Slow pulsing bass note every 4s for rhythm
    const interval = window.setInterval(() => {
      if (muted) return;
      tone(55, 1.8, { type: 'sine', volume: 0.05 });
      if (Math.random() < 0.4) tone(AMBIENT_NOTES[Math.floor(Math.random() * AMBIENT_NOTES.length)] * 2, 0.6, { type: 'triangle', volume: 0.02, delay: 0.8 });
    }, 4000);

    ambientNodes = { osc: oscs, gain, interval };
  } catch { /* silent */ }
};

export const stopMineMusic = () => {
  if (!ambientNodes) return;
  const { osc, gain, interval } = ambientNodes;
  ambientNodes = null;
  try {
    clearInterval(interval);
    gain.gain.linearRampToValueAtTime(0.0001, (sharedCtx?.currentTime ?? 0) + 1);
    setTimeout(() => {
      osc.forEach(o => { try { const lfo = (o as any)._lfo; if (lfo) lfo.stop(); o.stop(); } catch { /* stopped */ } });
    }, 1200);
  } catch { /* silent */ }
};
