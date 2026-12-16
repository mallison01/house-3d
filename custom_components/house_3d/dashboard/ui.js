// Shared pieces of the dashboard mockup: the Home Assistant snapshot, popups and the controls for each kind of device.
// Mockup: nothing is sent to Home Assistant.
//
// Home Assistant is the only source of truth. A control never changes what is on screen by itself: it asks with send() and the
// screen follows when Home Assistant reports the new state (applyState, then changed). Nothing else may write snap.states.
// Here Home Assistant is simulated: send() applies the change after a short delay, as a state_changed event would arrive.
// Live, send() becomes the service call (light.turn_on and so on) and the websocket's state_changed events call applyState().
let snap = {states: {}};
const S = id => snap.states[id] || {state: 'unavailable'};
const watchers = [];                                   // redrawn whenever Home Assistant reports a change
let pop = null, popStale = false, touching = false;    // pop: the open control card; it follows the state too
const changed = () => {
  watchers.forEach(f => f());
  if (!pop) return;
  if (touching) popStale = true;                       // not under a finger or a slider; it catches up afterwards
  else pop.redraw();
};
const SIM_DELAY = 400;                                 // how long the simulated Home Assistant takes to answer, in ms
let asking = 0;
const applyState = (id, state) => { snap.states[id] = {...S(id), ...state}; };
function send(changes) {                               // changes: [{id, patch}], what to ask Home Assistant for
  if (typeof HA !== 'undefined' && HA) return haSend(changes);
  asking++; document.body.classList.add('asking');
  setTimeout(() => {
    for (const {id, patch} of changes) applyState(id, patch);
    if (!--asking) document.body.classList.remove('asking');
    changed();
  }, SIM_DELAY);
}
const put = (id, patch) => send([{id, patch}]);
const round = v => Math.round(Number(v));
const pretty = s => String(s).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

function el(tag, props = {}, ...children) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children.filter(c => c !== null && c !== undefined && c !== false));
  return e;
}
const button = (text, onclick, on = false, cls = '') => el('button', {textContent: text, onclick, className: [cls, on ? 'on' : ''].join(' ').trim()});
const row = (...children) => el('div', {className: 'ctlrow'}, ...children);

function sheet(title, ...children) {
  const close = el('button', {textContent: '✕', title: 'Close', className: 'closex'});
  const box = el('div', {className: 'sheet'}, el('div', {className: 'sheethead'}, el('h3', {textContent: title}), close), ...children);
  const back = el('div', {className: 'back'}, box);
  close.onclick = () => back.remove();
  back.onclick = e => { if (e.target === back) back.remove(); };
  document.body.append(back);
  return back;
}

// ---------------- the small control card that opens where you tap ----------------
let cardTail = null;                                   // extra controls the open card ends with (the 3D page puts the position controls of the button being edited here)
let popClosed = null;                                     // set by the 3D page: a closed card also puts away the move arrows and aim handles
const closePop = (reopening = false) => { const was = pop; pop?.box.remove(); pop = null; cardTail = null; if (was && !reopening) popClosed?.(); };
// drag a card or panel by its title; `saved` remembers where it was left so the next one opens there too
function dragByHandle(handle, box, saved) {
  handle.style.cursor = 'grab'; handle.style.touchAction = 'none';
  handle.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || e.button) return;
    e.preventDefault();
    const r = box.getBoundingClientRect(), base = box.offsetParent?.getBoundingClientRect() ?? {left: 0, top: 0}, dx = e.clientX - r.left, dy = e.clientY - r.top;
    const move = m => {
      const left = Math.max(-base.left, Math.min(m.clientX - dx, innerWidth - r.width - base.left)), top = Math.max(-base.top, Math.min(m.clientY - dy, innerHeight - 48 - base.top));
      box.style.left = left - 0 + 'px'; box.style.top = top + 'px'; box.style.right = 'auto'; box.style.bottom = 'auto';
      if (saved) { saved.left = left; saved.top = top; }
    };
    addEventListener('pointermove', move); addEventListener('pointerup', () => removeEventListener('pointermove', move), {once: true});
  });
}
const popAt = {};
function card(x, y, title, fill, centered = false) {
  const tail = cardTail; closePop(true); cardTail = tail;
  const body = el('div', {className: 'popbody'});
  const head = el('div', {className: 'pophead'}, el('b', {textContent: title}), button('✕', closePop, false, 'closex')), box = el('div', {className: 'pop'}, head, body);
  document.body.append(box);
  dragByHandle(head, box, popAt);
  const redraw = () => { body.replaceChildren(); fill(body, redraw); const more = cardTail?.(); if (more) body.append(more); place(); };
  const place = () => {
    const w = box.offsetWidth, h = box.offsetHeight;
    let left, top;
    if (popAt.left != null) { left = Math.max(8, Math.min(popAt.left, innerWidth - w - 8)); top = Math.max(8, Math.min(popAt.top, innerHeight - h - 8)); }       // dragged before: open where it was left
    else if (centered) { left = Math.max(8, (innerWidth - w) / 2); top = Math.max(8, (innerHeight - h) / 2); }
    else { left = Math.max(8, Math.min(x - w / 2, innerWidth - w - 8)); top = Math.max(8, Math.min(y + 24, innerHeight - h - 8)); }
    const spot = cardAvoid?.(), m = cardAvoidMargin;                  // never sit on the button being edited or on its move arrows
    if (spot && spot[0] > left - m && spot[0] < left + w + m && spot[1] > top - m && spot[1] < top + h + m) left = spot[0] < innerWidth / 2 ? innerWidth - w - 8 : 8;
    box.style.left = left + 'px'; box.style.top = top + 'px';
  };
  pop = {box, redraw};
  redraw();
}
// composedPath: a control that redraws the card removes the button that was pressed
let cardAvoid = null, cardAvoidMargin = 90;                  // set by the 3D page: the screen spot of the button being edited, which a card must stay clear of
let popKeep = null;                                        // set by the 3D page: true while a press is on a move arrow, which must not close the card
addEventListener('pointerdown', e => { if (pop && !e.composedPath().includes(pop.box) && !popKeep?.(e)) closePop(); touching = !!pop && e.composedPath().includes(pop.box); }, true);
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { if (!touching) return; touching = false; if (popStale) setTimeout(() => { popStale = false; pop?.redraw(); }, 60); }, true);

// a button that needs a second tap, for things that should not happen by accident
function careful(text, action) {
  const b = el('button', {textContent: text});
  let armed = false;
  b.onclick = () => {
    if (armed) return action();
    armed = true; b.textContent = 'Tap Again to ' + text; b.classList.add('warn');
  };
  return b;
}
function slider(label, value, set, min = 1, max = 100, unit = '%') {
  const out = el('span', {textContent: value + unit});
  const input = el('input', {type: 'range', min, max, value});
  const fill = () => input.style.setProperty('--fill', (input.value - min) / (max - min || 1) * 100 + '%');      // how much of the track is lit
  fill();
  input.oninput = () => { out.textContent = input.value + unit; fill(); set(+input.value); };
  return el('label', {className: 'slide'}, el('span', {textContent: label}), out, input);
}

// ---------------- lights ----------------
const COLORS = [['Daylight', '#f4f8ff'], ['Red', '#ff3b30'], ['Orange', '#ff8a1f'], ['Green', '#34d158'], ['Blue', '#2f7bff'], ['Purple', '#a24bff']];
const modes = id => S(id).supported_color_modes || [];
const canColor = id => modes(id).some(m => ['rgb', 'rgbw', 'rgbww', 'hs', 'xy'].includes(m));
const canDim = id => modes(id).some(m => m !== 'onoff');
const hex = rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');

// a "light" for the card: {name, on(), setOn(v), level() or null, setLevel(v), colorLabel or null, color(), setColor(v)}
function lightControls(body, light, redraw) {
  const on = light.on();
  body.append(row(button('On', () => { light.setOn(true); redraw(); }, on), button('Off', () => { light.setOn(false); redraw(); }, !on)));
  if (light.level() !== null) body.append(slider('Brightness', light.level(), v => light.setLevel(v)));
  else body.append(el('small', {textContent: 'This switch is on or off only.'}));
  if (light.colorLabel) {
    const custom = el('input', {type: 'color', value: light.color(), title: 'Any color'});
    custom.oninput = () => light.setColor(custom.value);
    body.append(el('span', {textContent: light.colorLabel}), el('div', {className: 'swatches'},
      ...COLORS.map(([name, value]) => {
        const b = el('button', {title: name, className: light.color() === value ? 'on' : '', onclick: () => { light.setColor(value); redraw(); }});
        b.style.background = value;
        return b;
      }), custom));
  }
}
// the light(s) behind one device on the plan, read from and written to the snapshot
function deviceLight(d) {
  const kitchen = d.entities.some(e => CONFIG.kitchenLights.includes(e));
  const ids = kitchen ? CONFIG.kitchenLights : d.kind === 'fan' ? [lightEntityOf(d)].filter(Boolean) : d.entities.filter(e => e.startsWith('light.') && !e.includes('_segment_'));
  if (!ids.length && d.kind !== 'fan') ids.push(...d.entities.filter(e => /^(switch|input_boolean)\./.test(e)));       // an outlet or switch added to the Lights card
  const colorId = ids.find(canColor), dimId = ids.find(canDim);
  const patch = (list, p) => send(list.map(id => ({id, patch: p})));
  return {
    ids,
    name: kitchen ? 'Kitchen Lights' : d.name,
    on: () => ids.some(id => S(id).state === 'on'),
    setOn: v => patch(ids, {state: v ? 'on' : 'off'}),
    level: () => !dimId ? null : round((S(dimId).brightness ?? 204) / 2.55),
    setLevel: v => patch(ids, {state: 'on', brightness: round(v * 2.55)}),
    colorLabel: colorId ? (kitchen ? 'Cabinet Color' : 'Color') : null,
    color: () => S(colorId).picked || '#f4f8ff',
    setColor: v => patch(colorId ? [colorId] : [], {state: 'on', picked: v}),
  };
}

// ---------------- fans, shades, plugs ----------------
// Does this fan have speeds? Home Assistant says so (its SET_SPEED feature); a device can be set to On/Off Only or Speeds on the placement page
const fanHasSpeeds = (id, d) => d?.fanMode === 'onoff' || !id.startsWith('fan.') ? false : d?.fanMode === 'speeds' ? true : ((S(id).supported_features ?? 1) & 1) === 1;
function fanControls(body, id, redraw, d) {
  const s = S(id), speed = s.state !== 'on' ? 0 : s.percentage ?? 100;
  const set = p => () => { put(id, {state: p ? 'on' : 'off', ...(fanHasSpeeds(id, d) ? {percentage: p} : {})}); redraw(); };      // an on/off fan has no speed to send
  const steps = fanHasSpeeds(id, d) ? [['Off', 0], ['Low', 33], ['Medium', 66], ['High', 100]] : [['On', 100], ['Off', 0]];
  const now = steps.reduce((best, st) => Math.abs(st[1] - speed) < Math.abs(best[1] - speed) ? st : best)[0];
  body.append(el('span', {textContent: 'Fan'}), row(...steps.map(([name, p]) => button(name, set(p), name === now))));
}
// the same groups Home Assistant has
const shadeGroups = () => { const g = CONFIG.shadeGroups; return [...g, ['All', g.flatMap(x => x[1])]]; };
function coverControls(body, id, redraw, after = () => {}) {
  if (id === CONFIG.garageDoor) {
    const open = S(id).state !== 'closed';
    const set = p => { put(id, {state: p ? 'open' : 'closed', current_position: p}); redraw(); };
    body.append(el('b', {textContent: open ? 'Open' : 'Closed'}), row(button(open ? '🔒 Close' : '🔒 Open', () => { closePop(); withPin(open ? 'Close Garage Door' : 'Open Garage Door', () => set(open ? 0 : 100)); })));
    return;
  }
  const choices = [['This Window', [id]], ...shadeGroups().filter(g => g[1].includes(id))];
  const [name, ids] = choices.find(c => c[0] === body.dataset.scope) || choices[0];
  const position = i => S(i).current_position ?? (S(i).state === 'closed' ? 0 : 100);
  const set = p => { ids.forEach(i => put(i, {state: p ? 'open' : 'closed', current_position: p})); after(); };
  body.append(row(...choices.map(([n]) => button(n, () => { body.dataset.scope = n; redraw(); }, n === name))),
    row(button('Open', () => { set(100); redraw(); }, ids.every(i => position(i) === 100)), button('Closed', () => { set(0); redraw(); }, ids.every(i => position(i) === 0))),
    slider('Position', Math.round(ids.reduce((a, i) => a + position(i), 0) / ids.length), set, 0));
}
// the Govee air filters: power, mode, speed, air quality and the night light on top
const goveeBase = d => { const sw = d.entities.find(e => /^switch\..*_power_switch$/.test(e)); return sw && d.entities.some(e => e.startsWith('light.')) ? sw.slice(7, -13) : null; };
const FILTER_MODES = {gearMode: 'Manual'};
const jsonValue = id => { try { return JSON.parse(S(id).state).value; } catch { return null; } };
function purifierControls(body, d, redraw) {
  const base = goveeBase(d), power = `switch.${base}_power_switch`, mode = `select.${base}_mode`, speed = `number.${base}_gearmode`;
  const on = S(power).state === 'on';
  body.append(el('b', {textContent: 'Air Filter'}),
    row(button('On', () => { put(power, {state: 'on'}); redraw(); }, on), button('Off', () => { put(power, {state: 'off'}); redraw(); }, !on)));
  const current = S(mode).state, options = S(mode).options || ['Auto', 'Sleep', 'Turbo', 'gearMode'];
  body.append(el('span', {textContent: 'Mode'}), row(...options.map(o => button(FILTER_MODES[o] || o, () => { put(mode, {state: o}); put(power, {state: 'on'}); redraw(); }, on && current === o))));
  if (on && current === 'gearMode') {
    const level = +S(speed).state || 0;
    body.append(el('span', {textContent: 'Speed'}), row(...['Low', 'Medium', 'High'].map((n, i) => button(n, () => { put(speed, {state: String(i + 1)}); redraw(); }, level === i + 1))));
  }
  const quality = jsonValue(`sensor.${base}_airquality`), life = jsonValue(`sensor.${base}_filterlifetime`);
  if (quality != null) body.append(el('span', {textContent: `Air Quality: ${quality} µg/m³`}));
  if (life) body.append(el('span', {textContent: `Filter Life: ${life}%`}));
  body.append(el('b', {className: 'part', textContent: 'Night Light'}));
  lightControls(body, deviceLight(d), redraw);
  const light = d.entities.find(e => e.startsWith('light.')), scenes = (S(light).effect_list || []).filter(Boolean);
  if (scenes.length) body.append(el('span', {textContent: 'Scene'}), row(...scenes.map(n => button(n, () => { put(light, {state: 'on', effect: n}); redraw(); }, S(light).effect === n))));
}
function plugControls(body, d, redraw) {
  const id = d.entities.find(e => e.startsWith('switch.'));
  if (!id) return infoControls(body, d);
  const on = S(id).state === 'on';
  const set = v => { put(id, {state: v ? 'on' : 'off'}); redraw(); };
  const important = /nas0|freezer|refrigerator/i.test(d.name);
  body.append(row(button('On', () => set(true), on), important && on ? careful('Turn Off', () => set(false)) : button('Off', () => set(false), !on)));
}

// ---------------- anything that only reports ----------------
function reading(id) {
  const s = S(id), c = s.device_class;
  if (id.startsWith('binary_sensor.')) {
    const words = {door: ['Open', 'Closed'], window: ['Open', 'Closed'], opening: ['Open', 'Closed'], garage_door: ['Open', 'Closed'],
      motion: ['Motion', 'Clear'], occupancy: ['Occupied', 'Clear'], moisture: ['Wet', 'Dry']}[c] || ['On', 'Off'];
    return s.state === 'on' ? words[0] : s.state === 'off' ? words[1] : pretty(s.state);
  }
  if (!isNaN(s.state) && s.state !== '') return `${Math.round(s.state * 10) / 10}${s.unit_of_measurement ? ' ' + s.unit_of_measurement : ''}`;
  return pretty(s.state);
}
function infoControls(body, d) {
  const ids = d.entities.filter(id => snap.states[id]).slice(0, 10);
  body.append(el('dl', {}, ...ids.flatMap(id => [el('dt', {textContent: S(id).friendly_name || id}), el('dd', {textContent: reading(id)})])));
  if (!ids.length) body.append(el('small', {textContent: 'Nothing to show for this device yet.'}));
}

// ---------------- one card for any device on the plan ----------------
let allDevices = [];                                   // filled in by the screen, for combined devices
function deviceCard(d, x, y) {
  if (d.kind === 'camera') return cameraView(d);
  if (d.kind === 'smoker') return smokerCard();
  const members = membersOf(d).map(id => allDevices.find(o => o.id === id)).filter(Boolean);
  const title = d.entities.some(e => CONFIG.kitchenLights.includes(e)) ? 'Kitchen Lights' : nameOf(d);
  card(x, y, title, (body, redraw) => {
    deviceControls(body, d, redraw);
    for (const m of members) { body.append(el('b', {className: 'part', textContent: nameOf(m)})); deviceControls(body, m, redraw); }
  });
}
// a ceiling fan with its own light, such as a double wall switch: it is a light as much as a fan
// A fan on the map has the entity that turns it (a fan, or a switch that only does on and off) and optionally a light. Both are picked from
// Edit or the placement page: fanEntity and lightEntity on the device, 'none' for no control, nothing for the device's own.
const NO_CONTROL = 'none';
const fanEntityOf = d => d.fanEntity === NO_CONTROL ? null : d.fanEntity || d.entities.find(e => e.startsWith('fan.')) || null;
// the light of a device (a double switch has a fan and a light): the one picked, else the device's own. It is always there; 'none' (an older choice) is ignored
const lightEntityOf = d => (d.lightEntity !== NO_CONTROL && d.lightEntity) || d.entities.find(e => e.startsWith('light.') && !e.includes('_segment_')) || null;
const fanLight = d => d.kind === 'fan' && !!lightEntityOf(d);
// the shop air filter hanging in the garage: its own power, a speed readout and one button that steps the speed
const SPEEDS = ['Low', 'Medium', 'High'];
const filterFan = d => d.entities.includes(CONFIG.filterFan.switch);
const filterState = () => S(CONFIG.filterFan.switch).state === 'on' ? `On · ${S(CONFIG.filterFan.speed).state}` : 'Off';
function filterControls(body, redraw) {
  const on = S(CONFIG.filterFan.switch).state === 'on';
  body.append(el('span', {textContent: 'Filter Fan'}),
    row(button('On', () => { put(CONFIG.filterFan.switch, {state: 'on'}); redraw(); }, on), button('Off', () => { put(CONFIG.filterFan.switch, {state: 'off'}); redraw(); }, !on)),
    el('span', {textContent: `Speed: ${on ? S(CONFIG.filterFan.speed).state : '–'}`}),
    button('Change Speed', () => { put(CONFIG.filterFan.switch, {state: 'on'}); put(CONFIG.filterFan.speed, {state: SPEEDS[(SPEEDS.indexOf(S(CONFIG.filterFan.speed).state) + 1) % SPEEDS.length]}); redraw(); }));
}
function deviceControls(body, d, redraw) {
    const first = domain => d.entities.find(e => e.startsWith(domain + '.'));
    const media = mediaFor(d);
    if (filterFan(d)) filterControls(body, redraw);
    else if (d.kind === 'light') lightControls(body, deviceLight(d), redraw);
    else if (d.kind === 'fan') {
      const fan = fanEntityOf(d);
      if (fanLight(d)) { body.append(el('b', {textContent: 'Light'})); lightControls(body, deviceLight(d), redraw); if (fan) body.append(el('b', {className: 'part', textContent: 'Fan'})); }
      if (fan) fanControls(body, fan, redraw, d);
    } else if (d.kind === 'cover') coverControls(body, first('cover'), redraw);
    else if (d.kind === 'climate' && first('climate')) climateControls(body, first('climate'), redraw);
    else if (media) mediaControls(body, media, redraw);
    else if (d.kind === 'speaker' && first('media_player')) body.append(volume(first('media_player')));
    else if (d.kind === 'purifier' && goveeBase(d)) purifierControls(body, d, redraw);
    else if (d.kind === 'plug' || d.kind === 'purifier') plugControls(body, d, redraw);
    else infoControls(body, d);
}

function cameraView(d) {
  const camId = d.entities.find(e => e.startsWith('camera.')).slice(7);
  sheet(d.name, ...liveCamera(camId, d.name));          // live video starts at once (livecam.js); stills in the mock
}

// ---------------- appliances ----------------
// the door sensor of a dishwasher, washer or dryer is part of that appliance (its line says door open or shut), so Security and Open or Active leave it out
const isApplianceDoor = d => CONFIG.appliances.some(a => a.door && d.entities.includes(a.door));
function applianceState(a) {
  const s = S(a.status).state;
  if (a.cooler) {                                        // a fridge or freezer: its status helper says Normal, Warning, Critical or Sensor Offline
    const word = String(s).replace(/^[^A-Za-z]+/, '').trim(), ok = /^normal$/i.test(word), none = !word || /^(unknown|unavailable)$/i.test(word);
    return {text: ok ? 'Normal' : none ? 'No Reading' : word, kind: ok || none ? 'idle' : 'bad', open: false, cooler: true, doorText: ''};       // no reading is not an alarm; Warning, Critical and Sensor Offline are
  }
  const [text, kind] = {Running: ['Running', 'run'], Started: ['Running', 'run'], Complete: ['Done', 'done'], 'Please Unload Me!': ['Unload', 'done'],
    Error: ['Error', 'bad'], 'Ready & Waiting!': ['Ready', 'idle'], Idle: ['Idle', 'idle']}[s] || [pretty(s), 'idle'];
  const open = S(a.door).state === 'on';
  // a machine cannot run with its door open: the status is stale (the cycle ended), so it is shown as waiting to be unloaded
  const doorText = ` · door ${open ? 'open' : 'shut'}`;
  if (kind === 'run' && open) return {text: 'Door Open', kind: 'done', open, doorText};
  return {text, kind, open, doorText};
}
