// Add Your Model: the pictures that make the house look like yours (plan, night render, property view), uploaded from this screen.
// Inside Home Assistant they are stored in <config>/house_3d_media and served at /house_3d/media; on the PC server they go in dashboard/media.
const MODEL_SLOTS = [
  ['planHouse', 'House Plan (Day)', 'img/plan_house.png', 'The straight-down picture of the house in daylight.'],
  ['houseNight', 'House Plan (Night)', 'img/house/night.webp', 'The same view at night, with every light off.'],
  ['planProperty', 'Property Plan', 'img/plan_property.png', 'The whole property seen from above.'],
];
const MEDIA_BASE = () => HA ? '/house_3d/media/' : 'media/';
let mediaStamp = Date.now();                          // changes after every upload so the browser fetches the new picture
const modelUrl = key => {
  const slot = MODEL_SLOTS.find(s => s[0] === key), file = CONFIG.model?.[key];
  return file ? `${MEDIA_BASE()}${file}?v=${mediaStamp}` : slot[2];
};
const mediaApi = {
  list: async () => HA ? haWS({type: 'house_3d/media_list'}) : (await fetch('media_list')).json(),
  put: async (name, bytes, progress = () => {}) => {
    const CHUNK = 600000;
    for (let at = 0; at === 0 || at < bytes.length; at += CHUNK) {
      const part = bytes.subarray(at, at + CHUNK), done = at + CHUNK >= bytes.length;
      if (HA) {
        let text = ''; for (let i = 0; i < part.length; i += 8000) text += String.fromCharCode(...part.subarray(i, i + 8000));
        await haWS({type: 'house_3d/media_put', name, offset: at, data: btoa(text), done});
      } else {
        const r = await fetch(`media_put?name=${encodeURIComponent(name)}&offset=${at}&done=${done ? 1 : 0}`, {method: 'POST', body: part});
        if (!r.ok) throw new Error(`The server refused the picture (${r.status}).`);
      }
      progress(Math.min(1, (at + CHUNK) / bytes.length));
    }
    mediaStamp = Date.now();
  },
  del: async name => { if (HA) await haWS({type: 'house_3d/media_delete', name}); else await fetch(`media_delete?name=${encodeURIComponent(name)}`, {method: 'POST'}); mediaStamp = Date.now(); },
};
// the picture the owner uploaded for one light's layer ('light_cans_up' -> CONFIG.model.lights.cans.up), or '' for the built-in one
const pictureFor = name => {
  const m = /^light_(.+)_(up|down)$/.exec(name), file = m && CONFIG.model?.lights?.[m[1]]?.[m[2]];
  return file ? `${MEDIA_BASE()}${file}?v=${mediaStamp}` : '';
};
const cleanName = (file, fallback) => {
  const ext = (file.name.match(/\.(png|webp|jpe?g|glb)$/i) || [''])[0].toLowerCase();
  return ext ? (fallback || file.name.slice(0, -ext.length)).toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) + ext : null;
};

function modelEditor(redraw) {
  const note = el('small', {className: 'modelnote'});
  const say = (text, bad) => { note.textContent = text; note.style.color = bad ? '#ff8080' : ''; };
  const pick = (onfile, accept = '.png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg') => { const i = el('input', {type: 'file', accept}); i.onchange = () => i.files[0] && onfile(i.files[0]); i.click(); };
  const upload = async (file, name, after) => {
    if (!name) return say('Pictures must be PNG, WebP or JPEG files (the 3D model a .glb file).', true);
    try {
      say(`Sending ${name}…`);
      await mediaApi.put(name, new Uint8Array(await file.arrayBuffer()), f => say(`Sending ${name}… ${Math.round(f * 100)}%`));
      after?.(name); say(`${name} is saved.`); redraw();
    } catch (e) { say(String(e.message || e) + (HA ? ' (Only a Home Assistant administrator can add pictures.)' : ''), true); }
  };
  const rows = MODEL_SLOTS.map(([key, label, builtin, hint]) => {
    const file = CONFIG.model?.[key];
    return el('div', {className: 'sitem modelrow'}, el('img', {src: modelUrl(key), alt: '', className: 'thumb'}),
      el('div', {className: 'grow'}, el('b', {textContent: label}), el('small', {textContent: file ? `Your picture: ${file}` : 'Built-in picture'}), el('small', {textContent: hint})),
      button(file ? 'Replace' : 'Upload Mine', () => pick(f => upload(f, cleanName(f, key), name => setConfigIn('model', key, name)))),
      ...(file ? [button('Use Built-In', () => { setConfigIn('model', key, ''); redraw(); })] : []));
  });
  // one picture pair per light (lit from above and from below), for owners whose own render has different lights
  const lightRows = (typeof info !== 'undefined' && info?.lights || []).map(l => {
    const mine = CONFIG.model?.lights?.[l.layer] || {};
    const setLight = (dir, value) => { const all = {...(CONFIG.model?.lights || {})}; all[l.layer] = {...(all[l.layer] || {}), [dir]: value || undefined}; setConfigIn('model', 'lights', all); redraw(); };
    return el('div', {className: 'sitem modelrow'}, el('div', {className: 'grow'}, el('b', {textContent: l.name}),
      el('small', {textContent: ['up', 'down'].map(d => `${d === 'up' ? 'Up' : 'Down'}: ${mine[d] || 'built-in'}`).join(' · ')})),
      ...['up', 'down'].flatMap(dir => [button(`${mine[dir] ? 'Replace' : 'Upload'} ${dir === 'up' ? 'Up' : 'Down'}`, () => pick(f => upload(f, cleanName(f, `light_${l.layer}_${dir}`), name => setLight(dir, name)))),
        ...(mine[dir] ? [button(`Built-In ${dir === 'up' ? 'Up' : 'Down'}`, () => setLight(dir, ''))] : [])]));
  });
  const files = el('div', {className: 'modelfiles'}, el('small', {textContent: 'Loading the list of uploaded pictures…'}));
  mediaApi.list().then(list => {
    files.replaceChildren(el('h4', {textContent: 'Uploaded Pictures'}), ...(list.length ? list.map(f => el('div', {className: 'sitem'},
      el('span', {className: 'grow', textContent: `${f.name} · ${(f.size / 1024).toFixed(0)} KB`}),
      button('Delete', async () => { if (!confirm(`Delete ${f.name}? Anything using it goes back to the built-in picture.`)) return; await mediaApi.del(f.name).catch(e => say(String(e.message || e), true));
        for (const [key] of MODEL_SLOTS) if (CONFIG.model?.[key] === f.name) setConfigIn('model', key, '');
        const lights = {...(CONFIG.model?.lights || {})};
        for (const l of Object.keys(lights)) for (const d of ['up', 'down']) if (lights[l]?.[d] === f.name) lights[l] = {...lights[l], [d]: undefined};
        setConfigIn('model', 'lights', lights); redraw(); }))) : [el('small', {textContent: 'Nothing uploaded yet.'})]));
  }).catch(() => files.replaceChildren(el('small', {textContent: 'The list of uploaded pictures could not be loaded.'})));
  return [
    el('small', {textContent: 'Your own renders replace the built-in ones. Keep the same proportions as the built-in pictures, so devices line up. Changes show after the page reloads.'}),
    ...rows,
    el('div', {className: 'sitem modelrow'}, el('div', {className: 'grow'}, el('b', {textContent: '3D House Model'}), el('small', {textContent: CONFIG.model?.house3d ? `Your model: ${CONFIG.model.house3d}` : 'None yet'}),
      el('small', {textContent: 'A .glb file (Draco compression is fine). Shown on the 3D House page.'})),
      button(CONFIG.model?.house3d ? 'Replace' : 'Upload Mine', () => pick(f => upload(f, cleanName(f, 'house'), name => setConfigIn('model', 'house3d', name)), '.glb')),
      ...(CONFIG.model?.house3d ? [button('Remove', () => { setConfigIn('model', 'house3d', ''); redraw(); })] : [])),
    ...(lightRows.length ? [el('h4', {textContent: 'Light Pictures'}), el('small', {textContent: 'Each light in the Common Area picture has a render lit from above (Up) and from below (Down). Upload yours to replace one; keep the proportions of the built-in picture.'}), ...lightRows] : []),
    button('Upload Another Picture', () => pick(f => upload(f, cleanName(f)))),
    el('small', {textContent: 'Other pictures are stored under their own file names for the model tool to use.'}),
    note, files,
  ];
}
