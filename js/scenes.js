/*
 * Texte -> image sur l'appareil.
 * Les mots du texte choisissent les éléments d'un décor dessiné en code
 * (ciel, soleil, mer, montagnes, ville, forêt...). Ce n'est pas une image
 * réaliste d'IA : ce sont des illustrations générées à partir des mots.
 */
'use strict';

const MOTS = {
  nuit: /nuit|lune|etoile|night|moon|star|minuit|dark|sombre/,
  coucher: /coucher|crepuscule|aube|sunset|sunrise|soiree|orange/,
  soleil: /soleil|ete|jour|sun|plage|chaud|vacance|summer|beach/,
  mer: /mer\b|ocean|plage|vague|sea|beach|bateau|ile\b|island|port/,
  montagne: /montagne|mountain|colline|sommet|volcan|alpes|hill/,
  foret: /foret|arbre|nature|forest|tree|jungle|vert|bois|campagne/,
  ville: /ville|urbain|city|immeuble|rue|street|building|downtown|boutique|magasin|shop/,
  desert: /desert|sable|dune|sahara|chameau|desert/,
  neige: /neige|hiver|snow|noel|glace|winter|froid/,
  pluie: /pluie|orage|rain|storm|nuage|mouille/,
  fleur: /fleur|jardin|printemps|rose|flower|garden|spring|amour|love|coeur/,
  fete: /fete|party|club|disco|danse|dance|concert|musique|music|show|festival/,
  luxe: /luxe|or\b|gold|promo|soldes|offre|vip|premium|elegant|mode|chaussure|sac\b|sacs|shoes|bag/
};

function detecterMots(text) {
  const t = norm(text);
  const set = {};
  for (const k in MOTS) if (MOTS[k].test(t)) set[k] = true;
  return set;
}

function palette(m, r) {
  if (m.nuit) return { top: '#050818', mid: '#13204a', low: '#2b3a73', accent: '#f4f1c1' };
  if (m.coucher) return { top: '#2d1b4e', mid: '#d4506a', low: '#ffb35c', accent: '#fff1b8' };
  if (m.neige) return { top: '#9db8d6', mid: '#cfe0f0', low: '#eef5fb', accent: '#ffffff' };
  if (m.pluie) return { top: '#2a3544', mid: '#4a5a6e', low: '#7e8fa3', accent: '#cfd9e6' };
  if (m.luxe && !m.soleil && !m.mer) return { top: '#0c0a08', mid: '#2a1f10', low: '#5a4217', accent: '#f2c75c' };
  if (m.fete) return { top: '#14012e', mid: '#5b1a8f', low: '#e0307a', accent: '#ffe14d' };
  if (m.desert) return { top: '#5aa8e0', mid: '#a9d4ee', low: '#f6d9a0', accent: '#fff4c4' };
  if (m.soleil || m.mer) return { top: '#2f8fe0', mid: '#7cc4f2', low: '#d9f0fb', accent: '#fff3a0' };
  const hue = Math.floor(r() * 360);
  return { top: 'hsl(' + hue + ',55%,16%)', mid: 'hsl(' + ((hue + 40) % 360) + ',60%,38%)', low: 'hsl(' + ((hue + 80) % 360) + ',70%,62%)', accent: '#ffffff' };
}

function layerPath(ctx, w, baseY, amp, freq, phase, r, seedOffset) {
  const off = seedOffset || 0;
  ctx.beginPath();
  ctx.moveTo(0, ctx.canvas.height);
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * w;
    const y = baseY - amp * (
      Math.sin(i * freq + phase + off) * 0.6 +
      Math.sin(i * freq * 2.3 + phase * 1.7 + off * 3) * 0.3 +
      Math.sin(i * freq * 5.1 + off * 7) * 0.1);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, ctx.canvas.height);
  ctx.closePath();
}

function mix(c1, c2, t) {
  /* mélange simple entre deux couleurs CSS via canvas 1px */
  const cv = mix._c || (mix._c = document.createElement('canvas'));
  cv.width = cv.height = 1;
  const x = cv.getContext('2d');
  x.clearRect(0, 0, 1, 1);
  x.fillStyle = c1; x.fillRect(0, 0, 1, 1);
  const a = x.getImageData(0, 0, 1, 1).data;
  x.clearRect(0, 0, 1, 1);
  x.fillStyle = c2; x.fillRect(0, 0, 1, 1);
  const b = x.getImageData(0, 0, 1, 1).data;
  return 'rgb(' + Math.round(lerp(a[0], b[0], t)) + ',' + Math.round(lerp(a[1], b[1], t)) + ',' + Math.round(lerp(a[2], b[2], t)) + ')';
}

/* Dessine le décor complet. t = temps en secondes (animation douce). */
function drawScene(ctx, w, h, text, t, seedExtra) {
  const m = detecterMots(text);
  const seed = hash(norm(text) + (seedExtra || ''));
  const r = rng(seed);
  const p = palette(m, r);
  t = t || 0;

  /* ciel */
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, p.top); g.addColorStop(0.55, p.mid); g.addColorStop(1, p.low);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const horizon = h * (m.mer ? 0.62 : 0.68);

  /* étoiles */
  if (m.nuit || m.fete) {
    const rs = rng(seed + 1);
    const n = Math.floor(w * h / 9000);
    for (let i = 0; i < n; i++) {
      const x = rs() * w, y = rs() * horizon * 0.85, s = rs() * 2.2 + 0.4;
      const tw = 0.5 + 0.5 * Math.sin(t * (1 + rs() * 2) + i);
      ctx.globalAlpha = (m.nuit ? 0.9 : 0.5) * tw;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* astre */
  const sx = w * (0.25 + r() * 0.5), sy = horizon * (m.coucher ? 0.92 : 0.38);
  const rad = Math.min(w, h) * (m.coucher ? 0.12 : 0.085);
  if (m.nuit || (m.fete && !m.soleil)) {
    const gl = ctx.createRadialGradient(sx, sy, rad * 0.5, sx, sy, rad * 4);
    gl.addColorStop(0, 'rgba(255,255,220,0.35)'); gl.addColorStop(1, 'rgba(255,255,220,0)');
    ctx.fillStyle = gl; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = p.accent;
    ctx.beginPath(); ctx.arc(sx, sy, rad, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath(); ctx.arc(sx - rad * 0.3, sy - rad * 0.2, rad * 0.22, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(sx + rad * 0.35, sy + rad * 0.25, rad * 0.15, 0, 7); ctx.fill();
  } else if (!m.pluie && !m.neige || m.soleil) {
    const pulse = 1 + 0.03 * Math.sin(t * 2);
    const gl = ctx.createRadialGradient(sx, sy, rad * 0.4, sx, sy, rad * 5 * pulse);
    gl.addColorStop(0, 'rgba(255,240,170,0.55)'); gl.addColorStop(1, 'rgba(255,240,170,0)');
    ctx.fillStyle = gl; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = p.accent;
    ctx.beginPath(); ctx.arc(sx, sy, rad, 0, 7); ctx.fill();
  }

  /* nuages */
  if (!m.desert || m.pluie) {
    const rc = rng(seed + 2);
    const n = m.pluie ? 7 : 4;
    for (let i = 0; i < n; i++) {
      const cx = ((rc() * 1.4 - 0.2) * w + t * (6 + i * 3)) % (w * 1.3) - w * 0.15;
      const cy = horizon * (0.15 + rc() * 0.5), s = Math.min(w, h) * (0.05 + rc() * 0.07);
      ctx.fillStyle = m.pluie ? 'rgba(40,50,65,0.75)' : (m.nuit ? 'rgba(120,130,170,0.25)' : 'rgba(255,255,255,0.65)');
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        ctx.ellipse(cx + k * s * 0.7, cy + Math.sin(k * 1.7) * s * 0.2, s * (0.9 - Math.abs(k - 2) * 0.12), s * 0.55, 0, 0, 7);
        ctx.fill();
      }
    }
  }

  /* faisceaux de fête */
  if (m.fete) {
    for (let i = 0; i < 5; i++) {
      const ang = Math.sin(t * 0.9 + i * 1.3) * 0.5;
      const x0 = w * (0.1 + i * 0.2);
      const grad = ctx.createLinearGradient(x0, 0, x0 + Math.sin(ang) * h, h);
      grad.addColorStop(0, 'hsla(' + ((i * 70 + t * 40) % 360) + ',100%,65%,0.45)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x0 - 6, 0); ctx.lineTo(x0 + 6, 0);
      ctx.lineTo(x0 + Math.sin(ang) * h + w * 0.14, h); ctx.lineTo(x0 + Math.sin(ang) * h - w * 0.14, h);
      ctx.closePath(); ctx.fill();
    }
  }

  /* montagnes */
  if (m.montagne || (!m.ville && !m.mer && !m.desert && !m.fete && !m.luxe && r() < 0.45)) {
    for (let i = 0; i < 3; i++) {
      const col = mix(p.mid, '#101a2a', 0.25 + i * 0.25);
      ctx.fillStyle = col;
      layerPath(ctx, w, horizon - h * 0.06 + i * h * 0.035, h * (0.2 - i * 0.04), 0.55 + i * 0.2, 1 + i * 2, r, i);
      ctx.fill();
      if (m.neige || i === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.save(); ctx.clip();
        ctx.fillRect(0, horizon - h * 0.27, w, h * 0.05);
        ctx.restore();
      }
    }
  }

  /* dunes */
  if (m.desert) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = mix('#f3cd8b', '#a0612c', i / 4);
      layerPath(ctx, w, horizon - h * 0.04 + i * h * 0.06, h * 0.07, 0.35 + i * 0.1, 0.7 + i, r, i * 2);
      ctx.fill();
    }
  }

  /* ville */
  if (m.ville) {
    const rb = rng(seed + 3);
    let x = -10;
    while (x < w) {
      const bw = w * (0.05 + rb() * 0.07), bh = h * (0.12 + rb() * 0.3);
      ctx.fillStyle = mix('#0b1020', p.mid, 0.12 + rb() * 0.15);
      ctx.fillRect(x, horizon - bh + h * 0.04, bw, bh + h * 0.3);
      const night = m.nuit || m.fete || m.luxe || !m.soleil;
      for (let wy = horizon - bh + h * 0.06; wy < horizon + h * 0.03; wy += h * 0.022) {
        for (let wx = x + bw * 0.12; wx < x + bw * 0.9; wx += bw * 0.22) {
          if (rb() < 0.55) {
            ctx.fillStyle = night ? 'rgba(255,224,130,' + (0.5 + rb() * 0.5) + ')' : 'rgba(180,210,235,0.6)';
            ctx.fillRect(wx, wy, bw * 0.1, h * 0.012);
          }
        }
      }
      x += bw + 2;
    }
  }

  /* sol / mer */
  if (m.mer) {
    const sg = ctx.createLinearGradient(0, horizon, 0, h);
    sg.addColorStop(0, mix(p.mid, '#0a4d7a', 0.5)); sg.addColorStop(1, '#06304f');
    ctx.fillStyle = sg; ctx.fillRect(0, horizon, w, h - horizon);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = Math.max(1, w / 400);
    for (let row = 0; row < 14; row++) {
      const y = horizon + (row + 1) * (h - horizon) / 15;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const yy = y + Math.sin(x * 0.02 * (1 + row * 0.08) + t * 1.4 + row) * (2 + row * 0.5);
        if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,240,170,0.22)';
    ctx.fillRect(sx - rad * 0.4, horizon, rad * 0.8, (h - horizon) * 0.7);
    if (m.soleil || m.mer) {
      /* petit bateau */
      const bx = (w * 0.2 + t * 12) % (w * 1.2) - w * 0.1, by = horizon + h * 0.03;
      ctx.fillStyle = '#f3f3f3';
      ctx.beginPath(); ctx.moveTo(bx, by - h * 0.07); ctx.lineTo(bx + w * 0.05, by - h * 0.01); ctx.lineTo(bx, by - h * 0.01); ctx.fill();
      ctx.fillStyle = '#7a3b1b';
      ctx.beginPath(); ctx.moveTo(bx - w * 0.03, by - h * 0.01); ctx.lineTo(bx + w * 0.07, by - h * 0.01); ctx.lineTo(bx + w * 0.05, by + h * 0.012); ctx.lineTo(bx - w * 0.01, by + h * 0.012); ctx.fill();
    }
  } else if (!m.desert) {
    const base = m.neige ? '#eef5fb' : (m.foret || m.fleur ? '#1f5a2c' : mix(p.low, '#0b1220', 0.55));
    ctx.fillStyle = base;
    layerPath(ctx, w, horizon + h * 0.03, h * 0.025, 0.4, 3, r, 5);
    ctx.fill();
  }

  /* forêt */
  if (m.foret) {
    const rt = rng(seed + 4);
    for (let i = 0; i < 18; i++) {
      const tx = rt() * w, ty = horizon + rt() * (h - horizon) * 0.5;
      const s = h * (0.04 + rt() * 0.1) * (0.6 + (ty - horizon) / (h - horizon));
      const sway = Math.sin(t * 1.2 + i) * s * 0.03;
      ctx.fillStyle = '#4a2f1a';
      ctx.fillRect(tx - s * 0.05, ty - s * 0.2, s * 0.1, s * 0.4);
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = mix('#14502a', '#2f8f45', k / 3 + rt() * 0.2);
        ctx.beginPath();
        ctx.moveTo(tx + sway * (k + 1), ty - s * (0.9 + k * 0.35));
        ctx.lineTo(tx - s * (0.45 - k * 0.07), ty - s * (0.15 + k * 0.35));
        ctx.lineTo(tx + s * (0.45 - k * 0.07), ty - s * (0.15 + k * 0.35));
        ctx.closePath(); ctx.fill();
      }
    }
  }

  /* fleurs */
  if (m.fleur) {
    const rf = rng(seed + 5);
    for (let i = 0; i < 40; i++) {
      const fx = rf() * w, fy = horizon + rf() * (h - horizon) * 0.8 + h * 0.03;
      const s = h * (0.008 + rf() * 0.012) * (1 + (fy - horizon) / h * 3);
      const hue = [340, 20, 50, 290, 0][Math.floor(rf() * 5)];
      const sway = Math.sin(t * 1.5 + i) * s * 0.3;
      ctx.strokeStyle = '#2d7a3a'; ctx.lineWidth = Math.max(1, s * 0.15);
      ctx.beginPath(); ctx.moveTo(fx, fy + s * 3); ctx.lineTo(fx + sway, fy); ctx.stroke();
      ctx.fillStyle = 'hsl(' + hue + ',80%,62%)';
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3;
        ctx.beginPath(); ctx.ellipse(fx + sway + Math.cos(a) * s, fy + Math.sin(a) * s, s * 0.8, s * 0.5, a, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#ffe14d';
      ctx.beginPath(); ctx.arc(fx + sway, fy, s * 0.45, 0, 7); ctx.fill();
    }
  }

  /* neige qui tombe */
  if (m.neige) {
    const rs = rng(seed + 6);
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 120; i++) {
      const x = (rs() * w + Math.sin(t + i) * 12) % w, sp = 20 + rs() * 40;
      const y = (rs() * h + t * sp) % h;
      ctx.globalAlpha = 0.5 + rs() * 0.5;
      ctx.beginPath(); ctx.arc(x, y, 1.5 + rs() * 2.5, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* pluie */
  if (m.pluie) {
    const rs = rng(seed + 7);
    ctx.strokeStyle = 'rgba(190,210,235,0.55)'; ctx.lineWidth = Math.max(1, w / 500);
    for (let i = 0; i < 160; i++) {
      const x = rs() * w, sp = 500 + rs() * 400;
      const y = (rs() * h + t * sp) % h;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 22); ctx.stroke();
    }
  }

  /* lueurs dorées / bokeh : luxe, fête et décor par défaut */
  if (m.luxe || m.fete || !Object.keys(m).length) {
    const rb = rng(seed + 8);
    for (let i = 0; i < 26; i++) {
      const x = rb() * w, y0 = rb() * h, s = Math.min(w, h) * (0.015 + rb() * 0.05);
      const y = (y0 - t * (6 + rb() * 14) + h) % h;
      const col = m.fete ? 'hsla(' + Math.floor(rb() * 360) + ',100%,65%,' : 'rgba(255,215,120,';
      ctx.fillStyle = col + (0.12 + rb() * 0.28) + ')';
      ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill();
    }
  }

  /* léger vignettage pour lire le texte */
  const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
  return { mots: m, palette: p };
}

/* Photo ajustée en « cover », avec zoom/décalage facultatifs (effet Ken Burns) */
function drawCover(ctx, img, w, h, zoom, panX, panY) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const s = Math.max(w / iw, h / ih) * (zoom || 1);
  const dw = iw * s, dh = ih * s;
  const x = (w - dw) / 2 + (panX || 0) * (dw - w) / 2;
  const y = (h - dh) / 2 + (panY || 0) * (dh - h) / 2;
  ctx.drawImage(img, x, y, dw, dh);
}

const THEMES = {
  auto: null,
  luxe: { fg: '#fff6dc', accent: '#f2c75c', shade: 'rgba(0,0,0,0.45)', badge: '#f2c75c', badgeText: '#1a1204' },
  neon: { fg: '#ffffff', accent: '#ff2e93', shade: 'rgba(10,0,30,0.5)', badge: '#00e5ff', badgeText: '#00131a' },
  clair: { fg: '#14213d', accent: '#e63946', shade: 'rgba(255,255,255,0.6)', badge: '#e63946', badgeText: '#ffffff' }
};

/*
 * Affiche complète.
 * opts : { w, h, titre, sous, prix, contact, theme, photo (Image|null), decor (texte pour le décor) }
 */
function drawPoster(ctx, opts, t) {
  const w = opts.w, h = opts.h;
  const decorText = (opts.decor || '') + ' ' + opts.titre + ' ' + (opts.sous || '');
  let info;
  if (opts.photo) {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    drawCover(ctx, opts.photo, w, h, 1 + (t || 0) * 0.01, Math.sin((t || 0) * 0.4) * 0.3, 0);
    info = { palette: { accent: '#fff' }, mots: detecterMots(decorText) };
  } else {
    info = drawScene(ctx, w, h, decorText, t || 0);
  }
  let th = THEMES[opts.theme];
  if (!th) {
    const m = info.mots || {};
    th = m.luxe ? THEMES.luxe : (m.fete ? THEMES.neon : { fg: '#ffffff', accent: info.palette.accent, shade: 'rgba(0,0,0,0.4)', badge: info.palette.accent, badgeText: '#101010' });
  }
  const pad = w * 0.07;
  const family = '"Segoe UI",Roboto,Helvetica,Arial,sans-serif';

  /* bandeau sombre derrière le texte */
  const bandTop = h * 0.5, bandH = h * 0.42;
  const bg = ctx.createLinearGradient(0, bandTop, 0, bandTop + bandH);
  bg.addColorStop(0, 'rgba(0,0,0,0)'); bg.addColorStop(0.35, th.shade); bg.addColorStop(1, th.shade);
  ctx.fillStyle = bg; ctx.fillRect(0, bandTop, w, h - bandTop);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  /* titre */
  const ft = fitText(ctx, (opts.titre || '').toUpperCase(), w - pad * 2, 3, Math.round(w * 0.13), Math.round(w * 0.05), '800', family);
  const lineH = ft.size * 1.08;
  let y = h * (opts.sous ? 0.66 : 0.7) - (ft.lines.length - 1) * lineH * 0.5;
  ctx.font = '800 ' + ft.size + 'px ' + family;
  ctx.lineJoin = 'round';
  ft.lines.forEach(line => {
    ctx.lineWidth = ft.size * 0.12;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.strokeText(line, w / 2, y);
    ctx.fillStyle = th.fg;
    ctx.fillText(line, w / 2, y);
    y += lineH;
  });

  /* filet décoratif */
  ctx.fillStyle = th.accent;
  ctx.fillRect(w / 2 - w * 0.1, y - lineH * 0.55, w * 0.2, Math.max(3, h * 0.004));

  /* sous-titre */
  if (opts.sous) {
    const fs = fitText(ctx, opts.sous, w - pad * 2, 3, Math.round(w * 0.055), Math.round(w * 0.03), '500', family);
    ctx.font = '500 ' + fs.size + 'px ' + family;
    let y2 = y + fs.size * 0.9;
    fs.lines.forEach(line => {
      ctx.lineWidth = fs.size * 0.14; ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.strokeText(line, w / 2, y2);
      ctx.fillStyle = th.fg; ctx.fillText(line, w / 2, y2);
      y2 += fs.size * 1.25;
    });
  }

  /* pastille de prix */
  if (opts.prix) {
    const r = w * 0.15, cx = w - pad - r * 0.9, cy = h * 0.1 + r * 0.6;
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(-0.15);
    ctx.fillStyle = th.badge;
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12, rr = i % 2 ? r * 0.88 : r;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill();
    const fp = fitText(ctx, opts.prix, r * 1.5, 2, Math.round(r * 0.55), Math.round(r * 0.25), '800', family);
    ctx.font = '800 ' + fp.size + 'px ' + family;
    ctx.fillStyle = th.badgeText;
    const off = (fp.lines.length - 1) * fp.size * 0.55;
    fp.lines.forEach((line, i) => ctx.fillText(line, 0, fp.size * 0.35 - off + i * fp.size * 1.1));
    ctx.restore();
  }

  /* contact */
  if (opts.contact) {
    const bh = h * 0.065;
    ctx.fillStyle = th.accent;
    ctx.fillRect(0, h - bh, w, bh);
    const fc = fitText(ctx, opts.contact, w - pad * 2, 1, Math.round(bh * 0.5), 14, '700', family);
    ctx.font = '700 ' + fc.size + 'px ' + family;
    ctx.fillStyle = th.badgeText || '#111';
    ctx.fillText(fc.lines[0] || '', w / 2, h - bh / 2 + fc.size * 0.35);
  }
  return info;
}
