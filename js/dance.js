/*
 * Photo dansante sur l'appareil.
 *  1. On repère 13 articulations sur la photo (détection automatique MediaPipe,
 *     ou placement à la main : aucune IA n'est obligatoire).
 *  2. Le mouvement vient soit d'une vidéo de référence (poses extraites image par
 *     image), soit d'une danse intégrée.
 *  3. La photo est déformée sur une grille (squelette 2D + skinning) et rendue en WebGL.
 * Résultat : la photo bouge comme une marionnette. Ce n'est pas une danse photoréaliste.
 */
'use strict';

const JN = ['nose', 'sA', 'sB', 'eA', 'eB', 'wA', 'wB', 'hA', 'hB', 'kA', 'kB', 'aA', 'aB'];
const LM_IDX = { nose: 0, sA: 11, sB: 12, eA: 13, eB: 14, wA: 15, wB: 16, hA: 23, hB: 24, kA: 25, kB: 26, aA: 27, aB: 28 };
const SWAPK = { nose: 'nose', sA: 'sB', sB: 'sA', eA: 'eB', eB: 'eA', wA: 'wB', wB: 'wA', hA: 'hB', hB: 'hA', kA: 'kB', kB: 'kA', aA: 'aB', aB: 'aA' };
const JOINT_LABEL = { nose: 'Tête', sA: 'Épaule', sB: 'Épaule', eA: 'Coude', eB: 'Coude', wA: 'Poignet', wB: 'Poignet', hA: 'Hanche', hB: 'Hanche', kA: 'Genou', kB: 'Genou', aA: 'Cheville', aB: 'Cheville' };
const LIMBS = [['sA', 'sB'], ['hA', 'hB'], ['sA', 'eA'], ['eA', 'wA'], ['sB', 'eB'], ['eB', 'wB'],
  ['sA', 'hA'], ['sB', 'hB'], ['hA', 'kA'], ['kA', 'aA'], ['hB', 'kB'], ['kB', 'aB']];

/* A = côté image-droite (personne de face), B = côté image-gauche. Coordonnées normalisées 0..1. */
function defaultJoints() {
  return {
    nose: { x: 0.5, y: 0.14 },
    sA: { x: 0.62, y: 0.27 }, sB: { x: 0.38, y: 0.27 },
    eA: { x: 0.67, y: 0.42 }, eB: { x: 0.33, y: 0.42 },
    wA: { x: 0.69, y: 0.56 }, wB: { x: 0.31, y: 0.56 },
    hA: { x: 0.56, y: 0.55 }, hB: { x: 0.44, y: 0.55 },
    kA: { x: 0.57, y: 0.75 }, kB: { x: 0.43, y: 0.75 },
    aA: { x: 0.57, y: 0.93 }, aB: { x: 0.43, y: 0.93 }
  };
}

/* ---------------- MediaPipe (détection de pose) ---------------- */
const MP = { lm: null, mode: null, loading: null };

async function loadMediaPipe() {
  if (MP.lm) return MP.lm;
  if (MP.loading) return MP.loading;
  const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task';
  const sources = [
    { bundle: 'vendor/mediapipe/vision_bundle.mjs', wasm: 'vendor/mediapipe/wasm', model: 'vendor/models/pose_landmarker_lite.task' },
    { bundle: CDN + '/vision_bundle.mjs', wasm: CDN + '/wasm', model: MODEL }
  ];
  MP.loading = (async () => {
    let lastErr = null;
    for (const s of sources) {
      try {
        const mod = await import(new URL(s.bundle, location.href).href);
        const fileset = await mod.FilesetResolver.forVisionTasks(new URL(s.wasm, location.href).href);
        const make = delegate => mod.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: new URL(s.model, location.href).href, delegate },
          runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true
        });
        const lm = await make('CPU');
        MP.lm = lm; MP.mode = 'IMAGE';
        return lm;
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('Détecteur de pose indisponible.');
  })();
  try { return await MP.loading; } finally { if (!MP.lm) MP.loading = null; }
}

async function setMpMode(mode) {
  if (MP.mode !== mode) { await MP.lm.setOptions({ runningMode: mode }); MP.mode = mode; }
}

/* Détecte la personne sur un canvas. Retourne { joints, mask, avertissement } */
async function detectPhotoPose(canvas) {
  const lm = await loadMediaPipe();
  await setMpMode('IMAGE');
  const res = lm.detect(canvas);
  if (!res || !res.landmarks || !res.landmarks.length) throw new Error('Aucune personne détectée.');
  const L = res.landmarks[0];
  const joints = {};
  let low = 0;
  for (const k of JN) {
    const p = L[LM_IDX[k]];
    joints[k] = { x: p.x, y: p.y };
    if ((p.visibility != null && p.visibility < 0.4) && k !== 'nose') low++;
  }
  let mask = null;
  try {
    if (res.segmentationMasks && res.segmentationMasks[0]) {
      const m = res.segmentationMasks[0];
      mask = { w: m.width, h: m.height, data: Float32Array.from(m.getAsFloat32Array()) };
      if (m.close) m.close();
    }
  } catch (e) { mask = null; }
  return {
    joints, mask,
    avertissement: low >= 4 ? "Certaines articulations sont hors de la photo ou peu visibles : replace-les à la main si besoin." : ''
  };
}

/* ---------------- mouvement : extraction depuis une vidéo ---------------- */
function waitEvent(el, ev, ms) {
  return new Promise((ok, ko) => {
    const to = setTimeout(() => { el.removeEventListener(ev, h); ko(new Error('Délai dépassé (' + ev + ')')); }, ms || 8000);
    function h() { clearTimeout(to); el.removeEventListener(ev, h); ok(); }
    el.addEventListener(ev, h);
  });
}

async function seekTo(video, t) {
  if (Math.abs(video.currentTime - t) < 0.001) return;
  const p = waitEvent(video, 'seeked', 6000);
  video.currentTime = t;
  await p;
}

const angOf = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const distOf = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const midOf = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}

const BONE_ENDS = {
  torso: ['hM', 'sM'], head: ['sM', 'nose'],
  uaA: ['sA', 'eA'], faA: ['eA', 'wA'], uaB: ['sB', 'eB'], faB: ['eB', 'wB'],
  thA: ['hA', 'kA'], shA: ['kA', 'aA'], thB: ['hB', 'kB'], shB: ['kB', 'aB']
};
const BONE_NAMES = Object.keys(BONE_ENDS);

function median(arr) {
  const a = arr.filter(v => isFinite(v)).sort((x, y) => x - y);
  return a.length ? a[Math.floor(a.length / 2)] : 0;
}

async function extractMotion(file, opts) {
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto';
  const url = URL.createObjectURL(file);
  video.src = url;
  await waitEvent(video, 'loadeddata', 15000);
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) throw new Error('Vidéo illisible.');
  if (opts.onStage) opts.onStage('Chargement du détecteur de pose (la première fois, cela peut prendre une minute)…');
  const lm = await Promise.race([
    loadMediaPipe(),
    new Promise((_, ko) => setTimeout(() => ko(new Error("Le détecteur de pose ne se charge pas. Vérifie ta connexion Internet, ou utilise l'APK où il est déjà inclus.")), 90000))
  ]);
  await setMpMode('VIDEO');
  const fps = opts.fps || 10;
  const dur = Math.min(video.duration || 10, opts.maxSeconds || 8);
  const n = Math.max(2, Math.floor(dur * fps));
  const toPts = L => {
    const pts = {};
    for (const k of JN) {
      const p = L[LM_IDX[k]];
      const kk = opts.mirror ? SWAPK[k] : k;
      pts[kk] = { x: (opts.mirror ? 1 - p.x : p.x) * vw, y: p.y * vh, v: p.visibility == null ? 1 : p.visibility };
    }
    return pts;
  };
  const detect = (t, ts) => {
    try {
      const res = lm.detectForVideo(video, ts);
      if (res && res.landmarks && res.landmarks.length) return toPts(res.landmarks[0]);
    } catch (e) { /* image ignorée */ }
    return null;
  };
  const samples = [];          /* { t, pts } relevés */
  const countOk = () => samples.filter(x => x.pts).length;
  video.style.cssText = 'position:fixed;left:-9999px;top:0;width:4px;height:4px;opacity:0.01;pointer-events:none';
  document.body.appendChild(video);
  let lastTs = 0;
  const stage = (t, k) => { if (opts.onStage) opts.onStage('Analyse des mouvements… ' + Math.round(Math.min(1, t / dur) * 100) + ' % (' + k + ' images)'); if (opts.onProgress) opts.onProgress(Math.min(1, t / dur)); };

  async function passeLecture() {
    await new Promise((resolve) => {
      let next = 0, done = false, lastBeat = performance.now();
      const finish = () => { if (!done) { done = true; clearInterval(watch); try { video.pause(); } catch (e) { /* ok */ } resolve(); } };
      const watch = setInterval(() => { if (performance.now() - lastBeat > 7000) finish(); }, 1000);
      video.onended = finish;
      video.onerror = finish;
      const cb = (now, meta) => {
        if (done) return;
        lastBeat = performance.now();
        const t = meta.mediaTime;
        if (t >= dur) { finish(); return; }
        if (t >= next) {
          lastTs = Math.max(lastTs + 1, Math.round(t * 1000) + 1);
          samples.push({ t, pts: detect(t, lastTs) });
          next = t + 1 / fps;
          stage(t, samples.length);
        }
        video.requestVideoFrameCallback(cb);
      };
      video.requestVideoFrameCallback(cb);
      video.currentTime = 0;
      const pr = video.play();
      if (pr && pr.catch) pr.catch(() => finish());
    });
  }

  async function passeSauts() {
    samples.length = 0;
    for (let i = 0; i < n; i++) {
      const t = i / fps;
      try { await seekTo(video, t); } catch (e) { continue; }
      lastTs = Math.max(lastTs + 1, Math.round(t * 1000) + 1);
      samples.push({ t, pts: detect(t, lastTs) });
      stage(t, samples.length);
    }
  }

  if (opts.onStage) opts.onStage('Analyse des mouvements…');
  if (video.requestVideoFrameCallback) await passeLecture();
  if (countOk() < Math.max(3, n * 0.2)) {
    if (opts.onStage) opts.onStage('Lecture bloquée : autre méthode d\'analyse…');
    await passeSauts();
  }
  video.remove();
  URL.revokeObjectURL(url);
  /* remise sur une grille régulière : image la plus proche dans le temps */
  const raw = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = i / fps;
    while (j + 1 < samples.length && Math.abs(samples[j + 1].t - t) <= Math.abs(samples[j].t - t)) j++;
    raw.push(samples.length ? samples[j].pts : null);
  }
  const good = raw.filter(Boolean);
  if (good.length < Math.max(3, n * 0.2)) throw new Error('La personne est trop peu visible dans la vidéo de référence.');
  return motionFromPoints(raw, fps);
}

function motionFromPoints(raw, fps) {
  const info = raw.map(p => {
    if (!p) return null;
    const sM = midOf(p.sA, p.sB), hM = midOf(p.hA, p.hB);
    return { p, sM, hM, torso: distOf(hM, sM), sw: distOf(p.sA, p.sB) };
  });
  const refTorso = median(info.filter(Boolean).map(i => i.torso)) || 1;
  const refSw = median(info.filter(Boolean).map(i => i.sw)) || 1;
  const first = info.find(Boolean);
  const baseHm = { x: median(info.slice(0, 6).filter(Boolean).map(i => i.hM.x)) || first.hM.x, y: median(info.slice(0, 6).filter(Boolean).map(i => i.hM.y)) || first.hM.y };

  const frames = [];
  let prev = null;
  for (const inf of info) {
    if (!inf) { frames.push(prev ? JSON.parse(JSON.stringify(prev)) : null); continue; }
    const p = inf.p;
    const th = {};
    for (const b of BONE_NAMES) {
      const [a, e] = BONE_ENDS[b];
      const pa = a === 'hM' ? { ...inf.hM, v: Math.min(p.hA.v, p.hB.v) } : a === 'sM' ? { ...inf.sM, v: Math.min(p.sA.v, p.sB.v) } : p[a];
      const pe = e === 'sM' ? { ...inf.sM, v: Math.min(p.sA.v, p.sB.v) } : p[e];
      const ok = pa.v > 0.35 && pe.v > 0.35;
      th[b] = ok ? angOf(pa, pe) : (prev ? prev.th[b] : angOf(pa, pe));
    }
    const hipsOk = Math.min(p.hA.v, p.hB.v) > 0.35;
    const f = {
      rx: hipsOk ? (inf.hM.x - baseHm.x) / refTorso : (prev ? prev.rx : 0),
      ry: hipsOk ? (inf.hM.y - baseHm.y) / refTorso : (prev ? prev.ry : 0),
      ws: clamp(inf.sw / refSw, 0.55, 1.25),
      th
    };
    /* lissage */
    if (prev) {
      const a = 0.6;
      f.rx = lerp(prev.rx, f.rx, a); f.ry = lerp(prev.ry, f.ry, a); f.ws = lerp(prev.ws, f.ws, a);
      for (const b of BONE_NAMES) f.th[b] = lerpAngle(prev.th[b], f.th[b], a);
    }
    f.rx = clamp(f.rx, -1.6, 1.6); f.ry = clamp(f.ry, -1.2, 1.2);
    frames.push(f);
    prev = f;
  }
  /* trous au début */
  const firstOk = frames.find(Boolean);
  for (let i = 0; i < frames.length; i++) if (!frames[i]) frames[i] = JSON.parse(JSON.stringify(firstOk));
  return {
    fps, duration: frames.length / fps,
    at(t) {
      const x = clamp(t * fps, 0, frames.length - 1);
      const i0 = Math.floor(x), i1 = Math.min(frames.length - 1, i0 + 1), f = x - i0;
      const A = frames[i0], B = frames[i1];
      const th = {};
      for (const b of BONE_NAMES) th[b] = lerpAngle(A.th[b], B.th[b], f);
      return { rx: lerp(A.rx, B.rx, f), ry: lerp(A.ry, B.ry, f), ws: lerp(A.ws, B.ws, f), th };
    }
  };
}

/* ---------------- danses intégrées ---------------- */
const PRESETS = {
  rebond: { nom: 'Rebond joyeux', fn(ph, rig, f) {
    const sg = rig.sg;
    f.ry = -0.06 * Math.abs(Math.sin(ph / 2));
    const amt = 0.5 + 0.35 * Math.sin(ph);
    ['A', 'B'].forEach(S => {
      f.th['ua' + S] = rig.rest['ua' + S] - sg(S) * amt;
      f.th['fa' + S] = rig.rest['fa' + S] - sg(S) * (amt * 0.9 + 0.7 + 0.5 * Math.sin(ph + 1));
      f.th['th' + S] = rig.rest['th' + S] - sg(S) * (0.05 + 0.05 * Math.sin(ph));
    });
    f.th.head = rig.rest.head + 0.09 * Math.sin(ph);
  } },
  afro: { nom: 'Afro (hanches et bras)', fn(ph, rig, f) {
    const sg = rig.sg, s = Math.sin(ph / 2), c = Math.cos(ph / 2);
    f.rx = 0.07 * s; f.ry = -0.035 * Math.abs(Math.sin(ph / 2 + 0.4));
    f.th.torso = rig.rest.torso + 0.1 * s;
    f.th.head = rig.rest.head - 0.13 * s;
    f.th.uaA = rig.rest.uaA - sg('A') * (0.9 + 0.7 * Math.max(0, s));
    f.th.faA = rig.rest.faA - sg('A') * (1.7 + 0.5 * c);
    f.th.uaB = rig.rest.uaB - sg('B') * (0.9 + 0.7 * Math.max(0, -s));
    f.th.faB = rig.rest.faB - sg('B') * (1.7 - 0.5 * c);
    f.th.thA = rig.rest.thA - sg('A') * (0.12 + 0.12 * s);
    f.th.thB = rig.rest.thB - sg('B') * (0.12 - 0.12 * s);
    f.th.shA = rig.rest.shA - sg('A') * (0.1 + 0.2 * Math.max(0, s));
    f.th.shB = rig.rest.shB - sg('B') * (0.1 + 0.2 * Math.max(0, -s));
  } },
  mains: { nom: 'Mains en l\'air (fête)', fn(ph, rig, f) {
    const sg = rig.sg;
    const k = 0.5 + 0.5 * Math.sin(ph / 2);
    f.ry = -0.05 * Math.abs(Math.sin(ph / 2));
    ['A', 'B'].forEach((S, i) => {
      const amt = 0.5 + 2.1 * k;
      f.th['ua' + S] = rig.rest['ua' + S] - sg(S) * amt;
      f.th['fa' + S] = rig.rest['fa' + S] - sg(S) * (amt + 0.25 * Math.sin(ph * 2 + i * 1.5));
      f.th['th' + S] = rig.rest['th' + S] - sg(S) * 0.07 * (1 + Math.sin(ph + i * Math.PI));
    });
    f.th.head = rig.rest.head + 0.08 * Math.sin(ph / 2);
  } },
  pas: { nom: 'Pas chassé (côté à côté)', fn(ph, rig, f) {
    const sg = rig.sg, s = Math.sin(ph / 2);
    f.rx = 0.4 * s;
    f.ry = -0.04 * Math.abs(Math.sin(ph));
    const lead = s > 0 ? 'A' : 'B';
    const other = lead === 'A' ? 'B' : 'A';
    const lift = Math.abs(Math.cos(ph / 2));
    f.th['th' + lead] = rig.rest['th' + lead] - sg(lead) * (0.1 + 0.3 * lift);
    f.th['sh' + lead] = rig.rest['sh' + lead] - sg(lead) * (0.1 + 0.2 * lift);
    f.th['th' + other] = rig.rest['th' + other] + sg(other) * 0.04;
    ['A', 'B'].forEach(S => {
      f.th['ua' + S] = rig.rest['ua' + S] - sg(S) * (0.35 + 0.25 * Math.sin(ph + (S === 'A' ? 0 : Math.PI)));
      f.th['fa' + S] = rig.rest['fa' + S] - sg(S) * (0.8 + 0.4 * Math.sin(ph + (S === 'A' ? 0 : Math.PI)));
    });
    f.th.torso = rig.rest.torso + 0.06 * s;
  } },
  robot: { nom: 'Robot', fn(ph, rig, f) {
    const sg = rig.sg;
    const poses = [[0.1, 0.1, 0, 0], [1.57, 0.2, 1.57, 0], [1.57, 1.57, 0, 0], [0.2, 1.57, 0, 1.57]];
    const q = poses[Math.floor(ph / (Math.PI / 2)) % 4];
    f.th.uaA = rig.rest.uaA - sg('A') * q[0];
    f.th.faA = rig.rest.faA - sg('A') * (q[0] + q[2]);
    f.th.uaB = rig.rest.uaB - sg('B') * q[1];
    f.th.faB = rig.rest.faB - sg('B') * (q[1] + q[3]);
    f.th.head = rig.rest.head + (Math.floor(ph / Math.PI) % 2 ? 0.15 : -0.15);
    f.rx = (Math.floor(ph / Math.PI) % 2 ? 0.04 : -0.04);
  } }
};

function presetMotion(key, bpm, rig) {
  const P = PRESETS[key] || PRESETS.rebond;
  return {
    duration: Infinity,
    at(t) {
      const f = { rx: 0, ry: 0, ws: 1, th: Object.assign({}, rig.rest) };
      P.fn(2 * Math.PI * t * bpm / 60, rig, f);
      return f;
    }
  };
}

/* ---------------- squelette, skinning, rendu ---------------- */
function buildRig(Jn, W, H) {
  const J = {};
  for (const k of JN) J[k] = { x: Jn[k].x * W, y: Jn[k].y * H };
  const sM = midOf(J.sA, J.sB), hM = midOf(J.hA, J.hB);
  const rig = { J, sM, hM, W, H };
  rig.torsoLen = Math.max(12, distOf(hM, sM));
  rig.sideSign = (J.sA.x - sM.x) >= 0 ? 1 : -1;
  rig.sg = S => (S === 'A' ? rig.sideSign : -rig.sideSign);
  const pt = k => (k === 'hM' ? hM : k === 'sM' ? sM : J[k]);
  rig.rest = {}; rig.len = {};
  rig.bones = BONE_NAMES.map(name => {
    const [a, e] = BONE_ENDS[name];
    const A = pt(a), E = pt(e);
    rig.rest[name] = angOf(A, E);
    rig.len[name] = Math.max(6, distOf(A, E));
    const ext = name === 'head' ? 0.4 : (name.startsWith('fa') ? 0.18 : (name.startsWith('sh') ? 0.2 : 0));
    return { name, a: { x: A.x, y: A.y }, b: { x: E.x + (E.x - A.x) * ext, y: E.y + (E.y - A.y) * ext } };
  });
  const ys = JN.map(k => J[k].y);
  rig.bodyH = Math.max(40, Math.max.apply(null, ys) - Math.min.apply(null, ys));
  /* épaisseur (r) et priorité (pri) de chaque os : le buste l'emporte sur les bras */
  const bw = Math.max(distOf(J.sA, J.sB), distOf(J.hA, J.hB)) * 0.52;
  rig.bones.forEach(b => {
    if (b.name === 'torso') { b.r = bw; b.pri = 4; }
    else if (b.name === 'head') { b.r = rig.len.head * 0.55; b.pri = 2.5; }
    else if (b.name.startsWith('ua') || b.name.startsWith('fa')) { b.r = rig.bodyH * 0.03; b.pri = 1; }
    else if (b.name.startsWith('th')) { b.r = rig.bodyH * 0.048; b.pri = 1.5; }
    else { b.r = rig.bodyH * 0.036; b.pri = 1.5; }
  });
  return rig;
}

function segDist(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - a.x) * dx + (py - a.y) * dy) / l2, 0, 1);
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

function sampleMask(mask, nx, ny) {
  const x = clamp(Math.round(nx * (mask.w - 1)), 0, mask.w - 1);
  const y = clamp(Math.round(ny * (mask.h - 1)), 0, mask.h - 1);
  return mask.data[y * mask.w + x];
}

function buildSkin(rig, mask) {
  const W = rig.W, H = rig.H;
  const nx = 64;
  const ny = clamp(Math.round(nx * H / W), 24, 140);
  const nv = (nx + 1) * (ny + 1);
  const nb = rig.bones.length;
  const rest = new Float32Array(nv * 2), uv = new Float32Array(nv * 2);
  const weights = new Float32Array(nv * (nb + 1));
  const rad = Math.max(W, H) * 0.02;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const v = j * (nx + 1) + i;
      const x = i / nx * W, y = j / ny * H;
      rest[v * 2] = x; rest[v * 2 + 1] = y;
      uv[v * 2] = i / nx; uv[v * 2 + 1] = j / ny;
      let dBg = rig.bodyH * 0.05;
      if (mask) {
        let inside = 0;
        for (let k = 0; k < 9; k++) {
          const dx = k === 0 ? 0 : Math.cos(k * Math.PI / 4) * rad;
          const dy = k === 0 ? 0 : Math.sin(k * Math.PI / 4) * rad;
          inside = Math.max(inside, sampleMask(mask, clamp((x + dx) / W, 0, 1), clamp((y + dy) / H, 0, 1)));
        }
        const s = clamp((inside - 0.2) / 0.4, 0, 1);
        dBg = lerp(rig.bodyH * 0.01, rig.bodyH * 0.5, s);
      }
      const eps = Math.pow(rig.bodyH * 0.012, 2);
      let sum = 0;
      const base = v * (nb + 1);
      const border = (i === 0 || j === 0 || i === nx || j === ny);
      for (let b = 0; b < nb; b++) {
        const bo = rig.bones[b];
        const d = Math.max(0, segDist(x, y, bo.a, bo.b) - bo.r);
        const w = border ? 0 : bo.pri / Math.pow(d * d + eps, 1.5);
        weights[base + b] = w; sum += w;
      }
      const wb = border ? 1 : 1 / Math.pow(dBg * dBg + eps, 1.5);
      weights[base + nb] = wb; sum += wb;
      for (let b = 0; b <= nb; b++) weights[base + b] /= sum;
    }
  }
  const idx = new Uint16Array(nx * ny * 6);
  let o = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      idx[o++] = a; idx[o++] = b; idx[o++] = c; idx[o++] = b; idx[o++] = d; idx[o++] = c;
    }
  }
  return { nx, ny, nv, nb, rest, uv, weights, idx, out: new Float32Array(nv * 2) };
}

/* Calcule les positions courantes des articulations et les transformations des os */
function poseMesh(rig, skin, f) {
  const T = rig.torsoLen, J = rig.J;
  const P = {};
  P.hM = { x: rig.hM.x + f.rx * T, y: rig.hM.y + f.ry * T };
  const ta = f.th.torso, dT = ta - rig.rest.torso;
  const cT = Math.cos(dT), sT = Math.sin(dT);
  const rot = (v, k) => ({ x: (v.x * cT - v.y * sT) * k, y: (v.x * sT + v.y * cT) * k });
  P.sM = { x: P.hM.x + Math.cos(ta) * T, y: P.hM.y + Math.sin(ta) * T };
  const place = (base, k, ref, baseRest, kx) => {
    const o = rot({ x: J[k].x - baseRest.x, y: J[k].y - baseRest.y }, kx);
    return { x: base.x + o.x, y: base.y + o.y };
  };
  P.sA = place(P.sM, 'sA', 0, rig.sM, f.ws); P.sB = place(P.sM, 'sB', 0, rig.sM, f.ws);
  P.hA = place(P.hM, 'hA', 0, rig.hM, 1); P.hB = place(P.hM, 'hB', 0, rig.hM, 1);
  const step = (from, name) => ({ x: from.x + Math.cos(f.th[name]) * rig.len[name], y: from.y + Math.sin(f.th[name]) * rig.len[name] });
  P.nose = step(P.sM, 'head');
  ['A', 'B'].forEach(S => {
    P['e' + S] = step(P['s' + S], 'ua' + S);
    P['w' + S] = step(P['e' + S], 'fa' + S);
    P['k' + S] = step(P['h' + S], 'th' + S);
    P['a' + S] = step(P['k' + S], 'sh' + S);
  });
  const startOf = { torso: 'hM', head: 'sM', uaA: 'sA', faA: 'eA', uaB: 'sB', faB: 'eB', thA: 'hA', shA: 'kA', thB: 'hB', shB: 'kB' };
  const nb = skin.nb;
  const M = new Float32Array(nb * 6);
  rig.bones.forEach((b, i) => {
    const d = f.th[b.name] - rig.rest[b.name];
    const cur = P[startOf[b.name]];
    M[i * 6] = Math.cos(d); M[i * 6 + 1] = Math.sin(d);
    M[i * 6 + 2] = b.a.x; M[i * 6 + 3] = b.a.y; M[i * 6 + 4] = cur.x; M[i * 6 + 5] = cur.y;
  });
  const rest = skin.rest, W = skin.weights, out = skin.out;
  for (let v = 0; v < skin.nv; v++) {
    const x = rest[v * 2], y = rest[v * 2 + 1];
    const base = v * (nb + 1);
    let ox = x * W[base + nb], oy = y * W[base + nb];
    for (let b = 0; b < nb; b++) {
      const w = W[base + b];
      if (w < 1e-4) { ox += w * x; oy += w * y; continue; }
      const c = M[b * 6], s = M[b * 6 + 1];
      const dx = x - M[b * 6 + 2], dy = y - M[b * 6 + 3];
      ox += w * (M[b * 6 + 4] + c * dx - s * dy);
      oy += w * (M[b * 6 + 5] + s * dx + c * dy);
    }
    out[v * 2] = ox; out[v * 2 + 1] = oy;
  }
  return { pts: P, positions: out };
}

class WarpRenderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, alpha: false, antialias: false });
    if (!gl) throw new Error("WebGL indisponible sur cet appareil.");
    this.gl = gl; this.canvas = canvas;
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;attribute vec2 uv;uniform vec2 res;varying vec2 v;void main(){vec2 c=p/res*2.0-1.0;gl_Position=vec4(c.x,-c.y,0.0,1.0);v=uv;}'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec2 v;uniform sampler2D tex;void main(){gl_FragColor=texture2D(tex,v);}'));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    this.pr = pr;
    this.locP = gl.getAttribLocation(pr, 'p');
    this.locUV = gl.getAttribLocation(pr, 'uv');
    gl.uniform2f(gl.getUniformLocation(pr, 'res'), canvas.width, canvas.height);
    this.bufP = gl.createBuffer(); this.bufUV = gl.createBuffer(); this.bufI = gl.createBuffer();
    this.tex = gl.createTexture();
  }
  setImage(source) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
  setMesh(skin) {
    const gl = this.gl;
    this.count = skin.idx.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufUV); gl.bufferData(gl.ARRAY_BUFFER, skin.uv, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufP); gl.bufferData(gl.ARRAY_BUFFER, skin.out.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufI); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, skin.idx, gl.STATIC_DRAW);
  }
  draw(positions) {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufP); gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
    gl.enableVertexAttribArray(this.locP); gl.vertexAttribPointer(this.locP, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufUV);
    gl.enableVertexAttribArray(this.locUV); gl.vertexAttribPointer(this.locUV, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufI);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
  }
}

/* Prépare tout pour une danse : retourne { canvas, draw(t) } */
function createDancer(photoCanvas, joints, mask, motionFactory, outCanvas) {
  const W = photoCanvas.width, H = photoCanvas.height;
  const canvas = outCanvas || document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const rig = buildRig(joints, W, H);
  const skin = buildSkin(rig, mask);
  const renderer = new WarpRenderer(canvas);
  renderer.setImage(photoCanvas);
  renderer.setMesh(skin);
  const motion = motionFactory(rig);
  return {
    canvas, rig, motion,
    draw(t) {
      const f = motion.at(t);
      const r = poseMesh(rig, skin, f);
      renderer.draw(r.positions);
      return r.pts;
    }
  };
}

/* ---------------- éditeur d'articulations ---------------- */
class JointEditor {
  constructor(canvas, onChange) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.joints = defaultJoints(); this.photo = null; this.drag = null; this.onChange = onChange;
    canvas.style.touchAction = 'none';
    const pos = e => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    };
    canvas.addEventListener('pointerdown', e => {
      if (!this.photo) return;
      const p = pos(e);
      let best = null, bd = 0.07;
      for (const k of JN) {
        const d = Math.hypot((this.joints[k].x - p.x) * canvas.width, (this.joints[k].y - p.y) * canvas.height) / canvas.width;
        if (d < bd) { bd = d; best = k; }
      }
      if (best) { this.drag = best; canvas.setPointerCapture(e.pointerId); e.preventDefault(); }
    });
    canvas.addEventListener('pointermove', e => {
      if (!this.drag) return;
      const p = pos(e);
      this.joints[this.drag] = { x: clamp(p.x, -0.1, 1.1), y: clamp(p.y, -0.1, 1.1) };
      this.redraw();
      e.preventDefault();
    });
    const end = () => { if (this.drag) { this.drag = null; if (this.onChange) this.onChange(); } };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }
  setPhoto(photoCanvas, joints) {
    this.photo = photoCanvas;
    this.cv.width = photoCanvas.width; this.cv.height = photoCanvas.height;
    if (joints) this.joints = joints; else this.joints = defaultJoints();
    this.redraw();
  }
  redraw() {
    const c = this.ctx, w = this.cv.width, h = this.cv.height;
    c.drawImage(this.photo, 0, 0, w, h);
    const J = this.joints;
    c.lineWidth = Math.max(3, w / 160);
    c.strokeStyle = 'rgba(0,255,170,0.9)';
    LIMBS.forEach(([a, b]) => { c.beginPath(); c.moveTo(J[a].x * w, J[a].y * h); c.lineTo(J[b].x * w, J[b].y * h); c.stroke(); });
    const r = Math.max(8, w / 45);
    JN.forEach(k => {
      c.fillStyle = k === 'nose' ? '#ffd23f' : (k.endsWith('A') ? '#ff4d6d' : '#4dabf7');
      c.beginPath(); c.arc(J[k].x * w, J[k].y * h, r, 0, 7); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
    });
  }
}

/* Redimensionne la photo dans un canvas de travail (dimensions paires) */
function workCanvas(img, maxW, maxH) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const s = Math.min(maxW / iw, maxH / ih, 1.5);
  const w = Math.max(64, Math.round(iw * s / 2) * 2), h = Math.max(64, Math.round(ih * s / 2) * 2);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, 0, 0, w, h);
  return c;
}
