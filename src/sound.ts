// All sounds are synthesized with Web Audio, so the app works offline with no asset files.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = localStorage.getItem('shuffle-club-muted') === '1';

function audio(): { ac: AudioContext; out: GainNode } | null {
  if (muted) return null;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return { ac: ctx, out: master! };
  } catch {
    return null;
  }
}

export const isMuted = () => muted;
export function setMuted(value: boolean) {
  muted = value;
  localStorage.setItem('shuffle-club-muted', value ? '1' : '0');
}

// Browsers only allow audio after a user gesture; resume on the first tap so server-driven sounds can play.
export function unlockAudioOnGesture() {
  const unlock = () => { audio(); };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}

function tone(freq: number, start: number, dur: number, opts: { type?: OscillatorType; gain?: number; to?: number; attack?: number } = {}) {
  const a = audio(); if (!a) return;
  const t = a.ac.currentTime + start;
  const osc = a.ac.createOscillator();
  const g = a.ac.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.3, t + (opts.attack ?? 0.01));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(a.out);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noise(start: number, dur: number, opts: { gain?: number; filter?: BiquadFilterType; freq?: number; to?: number; q?: number } = {}) {
  const a = audio(); if (!a) return;
  const t = a.ac.currentTime + start;
  const buffer = a.ac.createBuffer(1, Math.ceil(a.ac.sampleRate * dur), a.ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = a.ac.createBufferSource();
  src.buffer = buffer;
  const f = a.ac.createBiquadFilter();
  f.type = opts.filter ?? 'bandpass';
  f.frequency.setValueAtTime(opts.freq ?? 2000, t);
  if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
  f.Q.value = opts.q ?? 1;
  const g = a.ac.createGain();
  g.gain.setValueAtTime(opts.gain ?? 0.3, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(a.out);
  src.start(t);
}

const chord = (notes: number[], start: number, dur: number, type: OscillatorType = 'triangle', gain = 0.12) =>
  notes.forEach(n => tone(n, start, dur, { type, gain, attack: 0.02 }));

export const sfx = {
  click: () => tone(900, 0, 0.06, { type: 'square', gain: 0.06, to: 600 }),
  hover: () => tone(1400, 0, 0.03, { gain: 0.03 }),
  pop: () => { tone(500, 0, 0.12, { to: 1100, gain: 0.25 }); tone(1600, 0.05, 0.08, { gain: 0.08 }); },
  remove: () => tone(600, 0, 0.18, { type: 'triangle', to: 150, gain: 0.2 }),
  error: () => { tone(220, 0, 0.12, { type: 'square', gain: 0.1 }); tone(180, 0.12, 0.18, { type: 'square', gain: 0.1 }); },
  beep: () => tone(880, 0, 0.12, { type: 'square', gain: 0.1 }),
  shutter: () => { noise(0, 0.05, { freq: 4000, gain: 0.5 }); noise(0.07, 0.08, { freq: 2500, gain: 0.4 }); },
  shuffle: () => { for (let i = 0; i < 14; i++) noise(i * 0.045, 0.04, { freq: 3000 + Math.random() * 2000, gain: 0.25, q: 2 }); },
  whoosh: () => noise(0, 0.45, { filter: 'bandpass', freq: 300, to: 3000, gain: 0.35, q: 0.8 }),
  slam: () => {
    tone(150, 0, 0.5, { to: 40, gain: 0.7, type: 'sine' });
    noise(0, 0.25, { filter: 'lowpass', freq: 1200, to: 100, gain: 0.6 });
  },
  vs: () => {
    tone(110, 0, 0.9, { type: 'sawtooth', gain: 0.18, to: 55 });
    tone(220, 0, 0.6, { type: 'square', gain: 0.08, to: 110 });
    noise(0, 0.6, { filter: 'highpass', freq: 3000, gain: 0.3 });
  },
  drumroll: (seconds = 1.6) => {
    const hits = Math.floor(seconds / 0.045);
    for (let i = 0; i < hits; i++) noise(i * 0.045, 0.05, { filter: 'bandpass', freq: 220, gain: 0.12 + (i / hits) * 0.35, q: 1.5 });
  },
  cymbal: () => noise(0, 1.4, { filter: 'highpass', freq: 5000, gain: 0.45 }),
  score: () => { tone(660, 0, 0.12, { type: 'triangle', gain: 0.2 }); tone(990, 0.08, 0.25, { type: 'triangle', gain: 0.2 }); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.3, { type: 'triangle', gain: 0.18 })),
  levelUp: () => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.05, 0.18, { type: 'square', gain: 0.05 })),
  fanfare: () => {
    chord([523, 659, 784], 0, 0.22, 'sawtooth', 0.07);
    chord([523, 659, 784], 0.25, 0.12, 'sawtooth', 0.07);
    chord([523, 659, 784], 0.4, 0.12, 'sawtooth', 0.07);
    chord([698, 880, 1047], 0.55, 0.9, 'sawtooth', 0.08);
    chord([784, 988, 1175], 1.2, 1.4, 'sawtooth', 0.09);
    noise(1.2, 1.5, { filter: 'highpass', freq: 6000, gain: 0.25 });
  },
  sadTrombone: () => [392, 370, 349, 294].forEach((f, i) => tone(f, i * 0.35, i === 3 ? 0.9 : 0.32, { type: 'sawtooth', gain: 0.08, to: i === 3 ? 260 : undefined })),
  tick: () => tone(1800, 0, 0.02, { type: 'square', gain: 0.04 }),
};
