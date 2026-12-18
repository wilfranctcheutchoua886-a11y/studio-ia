/*
 * Générateur de musique sur l'appareil (aucun serveur).
 * Le titre et le texte servent de graine : même texte = même morceau.
 * Instruments synthétisés avec WebAudio, rendu dans un OfflineAudioContext.
 */
'use strict';

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  minorPent: [0, 3, 5, 7, 10],
  majorPent: [0, 2, 4, 7, 9]
};

/* 16 pas par mesure : x = coup fort, o = coup léger, . = silence */
const STYLES = {
  afrobeat: {
    nom: 'Afrobeat', bpm: [98, 108], chordScale: 'dorian', melScale: 'minorPent', swing: 0.08,
    kick: 'x..x..x...x..x..', snare: '....x.......x..o', hat: 'o.o.o.o.o.o.o.o.',
    shaker: 'xoxoxoxoxoxoxoxo', perc: '..x..x...x..x.x.', bass: 'x..x..x...x.x...',
    stab: '..x...x...x...x.', prog: [[0, 5, 3, 4], [0, 3, 4, 3], [0, 4, 5, 3]],
    bassKind: 'sub', chordKind: 'pluck', leadKind: 'pluck', delay: 0.3
  },
  pop: {
    nom: 'Pop', bpm: [110, 122], chordScale: 'major', melScale: 'major', swing: 0,
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'o.o.o.o.o.o.o.o.',
    shaker: '', perc: '', bass: 'x.x.x.x.x.x.x.x.',
    stab: '', prog: [[0, 4, 5, 3], [0, 5, 3, 4], [3, 0, 4, 5]],
    bassKind: 'saw', chordKind: 'pad', leadKind: 'sine', delay: 0.2
  },
  lofi: {
    nom: 'Lo-fi calme', bpm: [72, 84], chordScale: 'dorian', melScale: 'minorPent', swing: 0.18,
    kick: 'x.....x...x.....', snare: '....x.......x...', hat: 'o.o.o.o.o.o.o.o.',
    shaker: '', perc: '', bass: 'x.....x...x.....',
    stab: 'x.......x.......', prog: [[1, 4, 0, 0], [0, 3, 1, 4], [5, 1, 4, 0]],
    bassKind: 'sub', chordKind: 'keys', leadKind: 'bell', delay: 0.35, seventh: true, noise: true
  },
  hiphop: {
    nom: 'Hip-hop', bpm: [84, 96], chordScale: 'minor', melScale: 'minorPent', swing: 0.05,
    kick: 'x.....x..x......', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx',
    shaker: '', perc: '', bass: 'x.....x..x......',
    stab: '', prog: [[0, 5, 2, 6], [0, 3, 4, 0], [0, 6, 5, 4]],
    bassKind: '808', chordKind: 'pad', leadKind: 'bell', delay: 0.25
  },
  electro: {
    nom: 'Électro / dance', bpm: [120, 128], chordScale: 'minor', melScale: 'minorPent', swing: 0,
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..o...o...o...o.',
    shaker: 'o.o.o.o.o.o.o.o.', perc: '', bass: '.x.x.x.x.x.x.x.x',
    stab: '..x...x...x...x.', prog: [[0, 5, 2, 6], [0, 2, 5, 4], [5, 3, 0, 4]],
    bassKind: 'saw', chordKind: 'pad', leadKind: 'saw', delay: 0.3
  },
  calme: {
    nom: 'Ambiance calme', bpm: [60, 72], chordScale: 'major', melScale: 'majorPent', swing: 0,
    kick: '', snare: '', hat: '', shaker: '', perc: '', bass: 'x...............',
    stab: '', prog: [[0, 3, 4, 0], [0, 5, 3, 4]],
    bassKind: 'sub', chordKind: 'pad', leadKind: 'bell', delay: 0.4, noDrums: true
  }
};

const KEYWORD_STYLE = [
  [/danse|dansant|fete|party|joie|joyeux|afro|soleil|ete|africain|dance/, 'afrobeat'],
  [/amour|coeur|love|romance|pop|sourire/, 'pop'],
  [/triste|pluie|nuit|reve|calme|etude|cafe|nostalg|lofi|doux/, 'lofi'],
  [/rap|hip|rue|street|force|argent|ambition|drill|trap/, 'hiphop'],
  [/club|electro|techno|house|nuit blanche|energie|sport|vitesse/, 'electro'],
  [/paix|meditation|relax|ocean|mer|nature|foret|prière|priere|ambient/, 'calme']
];

function pickStyle(text, seed) {
  const t = norm(text);
  for (const [re, name] of KEYWORD_STYLE) if (re.test(t)) return name;
  const names = Object.keys(STYLES);
  return names[seed % names.length];
}

const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

function makeNoise(ctx) {
  const len = ctx.sampleRate;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let s = 12345;
  for (let i = 0; i < len; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    d[i] = (s / 4294967296) * 2 - 1;
  }
  return buf;
}

function makeImpulse(ctx, seconds, decay) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let s = 987654 + c * 777;
    for (let i = 0; i < len; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      d[i] = ((s / 4294967296) * 2 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return buf;
}

/* ---------- instruments ---------- */
function env(g, t, a, peak, d, sustain, r, dur) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * sustain), t + a + d);
  g.gain.setValueAtTime(Math.max(0.0001, peak * sustain), t + Math.max(a + d, dur));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + d, dur) + r);
}

function Kit(ctx, bus) {
  const noise = makeNoise(ctx);
  const self = {};

  function noiseSrc(t, dur) {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.start(t, Math.random() * 0.5, dur);
    return s;
  }

  self.kick = (t, v) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.13);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.95 * v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g); g.connect(bus.dry);
    o.start(t); o.stop(t + 0.4);
  };
  self.snare = (t, v) => {
    const n = noiseSrc(t, 0.25), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.7;
    env(g, t, 0.002, 0.5 * v, 0.12, 0.1, 0.1, 0.12);
    n.connect(f); f.connect(g); g.connect(bus.dry); g.connect(bus.verb);
    const o = ctx.createOscillator(), g2 = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.1);
    env(g2, t, 0.002, 0.35 * v, 0.1, 0.1, 0.05, 0.1);
    o.connect(g2); g2.connect(bus.dry);
    o.start(t); o.stop(t + 0.3);
  };
  self.clap = (t, v) => {
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.011;
      const n = noiseSrc(tt, 0.2), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 1.1;
      env(g, tt, 0.001, 0.35 * v, i === 2 ? 0.12 : 0.02, 0.1, 0.06, i === 2 ? 0.1 : 0.01);
      n.connect(f); f.connect(g); g.connect(bus.dry); if (i === 2) g.connect(bus.verb);
    }
  };
  self.hat = (t, v, open) => {
    const n = noiseSrc(t, 0.3), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'highpass'; f.frequency.value = 7500;
    env(g, t, 0.001, 0.18 * v, open ? 0.15 : 0.03, 0.05, 0.02, open ? 0.1 : 0.02);
    n.connect(f); f.connect(g); g.connect(bus.dry);
  };
  self.shaker = (t, v) => {
    const n = noiseSrc(t, 0.2), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.frequency.value = 5500; f.Q.value = 1.5;
    env(g, t, 0.01, 0.12 * v, 0.05, 0.1, 0.03, 0.03);
    n.connect(f); f.connect(g); g.connect(bus.dry);
  };
  self.conga = (t, v, hi) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    const f0 = hi ? 330 : 220;
    o.frequency.setValueAtTime(f0 * 1.25, t);
    o.frequency.exponentialRampToValueAtTime(f0, t + 0.05);
    env(g, t, 0.002, 0.3 * v, 0.14, 0.05, 0.05, 0.06);
    o.connect(g); g.connect(bus.dry); g.connect(bus.verb);
    o.start(t); o.stop(t + 0.35);
  };
  self.vinyl = (t, dur) => {
    const s = ctx.createBufferSource();
    s.buffer = noise; s.loop = true;
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.frequency.value = 3000; f.Q.value = 0.4;
    g.gain.value = 0.012;
    s.connect(f); f.connect(g); g.connect(bus.dry);
    s.start(t); s.stop(t + dur);
  };

  self.bass = (kind, t, dur, midi, v) => {
    const f0 = mtof(midi);
    const g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    if (kind === '808') {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0 * 1.6, t);
      o.frequency.exponentialRampToValueAtTime(f0, t + 0.06);
      env(g, t, 0.004, 0.75 * v, 0.2, 0.55, 0.15, dur);
      lp.frequency.value = 400;
      o.connect(lp); lp.connect(g); g.connect(bus.dry);
      o.start(t); o.stop(t + dur + 0.25);
    } else if (kind === 'saw') {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f0;
      lp.frequency.setValueAtTime(900, t);
      lp.frequency.exponentialRampToValueAtTime(250, t + Math.min(dur, 0.3));
      lp.Q.value = 3;
      env(g, t, 0.005, 0.4 * v, 0.1, 0.6, 0.06, dur);
      o.connect(lp); lp.connect(g); g.connect(bus.dry);
      o.start(t); o.stop(t + dur + 0.1);
    } else {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator();
      o.type = 'sine'; o.frequency.value = f0;
      o2.type = 'triangle'; o2.frequency.value = f0 * 2;
      const g2 = ctx.createGain(); g2.gain.value = 0.2;
      lp.frequency.value = 600;
      env(g, t, 0.01, 0.6 * v, 0.12, 0.7, 0.08, dur);
      o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(bus.dry);
      o.start(t); o2.start(t); o.stop(t + dur + 0.15); o2.stop(t + dur + 0.15);
    }
  };

  self.chord = (kind, t, dur, midis, v) => {
    midis.forEach((m, i) => {
      const f0 = mtof(m);
      const g = ctx.createGain(), lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      if (kind === 'pad') {
        lp.frequency.value = 1400;
        env(g, t, Math.min(0.5, dur * 0.4), 0.075 * v, 0.2, 0.8, 0.6, dur);
        [-7, 0, 7].forEach(det => {
          const o = ctx.createOscillator();
          o.type = 'sawtooth'; o.frequency.value = f0; o.detune.value = det;
          o.connect(lp); o.start(t); o.stop(t + dur + 0.7);
        });
        lp.connect(g); g.connect(bus.dry); g.connect(bus.verb);
      } else if (kind === 'keys') {
        const o = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f0;
        mod.type = 'sine'; mod.frequency.value = f0 * 2;
        mg.gain.setValueAtTime(f0 * 1.2, t);
        mg.gain.exponentialRampToValueAtTime(f0 * 0.05, t + 0.8);
        mod.connect(mg); mg.connect(o.frequency);
        env(g, t + i * 0.012, 0.005, 0.12 * v, 0.9, 0.2, 0.3, dur);
        lp.frequency.value = 2500;
        o.connect(lp); lp.connect(g); g.connect(bus.dry); g.connect(bus.verb);
        o.start(t); mod.start(t); o.stop(t + dur + 0.4); mod.stop(t + dur + 0.4);
      } else {
        const o = ctx.createOscillator();
        o.type = 'square'; o.frequency.value = f0;
        lp.frequency.setValueAtTime(3000, t);
        lp.frequency.exponentialRampToValueAtTime(500, t + 0.18);
        env(g, t, 0.003, 0.06 * v, 0.12, 0.15, 0.05, Math.min(dur, 0.2));
        o.connect(lp); lp.connect(g); g.connect(bus.dry); g.connect(bus.verb);
        o.start(t); o.stop(t + 0.5);
      }
    });
  };

  self.lead = (kind, t, dur, midi, v) => {
    const f0 = mtof(midi);
    const g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    if (kind === 'bell') {
      [[1, 1], [2.76, 0.35], [5.4, 0.12]].forEach(([r, a]) => {
        const o = ctx.createOscillator(), gg = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f0 * r;
        env(gg, t, 0.003, 0.14 * v * a, 0.8, 0.1, 0.4, dur);
        o.connect(gg); gg.connect(bus.dry); gg.connect(bus.verb); gg.connect(bus.echo);
        o.start(t); o.stop(t + dur + 1.3);
      });
      return;
    }
    const o = ctx.createOscillator();
    o.type = kind === 'saw' ? 'sawtooth' : (kind === 'pluck' ? 'triangle' : 'sine');
    o.frequency.value = f0;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 5.5; lg.gain.value = f0 * 0.006;
    lfo.connect(lg); lg.connect(o.frequency);
    lp.frequency.value = kind === 'saw' ? 2400 : 3200;
    if (kind === 'pluck') env(g, t, 0.004, 0.2 * v, 0.25, 0.25, 0.1, dur);
    else env(g, t, 0.02, 0.17 * v, 0.1, 0.8, 0.12, dur);
    o.connect(lp); lp.connect(g); g.connect(bus.dry); g.connect(bus.verb); g.connect(bus.echo);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.2); lfo.stop(t + dur + 0.2);
  };
  return self;
}

/* ---------- composition ---------- */
function scaleNote(scale, degree, rootMidi) {
  const n = scale.length;
  const oct = Math.floor(degree / n);
  const idx = ((degree % n) + n) % n;
  return rootMidi + scale[idx] + 12 * oct;
}

function buildMotif(r, len) {
  /* motif : liste de {step (0-31 sur 2 mesures), deg, len} */
  const rhythms = [
    [0, 3, 6, 8, 11, 14], [0, 2, 4, 8, 10, 12], [0, 4, 6, 8, 12, 14],
    [0, 3, 4, 8, 11, 12], [0, 6, 8, 10, 14, 16]
  ];
  const rh = rhythms[Math.floor(r() * rhythms.length)];
  const out = [];
  let deg = Math.floor(r() * 3);
  rh.forEach((st, i) => {
    const next = rh[i + 1] != null ? rh[i + 1] : 32;
    deg += [-2, -1, -1, 0, 1, 1, 2][Math.floor(r() * 7)];
    deg = clamp(deg, -2, 7);
    out.push({ step: st, deg, len: Math.max(1, Math.min(next - st, 4 + Math.floor(r() * 3))) });
  });
  return out;
}

async function renderSong(opts) {
  const title = (opts.title || '').trim();
  const text = (opts.text || '').trim();
  const seed = hash(title + '|' + text + '|' + (opts.style || ''));
  const r = rng(seed);
  const styleName = opts.style && STYLES[opts.style] ? opts.style : pickStyle(title + ' ' + text, seed);
  const st = STYLES[styleName];
  const bpm = Math.round(st.bpm[0] + r() * (st.bpm[1] - st.bpm[0]));
  const seconds = clamp(opts.seconds || 60, 15, 150);
  const barSec = 240 / bpm;
  const totalBars = Math.max(6, Math.round(seconds / barSec));
  const dur = totalBars * barSec;
  const sr = 44100;
  const tail = 3;
  const ctx = new OfflineAudioContext(2, Math.ceil((dur + tail) * sr), sr);

  /* bus d'effets */
  const master = ctx.createGain(); master.gain.value = 0.85;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
  master.connect(comp); comp.connect(ctx.destination);
  const dry = ctx.createGain(); dry.connect(master);
  const verb = ctx.createGain(); verb.gain.value = 0.35;
  const conv = ctx.createConvolver(); conv.buffer = makeImpulse(ctx, 2.2, 2.4);
  verb.connect(conv); conv.connect(master);
  const echo = ctx.createGain(); echo.gain.value = st.delay;
  const dl = ctx.createDelay(2); dl.delayTime.value = barSec * 3 / 8;
  const fb = ctx.createGain(); fb.gain.value = 0.35;
  const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2600;
  echo.connect(dl); dl.connect(dlp); dlp.connect(fb); fb.connect(dl); dlp.connect(master);
  const bus = { dry, verb, echo };
  const kit = Kit(ctx, bus);

  /* tonalité */
  const rootMidi = 45 + (seed % 12);        /* basse : 45..56 */
  const chordScale = SCALES[st.chordScale];
  const melScale = SCALES[st.melScale];
  const prog = st.prog[Math.floor(r() * st.prog.length)];

  /* structure */
  const sections = [];
  let left = totalBars;
  const intro = totalBars >= 12 ? 2 : 1;
  const outro = totalBars >= 12 ? 2 : 1;
  sections.push({ name: 'intro', bars: intro }); left -= intro;
  const outroBars = Math.min(outro, left);
  left -= outroBars;
  let kind = 'verse';
  while (left > 0) {
    const b = Math.min(left >= 8 && totalBars >= 40 ? 8 : 4, left);
    sections.push({ name: kind, bars: b });
    left -= b;
    kind = kind === 'verse' ? 'chorus' : 'verse';
  }
  sections.push({ name: 'outro', bars: outroBars });

  const motifV = buildMotif(r, 32), motifC = buildMotif(r, 32);
  const stepSec = barSec / 16;
  const swingAt = step => (step % 2 === 1 ? st.swing * stepSec * 2 : 0);

  if (st.noise) kit.vinyl(0, dur + tail);

  let bar = 0;
  for (const sec of sections) {
    const level = sec.name === 'intro' ? 0 : sec.name === 'outro' ? 0 : sec.name === 'verse' ? 1 : 2;
    for (let b = 0; b < sec.bars; b++, bar++) {
      const t0 = bar * barSec;
      const deg = prog[(bar) % prog.length];
      const chordDeg = [deg, deg + 2, deg + 4].concat(st.seventh ? [deg + 6] : []);
      const chordMidi = chordDeg.map(d => scaleNote(chordScale, d, rootMidi + 24));
      const bassMidi = scaleNote(chordScale, deg, rootMidi);
      const lastBar = (b === sec.bars - 1);

      /* accords */
      if (st.chordKind === 'pad' || st.chordKind === 'keys') {
        if (sec.name !== 'outro' || b === 0) kit.chord(st.chordKind, t0, barSec * 0.98, chordMidi, level === 0 ? 0.8 : 1);
      } else if (st.stab) {
        for (let s = 0; s < 16; s++) {
          if (st.stab[s] !== '.' && level >= 1) kit.chord('pluck', t0 + s * stepSec + swingAt(s), stepSec * 2, chordMidi, 0.9);
        }
        if (level === 0) kit.chord('pad', t0, barSec, chordMidi, 0.7);
      }
      if (st.chordKind === 'keys' && st.stab && level >= 1) {
        /* petite répétition d'accord pour le groove */
      }

      /* batterie */
      if (!st.noDrums && level >= 1) {
        for (let s = 0; s < 16; s++) {
          const t = t0 + s * stepSec + swingAt(s);
          const jitter = (r() - 0.5) * 0.004;
          if (st.kick[s] && st.kick[s] !== '.') kit.kick(t + jitter, st.kick[s] === 'x' ? 1 : 0.6);
          if (st.snare[s] && st.snare[s] !== '.') {
            if (styleName === 'afrobeat' || styleName === 'pop') kit.clap(t, st.snare[s] === 'x' ? 1 : 0.5);
            else kit.snare(t, st.snare[s] === 'x' ? 1 : 0.5);
          }
          if (st.hat[s] && st.hat[s] !== '.') {
            const v = st.hat[s] === 'x' ? 1 : 0.55;
            kit.hat(t, v * (0.8 + 0.2 * r()), styleName === 'electro' && s % 4 === 2);
          }
          if (level === 2 || styleName === 'afrobeat') {
            if (st.shaker && st.shaker[s] && st.shaker[s] !== '.') kit.shaker(t, st.shaker[s] === 'x' ? 1 : 0.5);
            if (st.perc && st.perc[s] && st.perc[s] !== '.') kit.conga(t, 0.9, s % 3 === 0);
          }
        }
        if (styleName === 'hiphop' && lastBar) {
          for (let k = 0; k < 4; k++) kit.hat(t0 + (12 + k) * stepSec, 0.9, false);
        }
      } else if (level === 0 && sec.name === 'intro' && !st.noDrums && bar > 0) {
        kit.hat(t0, 0.5, false);
      }
      if (lastBar && sec.name === 'verse' && !st.noDrums) {
        for (let k = 0; k < 4; k++) kit.snare(t0 + (12 + k) * stepSec, 0.35 + 0.15 * k);
      }

      /* basse */
      if (level >= 1 || st.noDrums) {
        for (let s = 0; s < 16; s++) {
          if (st.bass[s] && st.bass[s] !== '.') {
            const t = t0 + s * stepSec + swingAt(s);
            const nextHit = (() => { for (let k = s + 1; k < 16; k++) if (st.bass[k] !== '.') return k; return 16; })();
            const lenS = (nextHit - s) * stepSec * 0.92;
            const oct = (styleName === 'afrobeat' && s % 8 === 6) ? 12 : 0;
            kit.bass(st.bassKind, t, lenS, bassMidi + oct, 1);
          }
        }
      }

      /* mélodie */
      if (level >= 1 && !(sec.name === 'verse' && b >= sec.bars - 0 && false)) {
        const motif = level === 2 ? motifC : motifV;
        const half = bar % 2; /* chaque motif couvre 2 mesures */
        for (const n of motif) {
          const s0 = n.step - half * 16;
          if (s0 < 0 || s0 >= 16) continue;
          let d = n.deg + (level === 2 ? 2 : 0);
          if (lastBar && s0 > 8) d = Math.round(d * 0.5);
          const m = scaleNote(melScale, d, rootMidi + 24 + (level === 2 ? 12 : 0));
          kit.lead(st.leadKind, t0 + s0 * stepSec + swingAt(s0), n.len * stepSec, m, level === 2 ? 1 : 0.7);
        }
      } else if (sec.name === 'intro' && b === sec.bars - 1 && !st.noDrums) {
        kit.lead(st.leadKind, t0 + 8 * stepSec, stepSec * 6, scaleNote(melScale, 4, rootMidi + 24), 0.7);
      }
      if (sec.name === 'outro') {
        kit.lead(st.leadKind === 'bell' ? 'bell' : 'sine', t0, barSec, scaleNote(melScale, 0, rootMidi + 24), 0.6);
      }
    }
  }

  const buffer = await ctx.startRendering();
  /* normalisation : pas de saturation */
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
  }
  if (peak > 0) {
    const k = 0.89 / peak;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const d = buffer.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] *= k;
    }
  }
  /* fondu de fin */
  const fade = Math.floor(sr * 2.5);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    const end = Math.min(d.length, Math.floor((dur + 1) * sr));
    for (let i = 0; i < fade; i++) {
      const k = end - fade + i;
      if (k >= 0 && k < d.length) d[k] *= 1 - i / fade;
    }
    for (let i = end; i < d.length; i++) d[i] = 0;
  }
  return { buffer, info: { style: st.nom, styleKey: styleName, bpm, seconds: Math.round(dur) } };
}

function audioBufferToWav(buffer) {
  const ch = buffer.numberOfChannels, len = buffer.length, sr = buffer.sampleRate;
  const data = new DataView(new ArrayBuffer(44 + len * ch * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); data.setUint32(4, 36 + len * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, ch, true);
  data.setUint32(24, sr, true); data.setUint32(28, sr * ch * 2, true); data.setUint16(32, ch * 2, true);
  data.setUint16(34, 16, true); w(36, 'data'); data.setUint32(40, len * ch * 2, true);
  const chans = [];
  for (let c = 0; c < ch; c++) chans.push(buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < ch; c++) {
      const v = clamp(chans[c][i], -1, 1);
      data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7FFF, true);
      o += 2;
    }
  }
  return new Blob([data], { type: 'audio/wav' });
}
