/*
 * Rendu réaliste avec Wan 2.2 Animate (modèle d'IA hébergé en ligne).
 * On appelle une démo Gradio publique (Hugging Face Space) : upload de la photo
 * et de la vidéo, puis lecture du résultat. Le calcul se fait chez eux, pas sur le téléphone.
 * Disponibilité, file d'attente et quotas ne dépendent pas de cette appli.
 */
'use strict';

const WAN_SPACE_DEFAUT = 'Wan-AI/Wan2.2-Animate';

function wanHost(space) {
  const s = String(space || WAN_SPACE_DEFAUT).trim();
  if (/^https?:\/\//i.test(s)) return s.replace(/\/+$/, '');
  return 'https://' + s.toLowerCase().replace(/[\/._]/g, '-') + '.hf.space';
}

async function wanFetchJson(url, opts) {
  const r = await fetch(url, opts);
  const txt = await r.text();
  let d = null;
  try { d = JSON.parse(txt); } catch (e) { /* texte brut */ }
  if (!r.ok) {
    const m = d && (d.detail || d.error) ? JSON.stringify(d.detail || d.error) : txt.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 80);
    const err = new Error('Erreur ' + r.status + ' : ' + m);
    err.code = r.status;
    throw err;
  }
  return d;
}

/* Lit un flux "server-sent events" et renvoie l'événement final */
async function wanLireFlux(url, headers, onTick, timeoutMs) {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers, signal: ctl.signal });
    if (!r.ok) throw new Error('Erreur ' + r.status + ' en attendant le résultat.');
    const rd = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await rd.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const bloc = buf.slice(0, i);
        buf = buf.slice(i + 2);
        let ev = '', data = '';
        bloc.split('\n').forEach(l => {
          if (l.startsWith('event:')) ev = l.slice(6).trim();
          else if (l.startsWith('data:')) data += l.slice(5).trim();
        });
        if (ev === 'complete') return JSON.parse(data);
        if (ev === 'error') {
          let m = '';
          try { m = JSON.parse(data); } catch (e) { m = data; }
          throw new Error("Le service a répondu par une erreur" + (m ? ' : ' + (typeof m === 'string' ? m : JSON.stringify(m)) : '. Il est peut-être surchargé ou à court de quota.'));
        }
        if (onTick) onTick(ev);
      }
    }
    throw new Error('Le service a coupé la connexion avant la fin.');
  } catch (e) {
    if (e.name === 'AbortError') throw new Error("Trop long : la file d'attente est pleine. Réessaie plus tard.");
    throw e;
  } finally {
    clearTimeout(to);
  }
}

/*
 * opts : { photo: File, video: File, space, token, quality ('wan-std'|'wan-pro'), mode, onStatus(msg) }
 * Retourne { url, blob|null }
 */
async function runWan(opts) {
  const say = opts.onStatus || (() => {});
  const host = wanHost(opts.space);
  const headers = {};
  if (opts.token) headers.Authorization = 'Bearer ' + opts.token.trim();

  say('Connexion au service Wan 2.2 Animate…');
  /* Gradio 5 peut servir sa config à /config ou sous /gradio_api ; on essaie les deux */
  let cfg = null, prefix = '', lastErr = null;
  for (const [p, path] of [['', '/config'], ['/gradio_api', '/gradio_api/config'], ['/gradio_api', '/config']]) {
    try {
      const c = await wanFetchJson(host + path, { headers });
      if (c && typeof c === 'object') { cfg = c; prefix = c.api_prefix || p; break; }
    } catch (e) { lastErr = e; }
  }
  let api = 'predict';
  if (cfg) {
    const deps = (cfg.dependencies || []).filter(d => d.api_name && (d.inputs || []).length === 4);
    if (deps[0]) api = deps[0].api_name;
  } else {
    /* config introuvable : on tente quand même avec l'adresse standard */
    prefix = '/gradio_api';
    try {
      const inf = await wanFetchJson(host + prefix + '/info', { headers });
      const k = Object.keys((inf && inf.named_endpoints) || {})[0];
      if (k) api = k.replace(/^\//, '');
    } catch (e) {
      const m = String((lastErr && lastErr.message) || (e && e.message) || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 80);
      throw new Error("Le service Wan ne répond pas (" + m + "). La démo est probablement arrêtée, retirée ou en maintenance. Essaie plus tard, ou change la « démo utilisée » dans les réglages avancés.");
    }
  }

  say('Envoi de la photo et de la vidéo…');
  const form = new FormData();
  form.append('files', opts.photo, opts.photo.name || 'photo.jpg');
  form.append('files', opts.video, opts.video.name || 'video.mp4');
  const up = await wanFetchJson(host + prefix + '/upload', { method: 'POST', body: form, headers });
  if (!Array.isArray(up) || up.length < 2) throw new Error("L'envoi des fichiers a échoué.");
  const fd = p => ({ path: p, meta: { _type: 'gradio.FileData' } });
  const payload = { data: [fd(up[0]), fd(up[1]), opts.mode || 'wan2.2-animate-move', opts.quality || 'wan-std'] };

  say("Demande envoyée. Génération en cours (de 1 à plusieurs minutes, plus en cas d'attente)…");
  const call = await wanFetchJson(host + prefix + '/call/' + api, {
    method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: JSON.stringify(payload)
  });
  if (!call || !call.event_id) throw new Error('Le service a refusé la demande.');
  const t0 = Date.now();
  const out = await wanLireFlux(host + prefix + '/call/' + api + '/' + call.event_id, headers,
    () => say('Génération en cours… ' + Math.round((Date.now() - t0) / 1000) + ' s'), 25 * 60 * 1000);

  const v = out && out[0];
  if (!v) throw new Error('Aucune vidéo reçue' + (out && out[1] ? ' : ' + out[1] : '.'));
  let url = v.url || (v.video && v.video.url) || '';
  if (!url && v.path) url = host + prefix + '/file=' + v.path;
  if (!url) throw new Error('Réponse sans vidéo.');
  say('Téléchargement de la vidéo…');
  let blob = null;
  try {
    const r = await fetch(url, { headers });
    if (r.ok) blob = await r.blob();
  } catch (e) { blob = null; }
  return { url, blob };
}
