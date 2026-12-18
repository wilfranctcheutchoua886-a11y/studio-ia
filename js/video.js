/*
 * Texte -> vidéo sur l'appareil.
 * Chaque ligne du texte devient une scène : décor généré (ou photo avec zoom lent),
 * texte animé mot par mot, fondus entre scènes, musique générée facultative.
 */
'use strict';

function easeOut(t) { return 1 - Math.pow(1 - clamp(t, 0, 1), 3); }

function decouperScenes(text) {
  let parts = String(text).split(/\n+/).map(s => s.trim()).filter(Boolean);
  if (parts.length < 2) {
    parts = String(text).split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
  }
  return parts.slice(0, 12);
}

/*
 * opts : { text, photos: Image[], w, h, secParScene, contact, musique: AudioBuffer|null, onProgress }
 * Retourne { blob, ext, duree }
 */
async function makeTextVideo(opts) {
  const scenes = decouperScenes(opts.text);
  if (!scenes.length) throw new Error('Écris au moins une phrase.');
  const per = opts.secParScene || 3.5;
  const fin = opts.contact ? 2.5 : 0;
  const duree = scenes.length * per + fin;
  const canvas = document.createElement('canvas');
  canvas.width = opts.w; canvas.height = opts.h;
  const ctx = canvas.getContext('2d');
  const w = opts.w, h = opts.h;
  const family = '"Segoe UI",Roboto,Helvetica,Arial,sans-serif';

  function draw(t) {
    const idx = Math.min(scenes.length, Math.floor(t / per));
    if (idx >= scenes.length) {
      /* carte finale */
      drawScene(ctx, w, h, opts.text, t);
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, w, h);
      const lt = t - scenes.length * per;
      const a = easeOut(lt / 0.6);
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      const fc = fitText(ctx, opts.contact, w * 0.84, 3, Math.round(w * 0.09), 24, '800', family);
      ctx.font = '800 ' + fc.size + 'px ' + family;
      ctx.fillStyle = '#fff';
      fc.lines.forEach((line, i) => ctx.fillText(line, w / 2, h / 2 + (i - (fc.lines.length - 1) / 2) * fc.size * 1.15));
      ctx.globalAlpha = 1;
      return;
    }
    const lt = t - idx * per;
    const photo = opts.photos && opts.photos.length ? opts.photos[idx % opts.photos.length] : null;
    if (photo) {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
      const k = lt / per;
      drawCover(ctx, photo, w, h, 1.02 + k * 0.1, (idx % 2 ? -1 : 1) * (k - 0.5) * 0.6, 0);
      const sh = ctx.createLinearGradient(0, h * 0.4, 0, h);
      sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.65)');
      ctx.fillStyle = sh; ctx.fillRect(0, 0, w, h);
    } else {
      drawScene(ctx, w, h, scenes[idx] + ' ' + (idx === 0 ? opts.text : ''), t, String(idx));
    }

    /* texte mot par mot */
    const words = scenes[idx].split(/\s+/);
    const ft = fitText(ctx, scenes[idx], w * 0.84, 6, Math.round(w * 0.1), Math.round(w * 0.04), '800', family);
    const lineH = ft.size * 1.15;
    ctx.font = '800 ' + ft.size + 'px ' + family;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    let shown = 0;
    const totalWords = words.length;
    const reveal = Math.min(per * 0.55, 0.18 * totalWords + 0.3);
    const y0 = h * 0.5 - (ft.lines.length - 1) * lineH / 2;
    let wi = 0;
    ft.lines.forEach((line, li) => {
      /* écrit la ligne mot par mot avec position centrée */
      const lw = line.split(/\s+/);
      const full = ctx.measureText(line).width;
      let x = w / 2 - full / 2;
      lw.forEach(word => {
        const start = (wi / totalWords) * reveal;
        const a = easeOut((lt - start) / 0.35);
        const ww = ctx.measureText(word + ' ').width;
        if (a > 0) {
          ctx.save();
          ctx.globalAlpha = a;
          ctx.textAlign = 'left';
          const yy = y0 + li * lineH + (1 - a) * ft.size * 0.4;
          ctx.lineWidth = ft.size * 0.13; ctx.strokeStyle = 'rgba(0,0,0,0.6)';
          ctx.strokeText(word, x, yy);
          ctx.fillStyle = '#fff'; ctx.fillText(word, x, yy);
          ctx.restore();
        }
        x += ww; wi++; shown++;
      });
    });

    /* fondu noir d'entrée et de sortie */
    let fade = 0;
    if (lt < 0.35) fade = 1 - lt / 0.35;
    if (lt > per - 0.35 && idx < scenes.length - 1) fade = (lt - (per - 0.35)) / 0.35;
    if (idx === scenes.length - 1 && !fin && lt > per - 0.5) fade = (lt - (per - 0.5)) / 0.5;
    if (idx === 0 && t < 0.35) fade = 1 - t / 0.35;
    if (fade > 0) { ctx.fillStyle = 'rgba(0,0,0,' + clamp(fade, 0, 1) + ')'; ctx.fillRect(0, 0, w, h); }

    /* barre de progression discrète */
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(0, h - 5, w * (t / duree), 5);
  }

  const res = await recordCanvas(canvas, {
    duration: duree,
    fps: 30,
    draw,
    onProgress: opts.onProgress,
    audio: opts.musique ? { buffer: opts.musique } : null
  });
  return { blob: res.blob, ext: res.ext, duree };
}
