// Icons from Home Assistant: the same Material Design icons its own pages use (mdi:lightbulb, mdi:light-switch ...).
// Home Assistant serves them from /static/mdi: iconList.json (every name with search words), iconMetadata.json (which file holds which names)
// and the files with the drawing of each icon. An icon is stored as 'mdi:name'; anything else is an emoji and is shown as text.
// iconEl(value) gives an <i> that fills itself in when the drawing arrives; markIcon(g, x, y, value, size) does the same inside the SVG pictures.
const MDI = {base: '/static/mdi/', list: null, meta: null, paths: {}, files: {}, listeners: []};
const isMdi = v => typeof v === 'string' && v.startsWith('mdi:');
const mdiReady = () => MDI.ready ||= (async () => {
  try {
    const [list, meta] = await Promise.all(['iconList.json', 'iconMetadata.json'].map(f => fetch(MDI.base + f).then(r => r.ok ? r.json() : Promise.reject(r.status))));
    MDI.list = list; MDI.meta = meta;
  } catch (e) { MDI.list = []; MDI.meta = null; console.warn('Home Assistant icons are not available', e); }
})();
// the file that holds a name: the last part that starts at or before it
const mdiFile = name => { const p = MDI.meta?.parts; if (!p) return null; let hit = p[0]; for (const x of p) { if (x.start === undefined || x.start <= name) hit = x; else break; } return hit.file; };
// the drawing for a name, as a path; null until it has arrived (then every waiting picture is told)
function mdiPath(name) {
  if (name in MDI.paths) return MDI.paths[name];
  mdiReady().then(() => {
    const file = mdiFile(name);
    if (!file) return;
    if (!MDI.files[file]) MDI.files[file] = fetch(`${MDI.base}${file}.json`).then(r => r.json()).then(chunk => { Object.assign(MDI.paths, chunk); }).catch(() => { MDI.files[file] = null; });
    MDI.files[file]?.then(() => { MDI.paths[name] ??= ''; MDI.listeners.splice(0).forEach(f => f()); });
  });
  return null;
}
const whenIcons = f => MDI.listeners.push(f);
const mdiSvg = d => `<svg viewBox="0 0 24 24" class="mdi" aria-hidden="true"><path d="${d}"/></svg>`;
// An icon follows its device the way Home Assistant's do: a chosen mdi icon shows its '-off' twin while the device is off (light-switch -> light-switch-off,
// lightbulb -> lightbulb-off) and its plain or '-on' twin while on, whenever such a twin exists. on: true, false, or undefined for no state.
const mdiNames = () => MDI.names ||= new Set((MDI.list || []).map(i => i.name));
function stateIcon(value, on) {
  if (!isMdi(value) || on === undefined || !MDI.list?.length) return value;
  const name = value.slice(4), names = mdiNames(), base = name.replace(/-(off|on)$/, '');
  const pick = on ? [base + '-on', base, name] : [base + '-off', name.endsWith('-off') ? name : null, base];
  return 'mdi:' + (pick.find(n => n && names.has(n)) || name);
}
// whether a device is on, for its icon: its light if it has one, else any of its lights, fans or switches that are on
const deviceIsOn = (d, parts = [d]) => {
  const lamp = parts.find(p => p.kind === 'light' || fanLight(p));
  return lamp ? deviceLight(lamp).on() : parts.flatMap(p => p.entities).some(e => S(e).state === 'on' && /^(light|fan|switch)\./.test(e));
};
// an <i> showing an icon: emoji as text, mdi as a drawing (blank until it arrives)
function fillIcon(node, value, fallback = '•', on) {
  value = stateIcon(value, on);
  if (!isMdi(value)) { node.textContent = value || fallback; return node; }
  const name = value.slice(4), d = mdiPath(name);
  if (d) node.innerHTML = mdiSvg(d);
  else { node.textContent = ''; whenIcons(() => node.isConnected && fillIcon(node, value, fallback, on)); }
  return node;
}
const iconEl = (value, fallback, on) => fillIcon(el('i', {className: 'ic'}), value, fallback, on);
// inside an SVG picture: a circle's worth of icon centered on (x, y)
function markIcon(g, x, y, value, size, fallback = '•', on) {
  value = stateIcon(value, on);
  if (!isMdi(value)) return label(g, x, y + size * 0.36, value || fallback, size);
  const k = size * 1.5 / 24, put = () => {
    const d = mdiPath(value.slice(4));
    if (!d) return false;
    svg('path', {d, class: 'mdipath', transform: `translate(${x - 12 * k} ${y - 12 * k}) scale(${k})`}, g);
    return true;
  };
  if (!put()) whenIcons(() => g.isConnected && put());
}
// the picker's list: every Home Assistant icon, searchable by name and by its search words
const mdiItems = () => (MDI.list || []).map(i => ({value: 'mdi:' + i.name, name: i.name, sub: (i.keywords || []).slice(0, 4).join(', '), icon: 'mdi:' + i.name}));
// a picker of every icon, shown once the list has arrived; onpick gets '' for the usual icon
function iconPicker(value, onpick) {
  const holder = el('div', {className: 'iconpick'});
  mdiReady().then(() => holder.replaceChildren(picker({items: mdiItems(), value: value || '', placeholder: 'Usual Icon', onpick,
    pinned: [{value: '', name: 'Usual Icon', sub: 'The standard icon for this kind'}]})));
  return holder;
}
const iconOf = (d, usual) => d.icon || usual;
// '🌀 Name' for a list line: the device's chosen icon, else the usual one for its kind
const iconName = d => el('span', {}, iconEl(d.icon || ICONS[d.kind] || '•', undefined, d.icon ? deviceIsOn(d) : undefined), ' ' + nameOf(d));
