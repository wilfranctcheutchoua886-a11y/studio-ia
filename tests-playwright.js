const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = '/home/claude/studio-ia', S = process.argv[2];
const srv = http.createServer((q, r) => {
  let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; }
    const t = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(p)] || 'application/octet-stream';
    r.writeHead(200, { 'Content-Type': t }); r.end(d); });
}).listen(0);
(async () => {
  const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const pg = await b.newPage({ viewport: { width: 400, height: 800 } });
  const errs = [];
  pg.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  pg.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await pg.goto(`http://localhost:${port}/index.html`);
  await pg.screenshot({ path: S + '/shots/accueil.png' });

  // MUSIQUE
  const mus = await pg.evaluate(async () => {
    const t0 = performance.now();
    const out = {};
    for (const st of Object.keys(STYLES)) {
      const { buffer, info } = await renderSong({ title: 'Soleil de Douala', text: 'test ' + st, style: st, seconds: 20 });
      const d = buffer.getChannelData(0);
      let s = 0, peak = 0, nan = 0;
      for (let i = 0; i < d.length; i++) { const v = d[i]; if (v !== v) nan++; s += v * v; peak = Math.max(peak, Math.abs(v)); }
      out[st] = { bpm: info.bpm, sec: info.seconds, rms: +Math.sqrt(s / d.length).toFixed(4), peak: +peak.toFixed(3), nan };
    }
    out.ms = Math.round(performance.now() - t0);
    return out;
  });
  console.log('MUSIQUE', JSON.stringify(mus));

  // AFFICHE
  await pg.evaluate(() => {
    const cv = document.createElement('canvas'); cv.width = 540; cv.height = 960; cv.id = 'tp'; document.body.appendChild(cv);
    drawPoster(cv.getContext('2d'), { w: 540, h: 960, titre: 'Soldes sur les sacs', sous: 'Nouvelle collection de chaussures', prix: '-30 %', contact: 'WhatsApp +237 600 00 00 00', theme: 'auto', decor: 'ville de nuit, luxe' }, 1);
  });
  await (await pg.$('#tp')).screenshot({ path: S + '/shots/affiche1.png' });
  await pg.evaluate(() => { const cv = $('#tp'); drawPoster(cv.getContext('2d'), { w: 540, h: 960, titre: 'Plage et soleil', sous: 'Vacances à Kribi', prix: '', contact: '', theme: 'auto', decor: 'mer soleil plage' }, 2); });
  await (await pg.$('#tp')).screenshot({ path: S + '/shots/affiche2.png' });

  // VIDEO texte
  const vid = await pg.evaluate(async () => {
    const r = await makeTextVideo({ text: 'Nouvelle collection\nChaussures et sacs', photos: [], w: 360, h: 640, secParScene: 1.5, contact: 'kevinshop', musique: null });
    return { size: r.blob.size, type: r.blob.type, duree: r.duree };
  });
  console.log('VIDEO', JSON.stringify(vid));

  // DANSE : personne synthétique
  const dn = await pg.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 360; c.height = 640; const x = c.getContext('2d');
    x.fillStyle = '#9ad'; x.fillRect(0, 0, 360, 640);
    x.fillStyle = '#7a7'; x.fillRect(0, 520, 360, 120);
    const J = defaultJoints(); const P = k => [J[k].x * 360, J[k].y * 640];
    x.lineCap = 'round'; x.strokeStyle = '#c33'; x.lineWidth = 34;
    const line = (a, b, w, col) => { x.lineWidth = w; x.strokeStyle = col; x.beginPath(); x.moveTo(...P(a)); x.lineTo(...P(b)); x.stroke(); };
    line('sA', 'hA', 36, '#c33'); line('sB', 'hB', 36, '#c33'); x.fillStyle = '#c33'; x.fillRect(150, 160, 60, 190);
    for (const S of ['A', 'B']) { line('s' + S, 'e' + S, 22, '#fc0'); line('e' + S, 'w' + S, 20, '#fc0'); line('h' + S, 'k' + S, 28, '#238'); line('k' + S, 'a' + S, 24, '#238'); }
    x.fillStyle = '#fc9'; x.beginPath(); x.arc(180, 85, 38, 0, 7); x.fill();
    x.fillStyle = '#000'; x.fillRect(165, 78, 8, 8); x.fillRect(190, 78, 8, 8);
    window.__photo = c;
    const out = {};
    const outCv = document.createElement('canvas'); outCv.id = 'dz'; document.body.appendChild(outCv);
    for (const k of Object.keys(PRESETS)) {
      const dz = createDancer(c, defaultJoints(), null, rig => presetMotion(k, 104, rig), outCv);
      const pts = []; let bad = 0;
      for (let i = 0; i < 40; i++) { const p = dz.draw(i / 10); for (const q in p) if (!isFinite(p[q].x) || !isFinite(p[q].y)) bad++; }
      out[k] = { bad };
    }
    return out;
  });
  console.log('DANSE calc', JSON.stringify(dn));
  const frames = [0, 0.29, 0.58, 0.87];
  for (const [i, t] of frames.entries()) {
    await pg.evaluate(t => {
      const dz = createDancer(window.__photo, defaultJoints(), null, rig => presetMotion('afro', 104, rig), $('#dz'));
      dz.draw(t);
    }, t);
    await (await pg.$('#dz')).screenshot({ path: S + `/shots/danse${i}.png` });
  }
  await pg.evaluate(() => { const dz = createDancer(window.__photo, defaultJoints(), null, rig => presetMotion('mains', 104, rig), $('#dz')); dz.draw(0.29 * 2); });
  await (await pg.$('#dz')).screenshot({ path: S + '/shots/danse_mains.png' });
  const rec = await pg.evaluate(async () => {
    const dz = createDancer(window.__photo, defaultJoints(), null, rig => presetMotion('afro', 104, rig), $('#dz'));
    const m = await renderSong({ title: 'x', text: 'danse', style: 'afrobeat', seconds: 15 });
    const r = await recordCanvas(dz.canvas, { duration: 2, draw: t => dz.draw(t), audio: { buffer: m.buffer } });
    return { size: r.blob.size, ext: r.ext };
  });
  console.log('DANSE enreg', JSON.stringify(rec));
  console.log('ERREURS', JSON.stringify(errs));
  await b.close(); srv.close();
})().catch(e => { console.error('ECHEC', e); process.exit(1); });
