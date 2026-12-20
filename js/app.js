/* Branchement de l'interface */
'use strict';

/* onglets */
$$('#onglets button').forEach(b => b.onclick = () => {
  $$('#onglets button, section').forEach(x => x.classList.remove('on'));
  b.classList.add('on');
  $('#' + b.dataset.t).classList.add('on');
});

function busy(panel, on) {
  $$('.go', panel).forEach(b => { b.disabled = on; });
  window.__annule = false;
  $('#annuler').hidden = !on;
}
$('#annuler').onclick = () => { window.__annule = true; $('#annuler').hidden = true; };

/* ================= MUSIQUE ================= */
$('#m-duree').oninput = e => { $('#m-duree-v').textContent = e.target.value; };

$('#m-go').onclick = async () => {
  const p = $('#musique');
  busy(p, true);
  try {
    const titre = $('#m-titre').value, texte = $('#m-texte').value;
    if (!titre.trim() && !texte.trim()) throw new Error('Écris un titre ou quelques mots.');
    status(p, 'Composition en cours…');
    await pause(50);
    const style = $('#m-style').value === 'auto' ? '' : $('#m-style').value;
    const { buffer, info } = await renderSong({ title: titre, text: texte, style, seconds: +$('#m-duree').value });
    const wav = audioBufferToWav(buffer);
    showResult(p, 'audio', wav, (titre.trim() || 'musique').replace(/[^\p{L}\p{N} ._-]/gu, '') + '.wav');
    status(p, 'Style : ' + info.style + ' · ' + info.bpm + ' battements/min · ' + info.seconds + ' s');
  } catch (e) {
    status(p, e.message);
  } finally {
    busy(p, false);
  }
};

/* ================= IMAGE ================= */
$('#i-go').onclick = async () => {
  const p = $('#image');
  busy(p, true);
  try {
    const titre = $('#i-titre').value.trim();
    if (!titre) throw new Error('Écris un titre.');
    status(p, 'Création…');
    await pause(30);
    const [w, h] = $('#i-format').value.split('x').map(Number);
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const f = $('#i-photo').files[0];
    const photo = f ? await loadImage(f) : null;
    drawPoster(cv.getContext('2d'), {
      w, h, titre, sous: $('#i-sous').value.trim(), prix: $('#i-prix').value.trim(),
      contact: $('#i-contact').value.trim(), theme: $('#i-theme').value, photo,
      decor: $('#i-decor').value
    }, 0);
    const blob = await canvasToBlob(cv, 'image/png');
    showResult(p, 'img', blob, 'affiche.png');
    status(p, 'Terminé.');
  } catch (e) {
    status(p, e.message);
  } finally {
    busy(p, false);
  }
};

/* ================= VIDEO ================= */
$('#v-go').onclick = async () => {
  const p = $('#video');
  busy(p, true);
  try {
    const texte = $('#v-texte').value.trim();
    if (!texte) throw new Error('Écris au moins une ligne de texte.');
    const [w, h] = $('#v-format').value.split('x').map(Number);
    const photos = [];
    for (const f of Array.from($('#v-photos').files).slice(0, 12)) photos.push(await loadImage(f));
    const sec = +$('#v-sec').value;
    const scenes = decouperScenes(texte);
    const contact = $('#v-contact').value.trim();
    const total = scenes.length * sec + (contact ? 2.5 : 0);
    let musique = null;
    const choix = $('#v-musique').value;
    if (choix !== 'aucune') {
      status(p, 'Composition de la musique…');
      await pause(50);
      musique = (await renderSong({ title: scenes[0], text: texte, style: choix === 'auto' ? '' : choix, seconds: Math.max(15, Math.ceil(total) + 1) })).buffer;
    }
    status(p, 'Enregistrement de la vidéo… ne quitte pas la page.', 0);
    const res = await makeTextVideo({
      text: texte, photos, w, h, secParScene: sec, contact, musique,
      onProgress: v => status(p, 'Enregistrement de la vidéo… ' + Math.round(v * 100) + ' %', v)
    });
    showResult(p, 'video', res.blob, 'video.' + res.ext);
    status(p, 'Terminé : ' + Math.round(res.duree) + ' s.', 1);
  } catch (e) {
    status(p, e.message);
  } finally {
    busy(p, false);
  }
};

/* ================= DANSE ================= */
const dance = { img: null, mask: null, editor: null };
try { $('#d-wan-token').value = localStorage.getItem('hf_token') || ''; } catch (e) { /* ok */ }
$('#d-wan-token').oninput = e => { try { localStorage.setItem('hf_token', e.target.value.trim()); } catch (err) { /* ok */ } };

dance.editor = new JointEditor($('#d-points'), () => {});

function majDanse() {
  const mvt = $('#d-mvt').value;
  const vid = mvt === 'video', wan = mvt === 'wan';
  $('#d-ref').hidden = !vid;
  $('#d-wan').hidden = !wan;
  $('#d-pre').hidden = vid || wan;
  $('#d-editeur').hidden = wan || !dance.img;
  const sel = $('#d-son');
  const keep = sel.value;
  sel.innerHTML = '<option value="musique">Musique générée</option>' +
    (vid ? '<option value="orig">Son de la vidéo de référence</option>' : '') +
    '<option value="aucun">Sans son</option>';
  sel.value = Array.from(sel.options).some(o => o.value === keep) ? keep : (vid ? 'orig' : 'musique');
  $$('#danse > label[for="d-son"], #d-son, #danse > label[for="d-qual"], #d-qual').forEach(el => { el.hidden = wan; });
}
$('#d-mvt').onchange = majDanse;

$('#d-photo').onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;
  const p = $('#danse');
  try {
    status(p, 'Chargement de la photo…');
    dance.img = await loadImage(f);
    dance.mask = null;
    const wc = workCanvas(dance.img, 540, 960);
    dance.editor.setPhoto(wc, defaultJoints());
    majDanse();
    status(p, 'Place les points sur les articulations, ou touche « Détecter la personne automatiquement ».');
  } catch (err) {
    status(p, err.message);
  }
};

$('#d-detect').onclick = async () => {
  const p = $('#danse');
  if (!dance.img) { status(p, "Choisis d'abord une photo."); return; }
  busy(p, true);
  try {
    status(p, 'Chargement du détecteur de pose…');
    const r = await detectPhotoPose(dance.editor.photo);
    dance.editor.joints = r.joints;
    dance.mask = r.mask;
    dance.editor.redraw();
    status(p, 'Personne détectée. Vérifie les points et corrige-les au doigt si besoin.' + (r.avertissement ? '\n' + r.avertissement : ''));
  } catch (err) {
    status(p, "Détection automatique impossible (" + err.message + ").\nPlace les points à la main : la danse fonctionne quand même.");
  } finally {
    busy(p, false);
  }
};

$('#d-go').onclick = async () => {
  const p = $('#danse');
  if (!dance.img) { status(p, "Choisis d'abord une photo."); return; }
  busy(p, true);
  try {
    if ($('#d-mvt').value === 'wan') {
      const vf = $('#d-wan-video').files[0];
      const pf = $('#d-photo').files[0];
      if (!pf) throw new Error("Choisis d'abord une photo (point 1).");
      if (!vf) throw new Error('Choisis la vidéo de danse.');
      if (vf.size > 200 * 1048576) throw new Error('Vidéo trop lourde (200 Mo maximum).');
      const res = await runWan({
        photo: pf, video: vf, space: $('#d-wan-space').value, token: $('#d-wan-token').value,
        quality: $('#d-wan-qual').value, mode: $('#d-wan-mode').value, onStatus: m => status(p, m)
      });
      const box = $('.res', p);
      box.replaceChildren();
      const el = document.createElement('video');
      el.src = res.blob ? URL.createObjectURL(res.blob) : res.url;
      el.controls = true; el.playsInline = true;
      box.appendChild(el);
      if (res.blob) {
        const b = document.createElement('button');
        b.className = 'go sec'; b.textContent = 'Enregistrer danse-wan.mp4';
        b.onclick = () => saveBlob(res.blob, 'danse-wan.mp4');
        box.appendChild(b);
      } else {
        const l = document.createElement('a');
        l.href = res.url; l.target = '_blank'; l.textContent = 'Ouvrir / télécharger la vidéo';
        l.style.cssText = 'display:block;margin-top:10px;color:#8fd3ff';
        box.appendChild(l);
      }
      status(p, 'Terminé.');
      return;
    }
    const hd = $('#d-qual').value === '1080';
    const work = hd ? workCanvas(dance.img, 1080, 1920) : workCanvas(dance.img, 720, 1280);
    const joints = JSON.parse(JSON.stringify(dance.editor.joints));
    const mvt = $('#d-mvt').value;
    let motion = null, duree, refFile = null;
    const bpm = +$('#d-tempo').value;

    if (mvt === 'video') {
      refFile = $('#d-video').files[0];
      if (!refFile) throw new Error('Choisis la vidéo de référence.');
      status(p, 'Analyse des mouvements de la vidéo…', 0);
      motion = await extractMotion(refFile, {
        fps: 10, maxSeconds: +$('#d-max').value, mirror: $('#d-mirror').checked,
        onStage: msg => status(p, msg, 0),
        onProgress: v => { const b = $('.barre i', p); if (b) b.style.width = Math.round(v * 50) + '%'; }
      });
      duree = motion.duration;
    } else {
      duree = +$('#d-duree').value;
    }

    const preview = $('#d-apercu');
    const dancer = createDancer(work, joints, dance.mask, rig => (motion || presetMotion(mvt.split(':')[1], bpm, rig)), preview);
    preview.hidden = false;

    let audio = null;
    const son = $('#d-son').value;
    if (son === 'musique') {
      status(p, 'Composition de la musique…', 0.5);
      await pause(50);
      const m = await renderSong({ title: 'danse', text: 'danse joyeux ' + mvt, style: bpm >= 120 ? 'electro' : (bpm <= 90 ? 'lofi' : 'afrobeat'), seconds: Math.max(15, Math.ceil(duree) + 1) });
      audio = { buffer: m.buffer };
    } else if (son === 'orig' && refFile) {
      const el = document.createElement('video');
      el.src = URL.createObjectURL(refFile);
      el.playsInline = true;
      await waitEvent(el, 'loadeddata', 15000);
      audio = { element: el };
    }

    status(p, 'Enregistrement de la danse… ne quitte pas la page.', 0.55);
    const res = await recordCanvas(dancer.canvas, {
      duration: duree, fps: 30, bitrate: hd ? 10000000 : 6000000,
      draw: t => dancer.draw(t),
      onProgress: v => status(p, 'Enregistrement de la danse… ' + Math.round(v * 100) + ' %', 0.55 + v * 0.45),
      audio
    });
    preview.hidden = true;
    showResult(p, 'video', res.blob, 'danse.' + res.ext);
    status(p, 'Terminé : ' + Math.round(duree) + ' s.', 1);
  } catch (err) {
    status(p, err.message);
  } finally {
    busy(p, false);
  }
};
