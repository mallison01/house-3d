// Edit mode: change how bright each light looks, move buttons and markers, and arrange the side column.
// Settings go to layout.json, device positions to devices.json; both save as you go.
let editing = false;
let layout = {gain: {}, night: 1.5, dot: 40, dots: {}, side: [], hidden: [], groups: {}, names: {}};
const SIDE_NAMES = {weather: 'Weather', hvac: 'Thermostat', chores: 'Appliances', smoker: 'Smoker (while cooking)', cam: 'Camera', scenes: 'Shades Buttons'};

async function loadLayout() {
  const r = await fetch('layout.json');
  if (r.ok) layout = {...layout, ...await r.json()};
  applyConfig();
}
const post = (url, body, headers = {}) => fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body});
let saveTimer, note = () => {};
function saveLayout() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const r = await post('layout.json', JSON.stringify(layout, null, 1)).catch(() => null);
    note(r?.ok ? 'Saved' : 'Could not save');
  }, 300);
}
// change one device's position in the newest copy of the file, so nothing else is overwritten
// Undo: every move or setting change made through savePoint / savePatch is remembered (what it was before), newest last
const undoStack = [];
async function undoEdit() {
  const last = undoStack.pop(); if (!last) return note?.('Nothing to undo');
  if (last.kind === 'point') { const d = devices_().find(x => x.id === last.id); if (d) d.points[last.index] = last.was; await savePoint(last.id, last.index, last.was, true); }
  else { for (const [id, was] of Object.entries(last.was)) { const d = devices_().find(x => x.id === id); if (d) for (const [k, v] of Object.entries(was)) { if (v === null) delete d[k]; else d[k] = v; } } await savePatch(Object.keys(last.was), null, last.was); }
  note?.('Undone'); changed(); V3.state?.rebuild?.();
}
const devices_ = () => (typeof allDevices !== 'undefined' && allDevices) || V3.state?.devices || [];
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'z' && editing && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) { e.preventDefault(); undoEdit(); } });
async function savePoint(id, index, point, undoing) {
  const text = await (await fetch('devices.json')).text();
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const all = JSON.parse(text);
  const device = all.find(d => d.id === id);
  if (!device) return note('That device is no longer on the plan');
  if (!undoing) undoStack.push({kind: 'point', id, index, was: JSON.parse(JSON.stringify(device.points[index]))});
  device.points[index] = point;
  const r = await post('devices.json', JSON.stringify(all), {'X-Based-On': hash}).catch(() => null);
  note(r?.ok ? 'Saved' : 'Could not save, try again');
}

// change the same setting on several devices at once (null removes it)
async function savePatch(ids, patch, perId) {
  const text = await (await fetch('devices.json')).text();
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const all = JSON.parse(text);
  if (!perId) undoStack.push({kind: 'patch', was: Object.fromEntries(all.filter(d => ids.includes(d.id)).map(d => [d.id, Object.fromEntries(Object.keys(patch).map(k => [k, d[k] === undefined ? null : JSON.parse(JSON.stringify(d[k]))]))]))});
  for (const d of all) if (ids.includes(d.id)) for (const [k, v] of Object.entries(perId ? perId[d.id] || {} : patch)) { if (v === null) delete d[k]; else d[k] = v; }
  const r = await post('devices.json', JSON.stringify(all), {'X-Based-On': hash}).catch(() => null);
  note(r?.ok ? 'Saved' : 'Could not save, try again');
}
// Edit > Devices on the Map: pick devices, then show them, hide them or move them to another room
const bulk = {q: '', kind: '', picked: new Set()};
function bulkPanel(ctx) {
  const box = el('div', {className: 'bulk'});
  const kinds = [...new Set(ctx.devices.map(d => d.kind))].sort();
  const roomNames = [['common', 'Common Area'], ...CONFIG.rooms.filter(r => r.rects).map(r => [r.id, r.name]), ['outside', 'Outside']];
  const list = el('div', {className: 'bulklist'});
  const listed = () => ctx.devices.filter(d => d.points.length && (!bulk.kind || d.kind === bulk.kind) && nameOf(d).toLowerCase().includes(bulk.q.toLowerCase()))
    .sort((a, b) => a.kind.localeCompare(b.kind) || nameOf(a).localeCompare(nameOf(b)));
  const drawList = () => list.replaceChildren(...listed().map(d => {
    const tick = el('input', {type: 'checkbox', checked: bulk.picked.has(d.id)});
    tick.onchange = () => { tick.checked ? bulk.picked.add(d.id) : bulk.picked.delete(d.id); count.textContent = bulk.picked.size + ' picked'; };
    return el('label', {className: 'bulkrow'}, tick, el('span', {textContent: `${ICONS[d.kind] || '•'} ${nameOf(d)}`}),
      el('em', {className: onMap(d) ? 'yes' : 'no', textContent: onMap(d) ? 'On Map' : 'Off Map'}));
  }));
  const count = el('small', {textContent: bulk.picked.size + ' picked'});
  const apply = patch => async () => {
    const ids = [...bulk.picked];
    if (!ids.length) return note('Pick some devices first');
    for (const d of ctx.devices) if (ids.includes(d.id)) for (const [k, v] of Object.entries(patch)) { if (v === null) delete d[k]; else d[k] = v; }
    await savePatch(ids, patch);
    ctx.tabsChanged();
  };
  const search = el('input', {type: 'search', placeholder: 'Search devices', value: bulk.q});
  search.oninput = () => { bulk.q = search.value; drawList(); };
  const kind = el('select', {}, el('option', {value: '', textContent: 'All Kinds'}), ...kinds.map(k => el('option', {value: k, textContent: pretty(k), selected: k === bulk.kind})));
  kind.onchange = () => { bulk.kind = kind.value; drawList(); };
  const move = el('select', {}, el('option', {value: '', textContent: 'Move to Room…'}), el('option', {value: '-', textContent: 'Automatic'}), ...roomNames.map(([id, name]) => el('option', {value: id, textContent: name})));
  move.onchange = () => { const v = move.value; move.value = ''; if (v) apply({room: v === '-' ? null : v})(); };
  box.append(el('div', {className: 'ctlrow'}, search, kind), list, count,
    el('div', {className: 'ctlrow'}, button('Pick All Listed', () => { listed().forEach(d => bulk.picked.add(d.id)); drawList(); count.textContent = bulk.picked.size + ' picked'; }),
      button('Clear Picks', () => { bulk.picked.clear(); drawList(); count.textContent = '0 picked'; })),
    el('div', {className: 'ctlrow'}, button('Show on Map', apply({show: true})), button('Hide from Map', apply({show: false})), button('Automatic', apply({show: null}))),
    move,
    el('small', {textContent: 'Automatic hides sensors, door sensors (until open) and single lights (the room buttons control those) and shows everything else.'}));
  drawList();
  return box;
}

// Edit > Devices to Bring In: which Home Assistant devices this app knows about at all. The choices are kept in layout.bringIn and
// applied by build_devices.py; "Rebuild Devices Now" runs it (placements and your settings are kept, a copy of devices.json is saved first).
const bring = {q: '', show: '', area: '', reg: null};
function bringInPanel(ctx) {
  const box = el('div', {className: 'bulk'});
  const cfg = () => (layout.bringIn ||= {areas: {}, ids: {}});
  const verdictOf = (map, key) => map?.[key] || '';
  const setVerdict = (kind, key, v) => { const c = cfg(); if (v) c[kind][key] = v; else delete c[kind][key]; saveLayout(); draw(); };
  const pending = () => JSON.stringify(layout.bringIn || {areas: {}, ids: {}}) !== JSON.stringify(layout.bringInBuilt || {areas: {}, ids: {}});
  const body = el('div', {});
  const draw = async () => {
    if (!bring.reg) { body.textContent = 'Loading Home Assistant devices…'; bring.reg = await (await fetch('ha_registry.json')).json(); }
    const reg = bring.reg, areaName = id => reg.areas[id] || 'No Area';
    const have = new Set(ctx.devices.flatMap(d => [d.id, ...d.entities]));
    const byDevice = {};
    for (const e of reg.entities) if (reg.states[e.id] && !e.disabled) (byDevice[e.device || e.id] ||= []).push(e);
    const rows = Object.entries(byDevice).map(([key, ents]) => {
      const dev = reg.devices[key], area = areaName(ents.find(e => e.area)?.area || dev?.area);
      return {key, name: dev?.name || reg.states[key]?.name || key, area, count: ents.length, inApp: ents.some(e => have.has(e.id)),
        text: `${dev?.name || ''} ${key} ${area} ${ents.map(e => e.id).join(' ')}`.toLowerCase(), loose: !dev};
    }).filter(r => !r.loose || /^(light|switch|fan|cover|climate|camera|media_player|lock|vacuum)\./.test(r.key))
      .sort((a, b) => a.area.localeCompare(b.area) || a.name.localeCompare(b.name));
    const areas = [...new Set(rows.map(r => r.area))].sort();
    const terms = bring.q.toLowerCase().split(/\s+/).filter(Boolean);
    const listed = rows.filter(r => (!bring.area || r.area === bring.area) && (!bring.show || (bring.show === 'in') === r.inApp) && terms.every(t => r.text.includes(t)));
    const buttons = (kind, key, v) => [['', 'Automatic'], ['in', 'Bring In'], ['out', 'Leave Out']].map(([val, label]) => button(label, () => setVerdict(kind, key, val), v === val));
    const search = el('input', {type: 'search', placeholder: 'Search devices, rooms or entities', value: bring.q});
    search.oninput = () => { bring.q = search.value; clearTimeout(search.t); search.t = setTimeout(draw, 200); };
    const showSel = el('select', {}, el('option', {value: '', textContent: 'All'}), el('option', {value: 'in', textContent: 'In the App'}), el('option', {value: 'out', textContent: 'Not in the App'}));
    showSel.value = bring.show; showSel.onchange = () => { bring.show = showSel.value; draw(); };
    const areaSel = el('select', {}, el('option', {value: '', textContent: 'All Areas'}), ...areas.map(a => el('option', {value: a, textContent: a})));
    areaSel.value = bring.area; areaSel.onchange = () => { bring.area = areaSel.value; draw(); };
    const go = button(pending() ? 'Rebuild Devices Now (Changes Waiting)' : 'Rebuild Devices Now', async () => {
      go.textContent = 'Rebuilding…';
      const r = await post('rebuild', '{}').catch(() => null);
      if (r?.ok) { layout.bringInBuilt = JSON.parse(JSON.stringify(layout.bringIn || {areas: {}, ids: {}})); saveLayout(); setTimeout(() => location.reload(), 300); }
      else go.textContent = 'Rebuild failed, see the server window';
    }, pending());
    const areaRows = areas.map(a => {
      const mine = rows.filter(r => r.area === a);
      return row(el('span', {textContent: `${a} (${mine.filter(r => r.inApp).length} of ${mine.length} in the app)`}), ...buttons('areas', a, verdictOf(cfg().areas, a)));
    });
    body.replaceChildren(
      el('small', {textContent: 'Everything in Home Assistant is listed. Automatic uses the usual rules (real devices in rooms; system devices, radios and sensors without a purpose stay out). Bring In always includes it, Leave Out never does. A single device beats its area.'}),
      go, el('b', {textContent: 'Areas'}), el('div', {className: 'bulklist'}, ...areaRows),
      el('b', {textContent: 'Devices'}), el('div', {className: 'ctlrow'}, search), el('div', {className: 'ctlrow'}, areaSel, showSel),
      el('div', {className: 'bulklist'}, ...listed.slice(0, 100).map(r => el('div', {className: 'bringrow'},
        el('span', {textContent: `${r.name}`}), el('em', {className: r.inApp ? 'yes' : 'no', textContent: r.inApp ? 'In the App' : 'Not in the App'}),
        el('small', {textContent: `${r.area} · ${r.count} ${r.count === 1 ? 'entity' : 'entities'}`}), el('div', {className: 'ctlrow'}, ...buttons('ids', r.key, verdictOf(cfg().ids, r.key)))))),
      el('small', {textContent: listed.length > 100 ? `${listed.length - 100} more, narrow the search to see them` : `${listed.length} listed`}));
  };
  box.append(body); draw();
  return box;
}

// Tap and hold. When it is on (Edit > Map Buttons) a tap switches a device on or off with its last settings, like Home Assistant does,
// and holding opens its card for dimming, color and the rest. How long a hold takes is set there too.
const holdMs = () => layout.tapHold?.on ? layout.tapHold.ms || 500 : 0;
function pressable(node, open, toggle) {                  // open(e) shows the card; toggle() switches the device, or null when there is nothing to switch
  let timer = null, held = false;
  const stop = () => clearTimeout(timer);
  node.addEventListener('pointerdown', e => {
    if (!toggle || !holdMs() || editing) return;
    held = false; stop();
    const at = {clientX: e.clientX, clientY: e.clientY};
    timer = setTimeout(() => { held = true; open(at); }, holdMs());
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) node.addEventListener(ev, stop);
  node.addEventListener('contextmenu', e => { if (toggle && holdMs()) e.preventDefault(); });
  node.onclick = e => {
    e.stopPropagation();
    if (editing) return;
    if (!toggle || !holdMs()) return open(e);
    if (held) { held = false; return; }
    toggle();
  };
}
// the switch a tap flips for a device, or null when a tap should just open its card
function quickToggle(d, devices, fanOnly) {
  if (!d) return null;
  const fanId = d.kind === 'fan' ? fanEntityOf(d) : null;
  const tag = (ids, fn) => Object.assign(fn, {ids});                  // what a tap switches, so the views can be compared
  const flip = id => tag([id], () => put(id, S(id).state === 'on' ? {state: 'off'} : {state: 'on', ...(fanHasSpeeds(id, d) ? {percentage: S(id).percentage || 100} : {})}));      // an on/off fan has no speed to send
  if (d.kind === 'fan' && fanOnly && fanId) return flip(fanId);
  if (filterFan(d)) return tag([CONFIG.filterFan.switch], () => put(CONFIG.filterFan.switch, {state: S(CONFIG.filterFan.switch).state === 'on' ? 'off' : 'on'}));
  if (d.kind === 'light' || d.kind === 'fan') { const item = lightItem(d, devices); return item.light || item.fanId ? tag(item.ids, () => item.setOn(!item.on())) : null; }
  if (d.kind === 'plug' || d.kind === 'purifier') {
    const id = goveeBase(d) ? `switch.${goveeBase(d)}_power_switch` : d.entities.find(e => e.startsWith('switch.'));
    return !id || /nas0|freezer|refrigerator/i.test(d.name) ? null : tag([id], () => put(id, {state: S(id).state === 'on' ? 'off' : 'on'}));
  }
  return null;
}

// drag an element on the common area picture while editing; remembers where under the given key
function movable(element, key) {
  const place = () => { const at = layout.dots[key]; if (at) { element.style.left = at[0] + '%'; element.style.top = at[1] + '%'; } };
  place();
  element.addEventListener('pointerdown', e => {
    if (!editing) return;
    e.preventDefault();
    element.setPointerCapture(e.pointerId);
    const box = element.parentElement.getBoundingClientRect();
    const move = m => { layout.dots[key] = [Math.round((m.clientX - box.left) / box.width * 1000) / 10, Math.round((m.clientY - box.top) / box.height * 1000) / 10]; place(); };
    const up = () => { element.removeEventListener('pointermove', move); saveLayout(); };
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up, {once: true});
  });
  element.addEventListener('click', e => { if (editing) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}

function applyLayout() {
  Object.assign(GAIN, layout.gain);
  NIGHT = layout.night;
  document.body.style.setProperty('--dot', layout.dot + 'px');
  kick();
}

const folds = {side: true};                            // which parts of the panel are open
function fold(id, title, ...children) {
  const d = el('details', {open: !!folds[id]}, el('summary', {textContent: title}), ...children);
  d.ontoggle = () => folds[id] = d.open;
  return d;
}

function editPanel(ctx) {
  const status = el('small', {textContent: 'Changes save as you make them.'});
  note = text => status.textContent = text;
  const panel = el('div', {id: 'editpanel'});
  panel.refresh = () => {
    const top = panel.scrollTop, view = ctx.view();
    const room = CONFIG.rooms.find(r => r.id === view);
    const where = view === 'common' ? 'Common Area' : room?.name;
    const again = then => value => { then(value); panel.refresh(); };

    const side = where ? [
      arrangeList(ctx.sections(), sideOf(view), again(v => { setSide(view, v); ctx.sideChanged(); }),
        id => { const c = sideOf(view); setSide(view, {...c, added: c.added.filter(a => a !== id)}); ctx.sideChanged(); panel.refresh(); }),
      ...ctx.sections().map(s => cardEditor(view, s, () => { ctx.sideChanged(); panel.refresh(); })).filter(Boolean),
      addPicker(view, ctx.devices, () => { ctx.sideChanged(); panel.refresh(); }),
      el('small', {textContent: 'The clock and people stay on top. Each view has its own list.'}),
    ] : [el('small', {textContent: 'This screen has no side column.'})];

    const tabs = tabItems();
    const navCustom = customEditor('nav', () => { ctx.navChanged(); panel.refresh(); }), tabCustom = customEditor('tabs', () => { ctx.tabsChanged(); panel.refresh(); });
    const strength = lights.map(l => slider(l.name, Math.round((layout.gain[l.layer] ?? GAIN[l.layer] ?? 3) * 10), v => {
      layout.gain[l.layer] = GAIN[l.layer] = v / 10;
      l.on = true; l.level = 100; kick(); saveLayout();
    }, 2, 120, ''));
    const tries = el('div', {className: 'tries'}, ...['live', 'sunny', 'overcast', 'rain', 'storm', 'snow', 'fog', 'night'].map(t =>
      button(pretty(t), () => { outsideTest = t; ctx.skyChanged(); panel.refresh(); }, t === outsideTest)));

    panel.replaceChildren(
      el('div', {className: 'sheethead'}, el('h3', {textContent: 'Edit'}), button('Undo', () => undoEdit()), button('Done', () => { outsideTest = 'live'; ctx.skyChanged(); ctx.done(); }, true, 'big')),
      el('p', {textContent: 'Drag any button, tag or room marker to move it. Tap a room marker to rename it or combine it with another.'}),
      status,
      fold('side', `Side Column${where ? ': ' + where : ''}`, ...side),
      fold('nav', 'Bottom Bar', arrangeList(ctx.navItems(), orderOf('nav'), again(v => { setOrder('nav', v); ctx.navChanged(); }), navCustom.remove),
        el('small', {textContent: 'The first one is the home screen: it opens first and the tablet returns to it. Hide the built-in ones you do not want; added buttons can be removed.'}),
        ...navCustom.forms, navCustom.add, iconRows('nav', ctx.navItems(), () => ctx.navChanged())),
      fold('tabs', 'Top Bar (Room Tabs)', arrangeList(tabs, orderOf('tabs'), again(v => { setOrder('tabs', v); ctx.tabsChanged(); }), tabCustom.remove),
        ...tabCustom.forms, tabCustom.add, iconRows('tabs', tabs, () => ctx.tabsChanged())),
      fold('light', 'Light Brightness (Common Area)', ...strength,
        slider('Room brightness at night', Math.round(layout.night * 10), v => { layout.night = NIGHT = v / 10; day = 0; kick(); saveLayout(); }, 3, 40, ''),
        slider('Button size', layout.dot, v => { layout.dot = v; document.body.style.setProperty('--dot', v + 'px'); saveLayout(); }, 24, 60, ' px'),
        button('Put Light Strength and Buttons Back', () => {
          layout.gain = {}; layout.dots = {}; layout.night = 1.5; layout.dot = 40;
          post('layout.json', JSON.stringify(layout, null, 1)).then(() => location.reload());
        })),
      fold('mapbuttons', 'Map Buttons',
        el('small', {textContent: 'Each room has one lights button. Individual lights show only their glow, unless a device is set to Always Show on the placement page.'}),
        button(layout.showAll ? 'Hide Individual Light Buttons' : 'Show Every Light Button', () => { layout.showAll = !layout.showAll; saveLayout(); changed(); panel.refresh(); }, !!layout.showAll),
        button(layout.tapHold?.on ? 'Tap Switches, Hold Opens Card: On' : 'Tap Switches, Hold Opens Card: Off', () => { layout.tapHold = {...layout.tapHold, on: !layout.tapHold?.on}; saveLayout(); changed(); panel.refresh(); }, !!layout.tapHold?.on),
        ...(layout.tapHold?.on ? [slider('Hold Time', layout.tapHold.ms || 500, v => { layout.tapHold.ms = v; saveLayout(); }, 200, 1500, ' ms'),
          el('small', {textContent: 'A tap turns a light, fan or plug on or off with its last settings. Hold for the dimmer, color and other controls.'})] : []),
        button(layout.fanIcons ? 'Hide Fan Icons (Keep the Animation)' : 'Show Fan Icons', () => { layout.fanIcons = !layout.fanIcons; saveLayout(); changed(); panel.refresh(); }, !!layout.fanIcons),
        ...(layout.tagAt ? [careful('Put Appliance Labels Back', () => { delete layout.tagAt; saveLayout(); changed(); panel.refresh(); })] : []),
        ...(zoneDraw ? [button('Finish Drawing', () => { zoneDraw = null; changed(); panel.refresh(); }), el('small', {textContent: 'Tap the picture to place each corner of the area.'})] : []),
        ...(addZoneButton ? [button('Add a Tap Area Here', () => { addZoneButton(); panel.refresh(); }), el('small', {textContent: 'An invisible spot over the picture that flips or opens a device. Tap it while editing to set it up.'})] : []),
        ...(addLightButton ? [
          button('Add a Light Button Here', () => { const g = addLightButton(); panel.refresh(); }),
          el('small', {textContent: 'Tap a light button to rename it, choose its lights or delete it. Drag it to where the switch is.'}),
          careful('Put Light Buttons Back', () => { delete layout.lightGroups?.[view]; saveLayout(); ctx.tabsChanged(); }),
        ] : [])),
      fold('bulk', 'Devices on the Map', bulkPanel(ctx)),
      fold('bringin', 'Devices to Bring In', bringInPanel(ctx)),
      fold('roomdevices', 'Rooms and Their Devices',
        el('small', {textContent: 'Which room a device is in follows its spot on the map. You can follow Home Assistant areas instead, or set one device on the placement page.'}),
        el('div', {className: 'ctlrow'}, button('By Map Position', () => { layout.roomsFrom = 'map'; saveLayout(); ctx.tabsChanged(); panel.refresh(); }, layout.roomsFrom !== 'hass'),
          button('By Home Assistant Area', () => { layout.roomsFrom = 'hass'; saveLayout(); ctx.tabsChanged(); panel.refresh(); }, layout.roomsFrom === 'hass')),
        ...(tileItems ? [el('b', {textContent: 'Devices in This Room'}), arrangeList(tileItems(), orderOf(tileKey), v => { setOrder(tileKey, v); ctx.tabsChanged(); panel.refresh(); })] : [])),
      fold('sky', 'Try the Weather', tries, el('small', {textContent: 'Only a preview. It goes back to your station when you press Done.'})),
      fold('users', 'Users and PINs', usersPanel()),
      fold('devices', 'Devices', button('Open Device Placement', () => openPlacement()),
        el('small', {textContent: 'Moving a light does not move its glow: that is part of the render.'})));
    panel.scrollTop = top;
  };
  panel.refresh();
  return panel;
}

// ---------------- several things shown as one, like a ceiling fan and its light ----------------
const membersOf = d => layout.groups?.[d.id] || [];
const grouped = () => new Set(Object.values(layout.groups || {}).flat());
const nameOf = d => layout.names?.[d.id] || d.name;

const cardFolds = {};                                       // which folds of the edit card are open; the card redraws on every state change and must not snap them back
const foldOpen = (key, fallback) => cardFolds[key] ?? fallback;
const foldWatch = (details, key) => { details.ontoggle = () => { cardFolds[key] = details.open; }; return details; };
function editDevice(d, x, y, nearby, all, redrawPlan) {
  card(x, y, nameOf(d), (body, redraw) => {
    let shiftBlock = null;
    const done = () => { saveLayout(); redraw(); redrawPlan(); };
    const name = el('input', {value: nameOf(d), maxLength: 40});
    name.onchange = () => { layout.names[d.id] = name.value.trim() || d.name; done(); };
    body.append(el('label', {className: 'pick'}, el('span', {textContent: 'Name'}), name));
    // shift only how this icon is drawn on the simple pictures (its real place, and the 3D view, stay put)
    {
      const step = CONFIG.view3d.planShiftStep ?? 10, off = d.planOffset || [0, 0];
      const shift = (dx, dy) => async () => { const o = [off[0] + dx * step, off[1] + dy * step]; d.planOffset = o[0] || o[1] ? o : undefined; await savePatch([d.id], {planOffset: d.planOffset || null}); done(); };
      shiftBlock = foldWatch(el('details', {className: 'v3aim shiftfold', open: foldOpen('shift', false)}, el('summary', {textContent: `Shift on Simple Plan: ${off[0]}, ${off[1]}`}), el('div', {className: 'nudge'}, button('Left', shift(-1, 0)), button('Up', shift(0, -1)), button('Right', shift(1, 0)), button('Down', shift(0, 1)), button('Reset', shift(-off[0] / step, -off[1] / step)))), 'shift');
    }
    // a camera has the same menu here as in 3D Edit: type, aim, mounting and the three sizes
    const foldBox = (title, open, ...nodes) => foldWatch(el('details', {className: 'editfold', open: foldOpen(title, open)}, el('summary', {textContent: title}), ...nodes.filter(Boolean)), title);
    if (d.kind === 'camera' && typeof v3CamControls === 'function') body.append(foldBox('Camera', true, v3CamControls({id: `D:${d.id}:0`, save: (p, z) => { d.points[0] = p; savePoint(d.id, 0, p); if (z != null) { d.z = z; savePatch([d.id], {z}); } }}, () => { redraw(); redrawPlan(); })));
    const combine = [];
    const members = membersOf(d).map(id => all.find(o => o.id === id)).filter(Boolean);
    for (const m of members) combine.push(row(el('span', {textContent: m.name}), button('Split Off', () => {
      layout.groups[d.id] = membersOf(d).filter(id => id !== m.id);
      if (!layout.groups[d.id].length) delete layout.groups[d.id];
      done();
    })));
    const others = all.filter(o => o.id !== d.id && !grouped().has(o.id) && !membersOf(o).length);
    const select = picker({items: deviceItems(others), placeholder: 'Choose a device…', onpick: v => { if (!v) return; (layout.groups ||= {})[d.id] = [...membersOf(d), v]; done(); }});
    combine.push(el('label', {className: 'pick'}, el('span', {textContent: 'Combine With'}), select));
    const ghost = el('select', {}, el('option', {value: '', textContent: 'Show Icon'}), el('option', {value: 'hide', textContent: 'Hidden (Tap Area Only)'}));
    ghost.value = d.hideIcon ? 'hide' : '';
    ghost.onchange = async () => { d.hideIcon = ghost.value ? true : undefined; await savePatch([d.id], {hideIcon: ghost.value ? true : null}); done(); };
    body.append(el('label', {className: 'pick'}, el('span', {textContent: 'Icon on the Map'}), ghost));
    body.append(el('label', {className: 'pick'}, el('span', {textContent: 'Icon'}), iconPicker(d.icon, async v => { d.icon = v || undefined; await savePatch([d.id], {icon: v || null}); done(); })));
    if (d.hideIcon) {
      const size = el('input', {type: 'range', min: 0.6, max: 4, step: 0.1, value: d.tapSize || 1.5});
      size.onchange = async () => { d.tapSize = +size.value; await savePatch([d.id], {tapSize: +size.value}); done(); };
      body.append(el('label', {className: 'pick'}, el('span', {textContent: 'Tap Area Size'}), size));
    }
    if (d.kind === 'fan') {                                   // what turns this fan, and the light on it if there is one
      const pick = (label, key, domains, own) => {
        const select = picker({items: entityItems(domains), value: key === 'lightEntity' && d[key] === NO_CONTROL ? '' : d[key] || '', placeholder: 'Automatic', onpick: async v => { d[key] = v || undefined; await savePatch([d.id], {[key]: v || null}); done(); },
          pinned: [{value: '', name: 'Automatic', sub: own || 'nothing found'}, ...(key === 'lightEntity' ? [] : [{value: NO_CONTROL, name: 'None', sub: 'This fan has nothing for it'}])]});
        body.append(el('label', {className: 'pick'}, el('span', {textContent: label}), select));
      };
      pick('Fan Is Controlled By', 'fanEntity', ['fan', 'switch'], d.entities.find(e => e.startsWith('fan.')));
      pick('Light on This Fan', 'lightEntity', ['light', 'switch'], d.entities.find(e => e.startsWith('light.') && !e.includes('_segment_')));
    }
    body.append(foldBox('Combine With Another Device', members.length > 0, ...combine));
    if (shiftBlock) body.append(shiftBlock);               // the plan-only shift is last and folded, so it is never hit by accident
  });
}

// Edit > Devices > Open Device Placement: the placement page (place.html) full screen inside the app. It reads and saves the device list through this page's own
// fetch, which is what reaches Home Assistant, so it works the same here as in a browser tab on the file server.
async function openPlacement() {
  closePop();
  const html = await (await fetch('place.html', {cache: 'no-store'})).text().catch(() => null);
  if (!html) return note?.('The placement page could not be loaded');
  const base = new URL('.', location.href).href;
  const frame = el('iframe', {className: 'placeframe'});
  frame.srcdoc = html.replace('<head>', `<head><base href="${base}"><script>window.fetch = (...a) => parent.fetch(...a);</script>`);
  const done = button('Done', () => { box.remove(); location.reload(); });
  const box = el('div', {className: 'placeover'}, el('div', {className: 'placebar'}, el('b', {textContent: 'Device Placement'}), done), frame);
  document.body.append(box);
}
