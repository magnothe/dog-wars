// Áudio 100% sintetizado com WebAudio: efeitos sonoros e trilhas chiptune.
let ctx = null, master, musicGain, sfxGain, noiseBuf;
const vol = { master: 0.8, music: 0.5, sfx: 0.8 };
const lastPlay = new Map();
let listener = { x: 0, y: 0 };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  comp.connect(master);
  musicGain = ctx.createGain(); musicGain.connect(comp);
  sfxGain = ctx.createGain(); sfxGain.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyVolumes();
}

export function setVolumes(v) { Object.assign(vol, v); applyVolumes(); }
function applyVolumes() {
  if (!ctx) return;
  master.gain.value = vol.master;
  musicGain.gain.value = vol.music * 0.55;
  sfxGain.gain.value = vol.sfx * 0.9;
}
export function setListener(x, y) { listener.x = x; listener.y = y; }

function tone({ f = 440, f2 = null, d = 0.1, type = 'square', v = 0.2, at = 0, attack = 0.005, dest = null, vib = 0, curve = 'exp' }) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) { if (curve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d); else o.frequency.linearRampToValueAtTime(f2, t + d); }
  if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = vib; lg.gain.value = f * 0.06; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + d + 0.05); }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g); g.connect(dest || sfxGain);
  o.start(t); o.stop(t + d + 0.02);
}

function noise({ d = 0.1, v = 0.2, f = 2000, f2 = null, type = 'lowpass', q = 1, at = 0, dest = null }) {
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + d);
  const g = ctx.createGain();
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(fl); fl.connect(g); g.connect(dest || sfxGain);
  s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02);
}

const R = (a, b) => a + Math.random() * (b - a);

const SFX = {
  pistol: () => { tone({ f: 900, f2: 200, d: 0.07, v: 0.12 }); noise({ d: 0.06, v: 0.18, f: 3000, f2: 600 }); },
  revolver: () => { tone({ f: 500, f2: 90, d: 0.15, v: 0.2 }); noise({ d: 0.16, v: 0.3, f: 2400, f2: 300 }); },
  smg: () => { noise({ d: 0.04, v: 0.15, f: 3500, f2: 900, type: 'bandpass', q: 0.7 }); tone({ f: 600, f2: 250, d: 0.03, v: 0.06 }); },
  rifle: () => { noise({ d: 0.08, v: 0.22, f: 2600, f2: 400 }); tone({ f: 300, f2: 80, d: 0.07, v: 0.12 }); },
  shotgun: () => { noise({ d: 0.25, v: 0.35, f: 1800, f2: 150 }); tone({ f: 160, f2: 40, d: 0.2, v: 0.25, type: 'sine' }); },
  sniper: () => { noise({ d: 0.05, v: 0.3, f: 6000, type: 'highpass' }); tone({ f: 1400, f2: 100, d: 0.25, v: 0.15, type: 'sawtooth' }); noise({ d: 0.5, v: 0.08, f: 900, f2: 200, at: 0.03 }); },
  minigun: () => { noise({ d: 0.03, v: 0.12, f: 2800, f2: 1200, type: 'bandpass', q: 1 }); },
  flame: () => { noise({ d: 0.12, v: 0.05, f: 900, f2: 500, type: 'bandpass', q: 0.6 }); },
  rocket: () => { noise({ d: 0.5, v: 0.18, f: 400, f2: 3000, type: 'bandpass', q: 1.5 }); tone({ f: 120, f2: 60, d: 0.3, v: 0.1, type: 'sawtooth' }); },
  squish: () => { tone({ f: R(500, 600), f2: 150, d: 0.12, v: 0.16, type: 'sine' }); noise({ d: 0.04, v: 0.06, f: 1200 }); },
  boing: () => { tone({ f: R(280, 330), f2: 900, d: 0.16, v: 0.14, type: 'triangle', vib: 30 }); },
  boing_s: () => { tone({ f: 600, f2: 1200, d: 0.08, v: 0.07, type: 'triangle' }); },
  tick: () => { tone({ f: R(1200, 1600), f2: 600, d: 0.03, v: 0.06, type: 'square' }); },
  thwack: () => { noise({ d: 0.05, v: 0.2, f: 2000, type: 'bandpass', q: 2 }); tone({ f: 300, f2: 180, d: 0.06, v: 0.1, type: 'sine' }); },
  whoosh: () => { noise({ d: 0.22, v: 0.12, f: 400, f2: 2400, type: 'bandpass', q: 3 }); },
  thump: () => { tone({ f: 180, f2: 50, d: 0.2, v: 0.28, type: 'sine' }); noise({ d: 0.1, v: 0.12, f: 800 }); },
  bubble: () => { tone({ f: R(300, 400), f2: 1300, d: 0.1, v: 0.12, type: 'sine' }); },
  fart: () => { tone({ f: R(70, 90), f2: 45, d: 0.45, v: 0.3, type: 'sawtooth', vib: 22 }); noise({ d: 0.35, v: 0.1, f: 300, type: 'lowpass' }); },
  squeak: () => { tone({ f: 1300, f2: 1900, d: 0.06, v: 0.1, type: 'square' }); tone({ f: 1900, f2: 1100, d: 0.09, v: 0.1, type: 'square', at: 0.06 }); },
  bark_big: () => { noise({ d: 0.12, v: 0.3, f: 900, type: 'bandpass', q: 2 }); tone({ f: 260, f2: 160, d: 0.16, v: 0.25, type: 'sawtooth' }); tone({ f: 240, f2: 140, d: 0.16, v: 0.2, type: 'sawtooth', at: 0.18 }); },
  sparkle: () => { tone({ f: R(1500, 2200), d: 0.06, v: 0.05, type: 'sine' }); },
  sparkle_big: () => { [0, 0.05, 0.1, 0.15, 0.2].forEach((at, i) => tone({ f: 900 + i * 300, d: 0.15, v: 0.09, type: 'triangle', at })); noise({ d: 0.3, v: 0.12, f: 3000, type: 'highpass' }); },
  boom: (o) => { noise({ d: o?.small ? 0.3 : 0.6, v: o?.small ? 0.3 : 0.45, f: 900, f2: 60 }); tone({ f: 110, f2: 35, d: o?.small ? 0.25 : 0.5, v: 0.35, type: 'sine' }); },
  meow: (o) => {
    const k = o?.k || 'normal';
    const base = k === 'boss' ? 260 : k === 'angry' || k === 'hiss' ? 520 : k === 'soft' ? 700 : 600 + Math.random() * 200;
    if (k === 'hiss') { noise({ d: 0.3, v: 0.14, f: 5000, type: 'highpass' }); return; }
    const t = ctx.currentTime;
    const o1 = ctx.createOscillator(), g = ctx.createGain(), bp = ctx.createBiquadFilter();
    o1.type = 'sawtooth'; bp.type = 'bandpass'; bp.Q.value = 3;
    o1.frequency.setValueAtTime(base * 0.8, t); o1.frequency.linearRampToValueAtTime(base * 1.35, t + 0.12); o1.frequency.linearRampToValueAtTime(base * 0.7, t + 0.38);
    bp.frequency.setValueAtTime(900, t); bp.frequency.linearRampToValueAtTime(2200, t + 0.12); bp.frequency.linearRampToValueAtTime(1000, t + 0.38);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(k === 'boss' ? 0.35 : 0.16, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    o1.connect(bp); bp.connect(g); g.connect(sfxGain); o1.start(t); o1.stop(t + 0.45);
  },
  coin: () => { tone({ f: 988, d: 0.05, v: 0.07 }); tone({ f: 1319, d: 0.09, v: 0.07, at: 0.05 }); },
  xp: () => { tone({ f: R(1400, 1700), f2: 2200, d: 0.05, v: 0.035, type: 'sine' }); },
  heart: () => { tone({ f: 660, d: 0.08, v: 0.1, type: 'triangle' }); tone({ f: 880, d: 0.12, v: 0.1, type: 'triangle', at: 0.08 }); },
  hurt: () => { tone({ f: 900, f2: 300, d: 0.18, v: 0.2, type: 'square' }); },
  yip: () => { tone({ f: 1200, f2: 1600, d: 0.06, v: 0.15, type: 'square' }); tone({ f: 1300, f2: 1700, d: 0.06, v: 0.15, type: 'square', at: 0.09 }); },
  levelup: () => { [523, 659, 784, 1047].forEach((f, i) => tone({ f, d: 0.14, v: 0.12, type: 'square', at: i * 0.07 })); },
  dodge: () => { noise({ d: 0.15, v: 0.1, f: 600, f2: 2000, type: 'bandpass', q: 2 }); },
  rush: () => { noise({ d: 0.45, v: 0.2, f: 300, f2: 2500, type: 'bandpass', q: 2 }); tone({ f: 200, f2: 600, d: 0.4, v: 0.12, type: 'sawtooth' }); },
  growl: () => { tone({ f: 90, f2: 70, d: 0.4, v: 0.3, type: 'sawtooth', vib: 18 }); },
  sniff: () => { [0, 0.1, 0.2].forEach(at => noise({ d: 0.06, v: 0.15, f: 3000, type: 'bandpass', q: 3, at })); },
  snort: () => { noise({ d: 0.4, v: 0.25, f: 400, type: 'bandpass', q: 1 }); tone({ f: 110, f2: 70, d: 0.35, v: 0.15, type: 'sawtooth', vib: 30 }); },
  jump: () => { tone({ f: 300, f2: 900, d: 0.2, v: 0.15, type: 'square' }); },
  slam: () => { tone({ f: 140, f2: 30, d: 0.4, v: 0.4, type: 'sine' }); noise({ d: 0.3, v: 0.3, f: 600, f2: 80 }); },
  whistle: () => { tone({ f: 1800, f2: 2400, d: 0.15, v: 0.1, type: 'sine' }); tone({ f: 2400, f2: 1800, d: 0.2, v: 0.1, type: 'sine', at: 0.15 }); },
  freeze: () => { noise({ d: 0.6, v: 0.15, f: 6000, f2: 2000, type: 'highpass' }); [0, 0.08, 0.16].forEach((at, i) => tone({ f: 1600 + i * 400, d: 0.2, v: 0.06, type: 'sine', at })); },
  heal: () => { [660, 880, 1100].forEach((f, i) => tone({ f, d: 0.25, v: 0.08, type: 'sine', at: i * 0.08 })); },
  water: () => { noise({ d: 0.5, v: 0.15, f: 1500, type: 'bandpass', q: 0.8 }); },
  bite: () => { noise({ d: 0.08, v: 0.35, f: 1500, type: 'bandpass', q: 1 }); tone({ f: 200, f2: 60, d: 0.15, v: 0.3, type: 'square' }); },
  zap: () => { tone({ f: 200, f2: 2000, d: 0.25, v: 0.12, type: 'sawtooth' }); noise({ d: 0.2, v: 0.1, f: 4000, type: 'highpass' }); },
  build: () => { [0, 0.08, 0.16].forEach(at => tone({ f: 400, f2: 300, d: 0.05, v: 0.12, type: 'square', at })); },
  turret: () => { tone({ f: 1000, f2: 500, d: 0.03, v: 0.04, type: 'square' }); },
  slash: () => { noise({ d: 0.12, v: 0.2, f: 2000, f2: 5000, type: 'bandpass', q: 3 }); },
  vortex: () => { noise({ d: 1.5, v: 0.12, f: 300, f2: 1800, type: 'bandpass', q: 4 }); },
  coins: () => { [0, 0.05, 0.1, 0.15, 0.2, 0.25].forEach(at => tone({ f: 1200 + Math.random() * 600, d: 0.06, v: 0.06, at })); },
  equip: () => { tone({ f: 400, d: 0.05, v: 0.1 }); tone({ f: 800, d: 0.08, v: 0.1, at: 0.06 }); },
  evolve: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ f, d: 0.3, v: 0.1, type: 'triangle', at: i * 0.08 })); noise({ d: 0.8, v: 0.08, f: 5000, type: 'highpass' }); },
  hack: () => { noise({ d: 0.12, v: 0.1, f: 700, type: 'bandpass', q: 2 }); },
  laser_e: () => { tone({ f: 1800, f2: 400, d: 0.12, v: 0.06, type: 'sawtooth' }); },
  psy: () => { tone({ f: 500, f2: 1200, d: 0.2, v: 0.06, type: 'sine', vib: 40 }); },
  snipe_e: () => { tone({ f: 2000, f2: 300, d: 0.15, v: 0.1, type: 'sawtooth' }); },
  throw: () => { noise({ d: 0.1, v: 0.08, f: 1000, f2: 2000, type: 'bandpass' }); },
  bonk: () => { tone({ f: 220, f2: 120, d: 0.08, v: 0.15, type: 'square' }); },
  orb: () => { tone({ f: 400, f2: 800, d: 0.12, v: 0.08, type: 'sine' }); },
  cannon: () => { tone({ f: 90, f2: 40, d: 0.35, v: 0.35, type: 'sine' }); noise({ d: 0.3, v: 0.25, f: 700, f2: 100 }); },
  laser_big: () => { tone({ f: 120, f2: 80, d: 0.5, v: 0.2, type: 'sawtooth' }); noise({ d: 0.5, v: 0.15, f: 3000, type: 'highpass' }); },
  honk: () => { tone({ f: 380, d: 0.2, v: 0.12, type: 'square' }); tone({ f: 380, d: 0.25, v: 0.12, type: 'square', at: 0.25 }); },
  car: () => { noise({ d: 0.9, v: 0.18, f: 200, f2: 900, type: 'bandpass', q: 1 }); },
  shield: () => { tone({ f: 1200, f2: 800, d: 0.1, v: 0.08, type: 'triangle' }); },
  revive: () => { [392, 523, 659, 784].forEach((f, i) => tone({ f, d: 0.2, v: 0.12, type: 'triangle', at: i * 0.09 })); },
  down: () => { [400, 300, 200].forEach((f, i) => tone({ f, d: 0.2, v: 0.12, type: 'square', at: i * 0.12 })); },
  wave: () => { tone({ f: 220, d: 0.25, v: 0.15, type: 'sawtooth' }); tone({ f: 330, d: 0.4, v: 0.15, type: 'sawtooth', at: 0.25 }); },
  clear: () => { [523, 659, 784, 659, 1047].forEach((f, i) => tone({ f, d: 0.15, v: 0.1, type: 'square', at: i * 0.1 })); },
  boss: () => { tone({ f: 82, d: 1.2, v: 0.3, type: 'sawtooth' }); tone({ f: 123, d: 1.2, v: 0.2, type: 'sawtooth', at: 0.1 }); noise({ d: 1.0, v: 0.1, f: 300 }); },
  click: () => { tone({ f: 700, d: 0.03, v: 0.08, type: 'square' }); },
  buy: () => { [784, 988, 1319].forEach((f, i) => tone({ f, d: 0.1, v: 0.1, type: 'square', at: i * 0.06 })); },
  error: () => { tone({ f: 200, d: 0.15, v: 0.12, type: 'square' }); tone({ f: 150, d: 0.2, v: 0.12, type: 'square', at: 0.12 }); },
  bark: () => { noise({ d: 0.08, v: 0.25, f: 1200, type: 'bandpass', q: 2 }); tone({ f: 420, f2: 260, d: 0.1, v: 0.18, type: 'sawtooth' }); },
  step: () => { noise({ d: 0.03, v: 0.03, f: 800 }); },
};
const LIMIT = { minigun: 0.035, smg: 0.04, flame: 0.08, tick: 0.04, xp: 0.03, coin: 0.05, sparkle: 0.05, meow: 0.25, hurt: 0.1, boom: 0.06, turret: 0.06, boing_s: 0.05 };

export function sfx(name, o = {}) {
  if (!ctx || !SFX[name]) return;
  const now = ctx.currentTime;
  const lim = LIMIT[name] ?? 0.025;
  if (now - (lastPlay.get(name) || 0) < lim) return;
  lastPlay.set(name, now);
  // atenuação por distância
  if (o.x !== undefined) {
    const d = Math.hypot(o.x - listener.x, o.y - listener.y);
    if (d > 420) return;
    if (d > 160 && Math.random() < (d - 160) / 400) return;
  }
  try { SFX[name](o); } catch { /* ignora */ }
}

// ============================================================ MÚSICA
const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);
const TRACKS = {
  lobby: { bpm: 112, root: 60, scale: [0, 2, 4, 7, 9], chords: [[0, 4, 7], [9, 0, 4], [5, 9, 0], [7, 11, 2]], lead: 'triangle', drums: 'light' },
  battle: { bpm: 140, root: 57, scale: [0, 3, 5, 7, 10], chords: [[0, 3, 7], [8, 0, 3], [5, 8, 0], [7, 10, 2]], lead: 'square', drums: 'drive' },
  boss: { bpm: 160, root: 52, scale: [0, 1, 3, 6, 7, 10], chords: [[0, 3, 7], [1, 5, 8], [0, 3, 6], [10, 1, 5]], lead: 'sawtooth', drums: 'heavy' },
};
let music = { name: null, timer: null, step: 0, next: 0, seed: 1 };

export function playMusic(name) {
  if (!ctx) return;
  if (music.name === name) return;
  stopMusic();
  if (!TRACKS[name]) return;
  music = { name, timer: null, step: 0, next: ctx.currentTime + 0.1, seed: 7 };
  music.timer = setInterval(schedule, 50);
}

export function stopMusic() {
  if (music.timer) clearInterval(music.timer);
  music = { name: null, timer: null, step: 0, next: 0, seed: 1 };
}

function schedule() {
  const tr = TRACKS[music.name];
  if (!tr || !ctx) return;
  const stepDur = 60 / tr.bpm / 4; // semicolcheias
  while (music.next < ctx.currentTime + 0.2) {
    const s = music.step, t = music.next;
    const bar = Math.floor(s / 16) % 4, beat = s % 16;
    const chord = tr.chords[bar];
    const at = t - ctx.currentTime;
    // baixo
    if (beat % 4 === 0 || (tr.drums !== 'light' && beat % 4 === 2)) {
      tone({ f: NOTE(tr.root - 24 + chord[0] + (beat === 8 && tr.drums === 'drive' ? 12 : 0)), d: stepDur * 1.8, v: 0.22, type: 'triangle', at: Math.max(0, at), dest: musicGain });
    }
    // arpejo
    if (beat % 2 === 0) {
      const n = chord[(beat / 2) % 3] + (beat >= 8 ? 12 : 0);
      tone({ f: NOTE(tr.root + n), d: stepDur * 1.5, v: 0.045, type: 'square', at: Math.max(0, at), dest: musicGain });
    }
    // melodia pseudo-aleatória porém repetitiva (semente por compasso)
    const rnd = ((Math.sin((bar * 16 + beat) * 12.9898 + music.seed) * 43758.5453) % 1 + 1) % 1;
    if ((beat % 4 === 0 && rnd > 0.25) || (beat % 4 === 3 && rnd > 0.7)) {
      const deg = tr.scale[Math.floor(rnd * tr.scale.length)];
      tone({ f: NOTE(tr.root + 12 + deg + (rnd > 0.8 ? 12 : 0)), d: stepDur * (rnd > 0.6 ? 3 : 1.6), v: 0.06, type: tr.lead, at: Math.max(0, at), dest: musicGain, vib: rnd > 0.6 ? 5 : 0 });
    }
    // bateria
    if (beat % 8 === 0 || (tr.drums === 'heavy' && beat % 4 === 0) || (tr.drums === 'drive' && beat === 10)) tone({ f: 150, f2: 40, d: 0.18, v: 0.35, type: 'sine', at: Math.max(0, at), dest: musicGain });
    if (beat % 8 === 4) noise({ d: 0.12, v: tr.drums === 'light' ? 0.08 : 0.16, f: 1800, type: 'bandpass', q: 0.8, at: Math.max(0, at), dest: musicGain });
    if (tr.drums !== 'light' ? beat % 2 === 0 : beat % 4 === 2) noise({ d: 0.03, v: 0.05, f: 7000, type: 'highpass', at: Math.max(0, at), dest: musicGain });
    music.step++;
    music.next += stepDur;
    if (music.step % 64 === 0) music.seed = (music.seed * 1.37 + 1) % 97;
  }
}
