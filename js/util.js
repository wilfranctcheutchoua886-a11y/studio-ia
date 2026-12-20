/* Outils communs : sélecteurs, hasard, sauvegarde, enregistrement canvas */
'use strict';

const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const pause = ms => new Promise(r => setTimeout(r, ms));

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function hash(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function toast(msg, ms) {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('on'), ms || 3500);
}

function status(panel, msg, bar) {
  const el = $('.etat', panel);
  if (el) el.textContent = msg || '';
  const b = $('.barre i', panel);
  if (b) b.style.width = bar == null ? '0%' : Math.round(clamp(bar, 0, 1) * 100) + '%';
}

/* Sauvegarde d'un fichier : passerelle Android si présente, sinon lien de téléchargement */
function saveBlob(blob, name) {
  if (window.AndroidSave) {
    const r = new FileReader();
    r.onload = () => {
      const b64 = String(r.result).split(',')[1] || '';
      try {
        const ok = window.AndroidSave.save(b64, name, blob.type || 'application/octet-stream');
        toast(ok ? 'Enregistré dans Téléchargements : ' + name : 'Enregistrement impossible');
      } catch (e) {
        toast('Enregistrement impossible : ' + e.message);
      }
    };
    r.readAsDataURL(blob);
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

function showResult(panel, kind, blob, filename) {
  const box = $('.res', panel);
  box.replaceChildren();
  const url = URL.createObjectURL(blob);
  const el = document.createElement(kind);
  el.src = url;
  if (kind !== 'img') {
    el.controls = true;
    el.playsInline = true;
  }
  box.appendChild(el);
  const btn = document.createElement('button');
  btn.className = 'go sec';
  btn.textContent = 'Enregistrer ' + filename;
  btn.onclick = () => saveBlob(blob, filename);
  box.appendChild(btn);
}

function loadImage(file) {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ko(new Error("Image illisible."));
    img.src = url;
  });
}

function pickMime() {
  const list = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
  ];
  if (!window.MediaRecorder) return null;
  for (const m of list) {
    try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) { /* suivant */ }
  }
  return '';
}

/*
 * Enregistre un canvas en temps réel.
 * opts : duration (s), fps, draw(t), onProgress(0..1),
 *        audio : { buffer: AudioBuffer } ou { element: HTMLMediaElement } ou null
 * Retourne { blob, ext }.
 */
async function recordCanvas(canvas, opts) {
  const mime = pickMime();
  if (mime === null) throw new Error("Ce navigateur ne sait pas enregistrer de vidéo.");
  const fps = opts.fps || 30;
  const stream = canvas.captureStream(fps);
  let actx = null;
  let started = [];
  if (opts.audio) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') await actx.resume();
    const dest = actx.createMediaStreamDestination();
    if (opts.audio.buffer) {
      const src = actx.createBufferSource();
      src.buffer = opts.audio.buffer;
      src.connect(dest);
      started.push(() => src.start());
    } else if (opts.audio.element) {
      const src = actx.createMediaElementSource(opts.audio.element);
      src.connect(dest);
      started.push(() => { opts.audio.element.currentTime = 0; return opts.audio.element.play(); });
    }
    dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
  }
  const options = { videoBitsPerSecond: opts.bitrate || 6000000 };
  if (mime) options.mimeType = mime;
  const rec = new MediaRecorder(stream, options);
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const done = new Promise(res => { rec.onstop = res; });

  opts.draw(0);
  rec.start(500);
  const t0 = performance.now();
  for (const s of started) { try { await s(); } catch (e) { /* son ignoré */ } }
  let annule = false;
  await new Promise(resolve => {
    function frame() {
      const t = (performance.now() - t0) / 1000;
      if (window.__annule) { annule = true; resolve(); return; }
      if (t >= opts.duration) { resolve(); return; }
      opts.draw(t);
      if (opts.onProgress) opts.onProgress(t / opts.duration);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  if (!annule) opts.draw(opts.duration);
  await pause(annule ? 0 : 250);
  if (rec.state !== 'inactive') rec.stop();
  await done;
  if (opts.audio && opts.audio.element) opts.audio.element.pause();
  stream.getTracks().forEach(t => t.stop());
  if (actx) actx.close();
  if (annule) throw new Error('Annulé.');
  const type = rec.mimeType || mime || 'video/webm';
  return { blob: new Blob(chunks, { type }), ext: type.indexOf('mp4') >= 0 ? 'mp4' : 'webm' };
}

/* Texte réparti en lignes, taille ajustée pour tenir dans la boîte */
function fitText(ctx, text, maxW, maxLines, maxSize, minSize, weight, family) {
  const words = String(text).split(/\s+/).filter(Boolean);
  for (let size = maxSize; size >= minSize; size -= 2) {
    ctx.font = weight + ' ' + size + 'px ' + family;
    const lines = [];
    let cur = '';
    let ok = true;
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (ctx.measureText(test).width <= maxW) {
        cur = test;
      } else {
        if (!cur) { ok = false; break; }
        lines.push(cur);
        cur = w;
        if (ctx.measureText(w).width > maxW) { ok = false; break; }
      }
    }
    if (!ok) continue;
    if (cur) lines.push(cur);
    if (lines.length <= maxLines) return { lines, size };
  }
  const size = minSize;
  ctx.font = weight + ' ' + size + 'px ' + family;
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width <= maxW || !cur) cur = test; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return { lines: lines.slice(0, maxLines), size };
}

function canvasToBlob(canvas, type, q) {
  return new Promise(res => canvas.toBlob(res, type || 'image/png', q));
}
