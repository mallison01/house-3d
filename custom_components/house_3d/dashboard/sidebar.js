// Which items show, and in what order: the bottom bar, the room tabs and each view's side column.
// Everything here is set in Edit and kept in layout.json.
const SIDE_DEFAULT = {house: {order: [], hidden: ['lights'], added: []}};
const orderOf = key => layout.orders?.[key] || {order: [], hidden: []};
const sideOf = view => layout.sides?.[view] || SIDE_DEFAULT[view] || {order: [], hidden: [], added: []};
function setOrder(key, value) { (layout.orders ||= {})[key] = value; saveLayout(); }
function setSide(view, value) { (layout.sides ||= {})[view] = value; saveLayout(); }

// items [{id, ...}] in the saved order; new ones keep their natural place at the end
function arranged(items, cfg, hiddenToo = false) {
  const at = id => { const i = cfg.order.indexOf(id); return i < 0 ? cfg.order.length + items.findIndex(x => x.id === id) : i; };
  return [...items].sort((a, b) => at(a.id) - at(b.id)).filter(x => hiddenToo || !cfg.hidden.includes(x.id));
}

// the list in Edit: move up and down, show or hide, and remove things that were added
function arrangeList(items, cfg, save, remove) {
  const all = arranged(items, cfg, true);
  const ids = all.map(x => x.id);
  return el('div', {className: 'arrange'}, ...all.map((item, i) => {
    const shown = !cfg.hidden.includes(item.id);
    const shift = by => () => {
      const order = [...ids];
      order.splice(Math.max(0, i + by), 0, ...order.splice(i, 1));
      save({...cfg, order});
    };
    return row(el('span', {textContent: item.name}), button('▲', shift(-1)), button('▼', shift(1)),
      item.added && remove ? button('Remove', () => remove(item.id))
        : button(shown ? 'Shown' : 'Hidden', () => save({...cfg, hidden: shown ? [...cfg.hidden, item.id] : cfg.hidden.filter(h => h !== item.id)}), shown));
  }));
}

// extra things that can be put in any side column
const WIDGETS = {
  weather: ['Weather Now', () => rsSection('Outside', el('p', {textContent: outsideText()}))],
  thermostats: ['Thermostats', () => rsSection('Climate', ...CONFIG.climates.map(([name, id]) => rsLine(name, climateLine(id), e => card(e.clientX, e.clientY, name, (b, r) => climateControls(b, id, r)), false, tileIconFor('climate'))))],
  appliances: ['Appliances', () => rsSection('Appliances', ...CONFIG.appliances.map(a => { const s = applianceState(a); return rsLine(a.name, `${s.text} · door ${s.open ? 'open' : 'shut'}`, null, s.kind === 'done' || s.kind === 'run', a.icon || tileIconFor('appliances')); }))],
  people: ['Where Everyone Is', () => rsSection('Where Everyone Is', ...watchedPeople().map(p => rsLine(p.name, whereText(p), null, isHome(p), tileIconFor('people'))))],
  calendar: ['Coming Up', () => {
    const now = new Date();
    const next = (snap.calendars || []).filter(c => !(layout.calHidden || OFF_BY_DEFAULT).includes(c.id)).flatMap(c => c.events).filter(e => dayOf(e.end || e.start) > now).sort((a, b) => dayOf(a.start) - dayOf(b.start)).slice(0, 5);
    return rsSection('Coming Up', ...next.map(e => rsLine(e.title, dayOf(e.start).toLocaleDateString('en-US', {month: 'short', day: 'numeric'}))));
  }],
};
// one device as a line: its name and what it is doing, tap for its card
function deviceState(d) {
  const main = d.entities.find(e => /^(light|fan|cover|climate|switch|media_player|binary_sensor|sensor)\./.test(e));
  return d.kind === 'light' ? (deviceLight(d).on() ? 'On' : 'Off') : d.kind === 'smoker' ? smokerLine() : d.kind === 'climate' && d.entities.some(e => e.startsWith('climate.')) ? climateLine(d.entities.find(e => e.startsWith('climate.'))) : main && snap.states[main] ? reading(main) : '';
}
const deviceLine = d => { const state = deviceState(d); return rsLine(iconName(d), state, e => deviceCard(d, e.clientX, e.clientY), state === 'On', d.icon || ''); };
function cameraTile(d) {
  const picture = el('img', {src: camUrl(d.entities.find(e => e.startsWith('camera.')).slice(7)), 'data-cam': d.entities.find(e => e.startsWith('camera.')).slice(7), alt: ''});
  picture.onerror = () => picture.remove();
  return el('button', {onclick: () => cameraView(d)}, picture, el('span', {textContent: d.name}));
}
// the saved additions for a view as side sections
function addedSections(view, devices) {
  return (sideOf(view).added || []).map(id => {
    if (WIDGETS[id]) return {id, name: WIDGETS[id][0], node: WIDGETS[id][1](), added: true};
    const d = devices.find(x => x.id === id);
    return d && {id, name: nameOf(d), node: deviceLine(d), added: true};
  }).filter(Boolean);
}

// ---------------- the items inside a card ----------------
// Each card in a side column (Open or Active, Appliances, Cameras, Lights, Thermostats) can have its own built-in lines hidden and any
// device added to it. Kept in layout.cards[view][card] = {add: [device ids], hide: [line keys]}.
const cardCfg = (view, id) => { const c = layout.cards?.[view]?.[id]; return {add: c?.add || [], hide: (c?.hide || []).map(k => k === 'garage' ? CONFIG.garageDoor : k), order: c?.order || []}; };
// keys in the order saved in Edit; anything not in the saved order keeps its natural place after those
const byOrder = (cfg, keys) => [...keys].sort((a, b) => { const i = cfg.order.indexOf(a), j = cfg.order.indexOf(b); return (i < 0 ? 1e6 + keys.indexOf(a) : i) - (j < 0 ? 1e6 + keys.indexOf(b) : j); });
function setCard(view, id, cfg) { ((layout.cards ||= {})[view] ||= {})[id] = cfg; saveLayout(); }
const lineName = key => { const d = allDevices.find(x => x.id === key); return d ? nameOf(d) : key; };
// Every line a card can have is in one of three states: Automatic (what the card does by itself: a door only while it is open, a camera because
// it is in the room), Always (pinned, shown even when quiet) or Hidden. Kept as cfg.add (always) and cfg.hide (hidden).
// builtin: [{key, name, node}] what the card shows by itself right now. everything: [{key, name}] every line it could ever show by itself,
// so a quiet door can be set ahead of time. While editing, every line on the card also has its own ✕.
function cardParts(view, id, builtin, devices, extraNode = deviceLine, only = () => true, everything = []) {
  const cfg = cardCfg(view, id), shown = builtin.filter(b => !cfg.hide.includes(b.key));
  const extra = cfg.add.filter(k => !cfg.hide.includes(k) && !shown.some(b => b.key === k)).map(k => devices.find(d => d.id === k)).filter(Boolean);
  const known = new Map([...everything.map(e => [e.key, e.name]), ...builtin.map(b => [b.key, b.name])]);
  for (const k of cfg.hide) if (!known.has(k)) known.set(k, lineName(k));
  const off = (node, what) => {
    if (!editing || !(node instanceof Node)) return node;
    const x = button('✕', e => { e.stopPropagation(); what(); document.getElementById('editpanel')?.refresh?.(); }, false, 'xline');
    x.title = 'Take this off the card';
    return el('div', {className: 'editline'}, node, x);
  };
  const lines = [...shown.map(b => ({key: b.key, node: off(b.node, () => { setCard(view, id, {...cfg, add: cfg.add.filter(k => k !== b.key), hide: [...cfg.hide, b.key]}); changed(); })})),
    ...extra.map(d => ({key: d.id, node: off(extraNode(d), () => { setCard(view, id, {...cfg, add: cfg.add.filter(x => x !== d.id)}); changed(); })}))];
  return {
    all: byOrder(cfg, lines.map(l => l.key)).map(k => lines.find(l => l.key === k).node),
    extra, builtin: shown,
    edit: {only, items: [...known].map(([key, name]) => ({key, name, native: true, device: devices.some(d => d.id === key)})),
      pinned: cfg.add.filter(k => !known.has(k)).map(k => ({key: k, name: lineName(k), native: false, device: true}))},
  };
}
const openCards = new Set();                           // which card editors are open in the Edit panel
function cardEditor(view, s, done) {
  const m = s.edit;
  if (!m) return null;
  const cfg = cardCfg(view, s.id), save = c => { setCard(view, s.id, c); done(); }, key = view + '/' + s.id;
  const box = el('details', {open: openCards.has(key), className: 'carditems'}, el('summary', {textContent: `Items in ${s.name}`}));
  box.ontoggle = () => box.open ? openCards.add(key) : openCards.delete(key);
  const set = (k, state) => save({...cfg, add: [...cfg.add.filter(x => x !== k), ...(state === 'always' ? [k] : [])], hide: [...cfg.hide.filter(x => x !== k), ...(state === 'hidden' ? [k] : [])]});
  const known = new Set(m.items.map(i => i.key));
  const everyone = [...m.items, ...m.pinned], keys = byOrder(cfg, everyone.map(i => i.key));
  const shift = (k, by) => () => { const order = [...keys], at = order.indexOf(k); order.splice(Math.max(0, Math.min(order.length - 1, at + by)), 0, ...order.splice(at, 1)); save({...cfg, order}); };
  for (const it of keys.map(k => everyone.find(i => i.key === k))) {
    const now = cfg.hide.includes(it.key) ? 'hidden' : cfg.add.includes(it.key) ? 'always' : 'auto';
    // a line the card has by itself: Automatic, Always or Hidden. Something added by hand: Always, or off the card.
    // A line that is not a device (an appliance) is just shown or hidden.
    const states = !it.device ? [['auto', 'Shown'], ['hidden', 'Hidden']] : it.native ? [['auto', 'Automatic'], ['always', 'Always'], ['hidden', 'Hidden']] : [['always', 'Always'], ['off', 'Remove']];
    box.append(row(el('span', {textContent: it.name}), button('▲', shift(it.key, -1)), button('▼', shift(it.key, 1)), ...states.map(([st, label]) => button(label, () => set(it.key, st === 'off' ? 'auto' : st), st === now || (st === 'off' && false)))));
  }
  const pick = picker({items: deviceItems(allDevices.filter(d => !known.has(d.id) && !cfg.add.includes(d.id) && m.only(d))), placeholder: 'Add Another Device…',
    onpick: v => { if (v) save({...cfg, add: [...cfg.add, v]}); }});
  box.append(pick, el('small', {textContent: 'Automatic: the card decides (a door only while it is open). Always: pinned, even when quiet. Hidden: never on this card.'}));
  return box;
}

function addPicker(view, devices, done) {
  const cfg = sideOf(view), have = cfg.added || [];
  const option = (value, text) => el('option', {value, textContent: text});
  return picker({placeholder: 'Add something…', onpick: v => { if (v) { setSide(view, {...cfg, added: [...have, v]}); done(); } },
    items: [...Object.entries(WIDGETS).filter(([id]) => !have.includes(id)).map(([id, [name]]) => ({value: id, name, sub: 'A list', icon: '📋', group: 'Lists'})),
      ...deviceItems(devices.filter(d => !have.includes(d.id))).map(i => ({...i, group: 'Devices'}))]});
}

// ---------------- extra buttons for the bottom bar and the room tabs, linked anywhere ----------------
// layout.custom = {nav: [...], tabs: [...]}; each is {id, name, icon, link}. A link goes to a screen in this app, or to a web address
// (this window, a new tab, or a pop-up over this app). Built-in buttons are hidden and shown with the lists in Edit.
const customOf = bar => layout.custom?.[bar] || [];
function setCustom(bar, list) { (layout.custom ||= {})[bar] = list; saveLayout(); }
const linkScreens = () => [['house', 'House'], ['common', 'Common Area'], ['climate', 'Climate'], ['media', 'Media'], ['weather', 'Weather'], ['calendar', 'Calendar'],
  ['map', 'Map'], ['energy', 'Energy'], ['view3d', '3D House'], ...CONFIG.rooms.map(r => [r.id, r.name])];
// a bar's own pictures for its buttons: what Edit chose, else the usual one (the bottom bar has one for each screen, the top bar none until chosen)
const itemIcon = (bar, id, usual = '') => layout.itemIcons?.[bar]?.[id] || usual;
function setItemIcon(bar, id, value) { const all = (layout.itemIcons ||= {}); (all[bar] ||= {})[id] = value || undefined; saveLayout(); }
// the Icons list in Edit: one picker per button of a bar
const iconRows = (bar, items, changed) => el('div', {className: 'arrange'}, el('b', {textContent: 'Icons'}),
  ...items.filter(i => !i.added).map(i => el('label', {className: 'pick'}, el('span', {textContent: i.name}), iconPicker(layout.itemIcons?.[bar]?.[i.id] || '', v => { setItemIcon(bar, i.id, v); changed(); }))));
const customItems = bar => customOf(bar).map(c => ({id: c.id, name: c.name, icon: c.icon || '🔗', added: true, link: c.link}));
// a room tab: its name and, when the area has a temperature sensor, the temperature (kept current by refreshTabTemps)
const tabTemp = id => { const s = CONFIG.roomTemps.find(r => r[0] === CONFIG.roomSensor[id]); return s && !isNaN(S(s[1]).state) ? round(+S(s[1]).state) + '°' : ''; };
const roomTab = (r, onclick, on) => {
  const b = button('', onclick, on);
  if (r.icon) b.append(iconEl(r.icon));
  b.append(el('span', {textContent: r.name}));
  if (CONFIG.roomTabTemps && !r.link) { const t = el('small', {className: 'tabtemp', textContent: tabTemp(r.id)}); t.dataset.room = r.id; b.append(t); }
  return b;
};
const refreshTabTemps = () => document.querySelectorAll('.tabtemp').forEach(n => { n.textContent = tabTemp(n.dataset.room); });
const tabItems = () => [{id: 'common', name: 'Common Area'}, ...CONFIG.rooms.map(r => ({id: r.id, name: r.name})), ...customItems('tabs')].map(t => t.added ? {...t, icon: t.icon === '🔗' ? itemIcon('tabs', t.id, '') || '' : t.icon} : {...t, icon: itemIcon('tabs', t.id)});
// a web address that is safe to open: web or a path on this server; anything else (javascript:, data:) is refused
function cleanAddress(text) {
  const t = text.trim();
  if (!t) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return /^https?:/i.test(t) ? t : '';
  return t.startsWith('/') ? t : 'https://' + t;
}
function openLink(link, go) {
  if (!link) return;
  if (link.type === 'screen') return go(link.to);
  if (editing) return note('Links open when you are done editing');
  const url = cleanAddress(link.to || '');
  if (!url) return;
  if (link.how === 'window') location.href = url;
  else if (link.how === 'over') sheet(link.name || url, el('iframe', {src: url, className: 'frame'}));
  else window.open(url, '_blank', 'noopener');
}
// the form in Edit for the extra buttons of one bar; changed() redraws the bar and the Edit panel
function customEditor(bar, changed) {
  const list = customOf(bar), save = () => { setCustom(bar, list); changed(); };
  const forms = list.map(c => {
    const name = el('input', {value: c.name, maxLength: 24});
    name.onchange = () => { c.name = name.value.trim() || c.name; save(); };
    const type = el('select', {}, el('option', {value: 'screen', textContent: 'A Screen in This App'}), el('option', {value: 'url', textContent: 'A Web Address'}));
    type.value = c.link.type;
    type.onchange = () => { c.link = type.value === 'screen' ? {type: 'screen', to: 'house'} : {type: 'url', to: '', how: 'tab'}; save(); };
    const parts = [el('label', {className: 'pick'}, el('span', {textContent: 'Name'}), name), el('label', {className: 'pick'}, el('span', {textContent: 'Icon'}), iconPicker(c.icon && c.icon !== '🔗' ? c.icon : '', v => { c.icon = v || '🔗'; save(); })),
      el('label', {className: 'pick'}, el('span', {textContent: 'Goes To'}), type)];
    if (c.link.type === 'screen') {
      const to = el('select', {}, ...linkScreens().map(([id, n]) => el('option', {value: id, textContent: n})));
      to.value = c.link.to; to.onchange = () => { c.link.to = to.value; save(); };
      parts.push(el('label', {className: 'pick'}, el('span', {textContent: 'Screen'}), to));
    } else {
      const url = el('input', {value: c.link.to || '', placeholder: 'https://… or /lovelace/0', inputMode: 'url'});
      url.onchange = () => { c.link.to = cleanAddress(url.value); save(); };
      const how = el('select', {}, el('option', {value: 'tab', textContent: 'A New Tab'}), el('option', {value: 'window', textContent: 'This Window'}), el('option', {value: 'over', textContent: 'Over This App'}));
      how.value = c.link.how || 'tab'; how.onchange = () => { c.link.how = how.value; save(); };
      parts.push(el('label', {className: 'pick'}, el('span', {textContent: 'Address'}), url), el('label', {className: 'pick'}, el('span', {textContent: 'Opens In'}), how));
    }
    return el('div', {className: 'customitem'}, el('b', {textContent: c.name}), ...parts);
  });
  const add = button('Add a Button', () => { list.push({id: 'x' + Date.now().toString(36), name: 'New Button', icon: '🔗', link: {type: 'screen', to: 'house'}}); save(); });
  return {forms, add, remove: id => { const i = list.findIndex(c => c.id === id); if (i >= 0) list.splice(i, 1); save(); }};
}
