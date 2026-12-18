// The alerts engine. Rules (CONFIG.alerts.rules, edited on Setup > Alerts) watch Home Assistant entities; an alert is active while its
// condition holds. Active alerts show as a banner at the top, can open a pop-up (with a camera for the doorbell), a sound, and are
// kept in a history. Acknowledge hides one until it clears (or repeats); Snooze hides it for a while.
// Anything else can raise an alert with house3dAlert({id, title, message, severity}) - the real integration calls this from the
// house_3d.alert service and from persistent notifications. What this device has acknowledged is kept in this browser (localStorage).
const SEVERITIES = [['info', 'Information', '#3d9bff'], ['warning', 'Warning', '#ffb020'], ['critical', 'Critical', '#ff4d4d']];
const sevColor = s => SEVERITIES.find(x => x[0] === s)?.[2] || '#3d9bff';
const OPS = [['is', 'Is'], ['not', 'Is Not'], ['above', 'Above'], ['below', 'Below'], ['outside', 'Outside Range'], ['unavailable', 'Unavailable'], ['becomes', 'Changes To (One-Time Event)'], ['leaves', 'Changes From (One-Time Event)']];
const isEvent = rule => rule.op === 'becomes' || rule.op === 'leaves';      // fires once when a state changes, then fades after showSec
const SCREENS = [['wall', 'Wall Display'], ['phone', 'Phone'], ['pc', 'PC']];
const screenKind = () => document.body.classList.contains('phone') ? 'phone' : new URLSearchParams(location.search).has('pc') ? 'pc' : 'wall';

const alertStore = (() => {
  let d = {ack: {}, snooze: {}, history: []};
  try { d = {...d, ...JSON.parse(localStorage.getItem('house3d.alerts') || '{}')}; } catch {}
  return {d, save: () => { try { localStorage.setItem('house3d.alerts', JSON.stringify(alertStore.d)); } catch {} }};
})();
// With Home Assistant, acknowledging or snoozing on one screen does the same on every screen (CONFIG.alerts.shareAcks)
const shareAck = (kind, key, until = 0) => { if (typeof HA !== 'undefined' && HA && CONFIG.alerts.shareAcks) haWS({type: 'house_3d/ack_set', kind, key, until}).catch(() => {}); };
function applyShared(d) {
  alertStore.d.ack = {...alertStore.d.ack, ...(d.ack || {})}; alertStore.d.snooze = {...alertStore.d.snooze, ...(d.snooze || {})};
  for (const k of d.gone || []) { delete alertStore.d.ack[k]; delete alertStore.d.snooze[k]; }
  for (const [k, a] of [...active]) if (a.manual && alertStore.d.ack[k]) active.delete(k);
  alertStore.save(); draw();
}
const active = new Map();                    // key -> {key, rule, entity, title, message, severity, since, manual}
const alertSeen = new Map();                      // key -> when its condition first became true
let alertBar = null, alertCount = null, onAlert = [];
const nowMs = () => Date.now();

function logAlert(a, what) {
  const h = alertStore.d.history;
  h.unshift({t: nowMs(), what, key: a.key, title: a.title, message: a.message, severity: a.severity});
  h.length = Math.min(h.length, CONFIG.alerts.historyMax);
  alertStore.save();
}

// ---------------- conditions ----------------
const numeric = v => v !== '' && v != null && !isNaN(v) ? +v : null;
function holds(rule, id) {
  const s = S(id), v = s.state, want = rule.value;
  if (isEvent(rule)) return false;
  if (rule.op === 'unavailable') return v === 'unavailable' || v === 'unknown';
  if (v === 'unavailable' || v === 'unknown') return false;
  if (rule.unit && s.unit_of_measurement !== rule.unit) return false;
  if (rule.op === 'is') return String(v).toLowerCase() === String(want).toLowerCase();
  if (rule.op === 'not') return String(v).toLowerCase() !== String(want).toLowerCase();
  const n = numeric(v);
  if (n === null) return false;
  if (rule.op === 'above') return n > +want;
  if (rule.op === 'below') return n < +want;
  if (rule.op === 'outside') return n < +rule.low || n > +rule.high;
  return false;
}
const entitiesOf = rule => {
  const out = new Set(rule.entities || []);
  if (rule.match) { try { const re = new RegExp(rule.match); for (const id of Object.keys(snap.states)) if (re.test(id)) out.add(id); } catch {} }
  return [...out];
};
const fill = (text, id) => String(text || '').replace(/\{name\}/g, S(id).friendly_name || id).replace(/\{state\}/g, pretty(S(id).state)).replace(/\{value\}/g, S(id).state);

const lastState = new Map();                                  // rule|entity -> the state it had at the last look, for one-time event rules
function events(rule, here) {
  for (const id of entitiesOf(rule)) {
    const key = `${rule.id}|${id}`, now = S(id).state, before = lastState.get(key);
    lastState.set(key, now);
    if (before === undefined || before === now || now === 'unavailable' || before === 'unavailable' || now === 'unknown' || before === 'unknown') continue;   // the first look only learns the state
    const want = String(rule.value ?? '').toLowerCase();
    const hit = rule.op === 'becomes' ? String(now).toLowerCase() === want : String(before).toLowerCase() === want;
    if (!hit) continue;
    if (!(rule.screens || []).includes(here)) continue;
    const eid = `${key}|${nowMs()}`;
    house3dAlert({id: eid, title: fill(rule.name, id), message: fill(rule.message, id).replace(/\{from\}/g, pretty(before)), severity: rule.severity, where: rule.where, camera: rule.camera, autoCloseSec: rule.autoCloseSec, live: rule.live});
    setTimeout(() => clearAlert(eid), (rule.showSec || 300) * 1000);
  }
}
function evaluate() {
  const t = nowMs(), here = screenKind(), live = new Set();
  for (const rule of CONFIG.alerts.rules) {
    if (!rule.enabled) continue;
    if (isEvent(rule)) { events(rule, here); continue; }
    if (!(rule.screens || []).includes(here)) continue;
    for (const id of entitiesOf(rule)) {
      const key = `${rule.id}|${id}`;
      if (!holds(rule, id)) { alertSeen.delete(key); continue; }
      if (!alertSeen.has(key)) alertSeen.set(key, t);
      if (t - alertSeen.get(key) < (rule.forSec || 0) * 1000) continue;
      live.add(key);
      if (!active.has(key)) raise({key, rule, entity: id, title: fill(rule.name, id), message: fill(rule.message, id), severity: rule.severity, since: alertSeen.get(key)});
      else Object.assign(active.get(key), {message: fill(rule.message, id), title: fill(rule.name, id)});
    }
  }
  for (const [key, a] of [...active]) if (!a.manual && !live.has(key)) { active.delete(key); delete alertStore.d.ack[key]; shareAck('clear', key); logAlert(a, 'cleared'); }
  for (const [key, a] of active) {                       // a repeat: an acknowledged alert comes back after repeatMin
    const every = a.rule?.repeatMin;
    if (every && alertStore.d.ack[key] && t - alertStore.d.ack[key] > every * 60000) { delete alertStore.d.ack[key]; shareAck('clear', key); announce(a); }
  }
  draw();
}

function raise(a) {
  if (a.manual) a.rule = a.rule || {where: ['banner', 'popup']};
  active.set(a.key, a);
  logAlert(a, 'raised');
  announce(a);
  draw();
  onAlert.forEach(f => f(a));
}
function announce(a) {
  const where = a.rule?.where || ['banner'];
  if (where.includes('sound')) beep(a.severity);
  if (where.includes('popup') && !alertStore.d.ack[a.key] && !snoozed(a.key)) alertPopup(a);
}
function beep(sev) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)(), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = sev === 'critical' ? 880 : 620; g.gain.value = .08; o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + (sev === 'critical' ? .9 : .35));
  } catch {}
}
// anything can raise or clear an alert; this is also what the real house_3d.alert service calls
function house3dAlert({id, title, message = '', severity = 'info', where = ['banner', 'popup'], camera = '', autoCloseSec = 0, live = true}) {
  const key = 'manual|' + id;
  const a = {key, manual: true, rule: {where, camera, autoCloseSec, live}, entity: '', title, message, severity, since: nowMs()};
  if (active.has(key)) { Object.assign(active.get(key), {title, message, severity}); draw(); } else raise(a);
}
const clearAlert = id => { const k = 'manual|' + id, a = active.get(k); if (a) { active.delete(k); logAlert(a, 'cleared'); draw(); } };

const snoozed = key => (alertStore.d.snooze[key] || 0) > nowMs();
const visible = () => [...active.values()].filter(a => !alertStore.d.ack[a.key] && !snoozed(a.key))
  .sort((a, b) => SEVERITIES.findIndex(s => s[0] === b.severity) - SEVERITIES.findIndex(s => s[0] === a.severity) || b.since - a.since);
function acknowledge(a) { alertStore.d.ack[a.key] = nowMs(); shareAck('ack', a.key, alertStore.d.ack[a.key]); if (a.manual) active.delete(a.key); logAlert(a, 'acknowledged'); alertStore.save(); draw(); }
function snooze(a, minutes) { alertStore.d.snooze[a.key] = nowMs() + minutes * 60000; shareAck('snooze', a.key, alertStore.d.snooze[a.key]); logAlert(a, `snoozed ${minutes} min`); alertStore.save(); draw(); }

// ---------------- what you see ----------------
function alertPopup(a) {
  const camera = a.rule?.camera ? a.rule.camera.replace(/^camera\./, '') : '';
  const picture = camera && a.rule.live !== false ? liveCamera(camera, a.title)       // live video starts at once; the Watch Live / Back to Stills button is inside
    : camera ? [el('img', {src: camUrl(camera), 'data-cam': camera, className: 'full', alt: a.title, onclick: () => cameraView({id: camera, name: a.title, entities: [a.rule.camera]})}),
    el('small', {textContent: 'Tap the picture to watch the camera live.'})] : [];
  const box = sheet(a.title, el('p', {className: 'alertmsg', textContent: a.message}),
    row(button('Acknowledge', () => { acknowledge(a); box.remove(); }, true, 'big'), button('Snooze 15 Min', () => { snooze(a, 15); box.remove(); })), ...picture);
  box.classList.add('alertpop'); box.style.setProperty('--c', sevColor(a.severity));
  if (a.rule?.autoCloseSec) setTimeout(() => box.remove(), a.rule.autoCloseSec * 1000);
}
function draw() {
  if (!alertBar) return;
  const list = visible(), top = list[0];
  alertBar.hidden = !top;
  if (top) {
    alertBar.style.setProperty('--c', sevColor(top.severity));
    alertBar.replaceChildren(el('i', {textContent: top.severity === 'critical' ? '🚨' : top.severity === 'warning' ? '⚠️' : 'ℹ️'}),
      el('b', {textContent: top.title}), el('span', {textContent: top.message + (list.length > 1 ? `  (+${list.length - 1} more)` : '')}),
      button('Acknowledge', e => { e.stopPropagation(); acknowledge(top); }), button('Snooze', e => { e.stopPropagation(); snooze(top, 60); }));
    alertBar.onclick = alertList;
  }
  document.body.style.paddingTop = top ? alertBar.offsetHeight + 'px' : '';       // the page moves down instead of hiding under the banner
  if (alertCount) { alertCount.textContent = list.length || ''; alertCount.hidden = !list.length; }
}
function alertList() {
  const fmt = t => new Date(t).toLocaleString('en-US', {month: 'short', day: 'numeric'}) + ' ' + timeText(new Date(t));
  const now = [...active.values()].map(a => el('div', {className: 'alertline', style: `--c:${sevColor(a.severity)}`},
    el('b', {textContent: a.title}), el('span', {textContent: a.message}),
    el('small', {textContent: `since ${fmt(a.since)}${alertStore.d.ack[a.key] ? ' · acknowledged' : snoozed(a.key) ? ' · snoozed' : ''}`}),
    button(alertStore.d.ack[a.key] || snoozed(a.key) ? 'Show Again' : 'Acknowledge', () => { if (alertStore.d.ack[a.key] || snoozed(a.key)) { delete alertStore.d.ack[a.key]; delete alertStore.d.snooze[a.key]; shareAck('clear', a.key); alertStore.save(); draw(); } else acknowledge(a); box.remove(); alertList(); })));
  const hist = alertStore.d.history.slice(0, 60).map(h => el('div', {className: 'alertline hist', style: `--c:${sevColor(h.severity)}`}, el('b', {textContent: h.title}), el('span', {textContent: `${h.what}${h.message ? ': ' + h.message : ''}`}), el('small', {textContent: fmt(h.t)})));
  const box = sheet('Alerts', el('h4', {textContent: 'Active'}), ...(now.length ? now : [el('small', {textContent: 'Nothing is active.'})]),
    el('h4', {textContent: 'History'}), ...(hist.length ? hist : [el('small', {textContent: 'Nothing yet.'})]),
    careful('Clear History', () => { alertStore.d.history = []; alertStore.save(); box.remove(); alertList(); }));
}
function alertBell() {
  alertCount = el('em', {hidden: true});
  return el('button', {className: 'big', title: 'Alerts', onclick: alertList}, el('span', {textContent: '🔔'}), alertCount);
}
const alertFromCode = (title, message) => house3dAlert({id: 'error-' + title, title, message, severity: 'warning', where: ['banner']});
// Home Assistant side: the house_3d.alert service (event house_3d_alert) and HA's own persistent notifications
function connectAlertSources() {
  if (typeof HA === 'undefined' || !HA) return;
  const conn = HA.hass.connection;
  conn.subscribeEvents(e => {
    const d = e.data;
    if (d.clear) clearAlert(d.id);
    else house3dAlert({id: d.id, title: d.title, message: d.message, severity: d.severity, where: d.where, camera: d.camera, autoCloseSec: d.auto_close_sec, live: d.live});
  }, 'house_3d_alert');
  if (CONFIG.alerts.shareAcks) {
    haWS({type: 'house_3d/ack_get'}).then(applyShared).catch(() => {});
    conn.subscribeEvents(e => applyShared(e.data), 'house_3d_ack');
  }
  if (CONFIG.alerts.persistent) conn.subscribeMessage(m => {
    for (const [id, n] of Object.entries(m.notifications || {})) if (m.type !== 'removed') house3dAlert({id: 'pn-' + id, title: n.title || 'Notification', message: n.message || '', severity: 'info', where: ['banner']});
    if (m.type === 'removed') for (const id of Object.keys(m.notifications || {})) clearAlert('pn-' + id);
  }, {type: 'persistent_notification/subscribe'});
}
function startAlerts(page = document.body) {
  connectAlertSources();
  alertBar = el('div', {id: 'alertbar', hidden: true});
  page.append(alertBar);
  watchers.push(evaluate);
  setInterval(evaluate, 5000);
  evaluate();
}

// ---------------- the rule editor on the Setup page ----------------
const RULE_PRESETS = {
  'Leak or Smoke Sensor': {name: '{name}', op: 'is', value: 'on', severity: 'critical', message: 'Water or smoke detected', where: ['banner', 'popup', 'sound']},
  'Temperature Out of Range': {name: '{name}', op: 'outside', low: 68, high: 81, severity: 'warning', message: 'Temperature is {value}°, out of range', where: ['banner']},
  'Door or Garage Left Open': {name: '{name}', op: 'is', value: 'on', forSec: 600, severity: 'warning', message: '{name} has been open for 10 minutes', where: ['banner'], repeatMin: 30},
  'Low Battery': {name: 'Low Battery', op: 'below', value: 20, unit: '%', match: '^sensor\\..*battery$', severity: 'info', message: '{name} is at {value}%', where: ['banner']},
  'Appliance Finished': {name: '{name}', op: 'is', value: 'Complete', severity: 'info', message: 'Cycle finished', where: ['banner']},
  'Person Arrives Home': {name: '{name} Is Home', op: 'becomes', value: 'home', severity: 'info', message: '{name} arrived home', where: ['banner'], showSec: 300},
  'Person Leaves Home': {name: '{name} Left', op: 'leaves', value: 'home', severity: 'info', message: '{name} left home', where: ['banner'], showSec: 300},
  'Doorbell Press': {name: 'Someone Is at the Front Door', op: 'is', value: 'on', severity: 'info', message: 'The doorbell was pressed', where: ['popup', 'sound'], camera: 'camera.front_doorbell_rtsp', autoCloseSec: 30},
  'Device Unavailable': {name: '{name}', op: 'unavailable', forSec: 300, severity: 'info', message: '{name} is not responding', where: ['banner']},
  'Smoker or Meat Probe at Target': {name: '{name}', op: 'above', value: 200, severity: 'info', message: '{name} reached {value}°', where: ['banner', 'sound']},
  '3D Printer Done or Failed': {name: '{name}', op: 'is', value: 'failed', severity: 'warning', message: 'The print needs attention', where: ['banner', 'popup']},
};
function alertsSection(redraw) {
  const rules = CONFIG.alerts.rules;
  const save = next => { setConfigIn('alerts', 'rules', next); redraw(); };
  const patch = (i, p, again = false) => { const next = rules.map((r, n) => n === i ? {...r, ...p} : r); if (again) save(next); else setConfigIn('alerts', 'rules', next); };
  const toggle = (list = [], v) => list.includes(v) ? list.filter(x => x !== v) : [...list, v];
  const lines = rules.map((r, i) => {
    const head = el('div', {className: 'sitem rulehead'}, button(r.enabled ? 'On' : 'Off', () => patch(i, {enabled: !r.enabled}, true), r.enabled), textBox(r.name, v => patch(i, {name: v}), 'text'),
      button('Remove', () => save(rules.filter((_, n) => n !== i))));
    const openRules = alertsSection.open || (alertsSection.open = new Set());
    const more = el('details', {className: 'rulemore', open: openRules.has(r.id), ontoggle: e => e.target.open ? openRules.add(r.id) : openRules.delete(r.id)}, el('summary', {textContent: `${(r.entities || []).length ? S(r.entities[0]).friendly_name || r.entities[0] : r.match || 'No entity yet'} · ${pretty(r.op)} ${r.op === 'outside' ? `${r.low}–${r.high}` : r.value ?? ''}`}),
      field('Watch', el('div', {className: 'sbody tight'}, ...(r.entities || []).map((id, k) => el('div', {className: 'sitem'}, entityField(['binary_sensor', 'sensor', 'input_boolean', 'input_select', 'cover', 'lock', 'switch', 'camera', 'climate', 'alarm_control_panel'], id, v => patch(i, {entities: r.entities.map((x, n) => n === k ? v : x)}, true)),
        el('span'), button('Remove', () => patch(i, {entities: r.entities.filter((_, n) => n !== k)}, true)))),
        picker({items: entityItems(['binary_sensor', 'sensor', 'input_boolean', 'input_select', 'cover', 'lock', 'switch', 'climate', 'alarm_control_panel']), onpick: v => patch(i, {entities: [...(r.entities || []), v]}, true), placeholder: '+ Add an Entity'}))),
      field('Or Every Entity Matching', textBox(r.match || '', v => patch(i, {match: v.trim()}, true)), 'A pattern such as ^sensor\\..*battery$ (leave empty to use only the entities above).'),
      field('Condition', choice(OPS, r.op, v => patch(i, {op: v}, true))),
      ...(r.op === 'outside' ? [field('Low', textBox(r.low ?? '', v => patch(i, {low: +v}), 'number')), field('High', textBox(r.high ?? '', v => patch(i, {high: +v}), 'number'))]
        : ['unavailable'].includes(r.op) ? [] : [field('Value', textBox(r.value ?? '', v => patch(i, {value: v})), isEvent(r) ? 'For a person this is a zone name, for example home. Use {from} in the message for the old state.' : '')]),
      ...(isEvent(r) ? [field('Show For (Seconds)', textBox(r.showSec ?? 300, v => patch(i, {showSec: Math.max(5, +v || 300)}), 'number'))] : []),
      field('Only When the Unit Is', textBox(r.unit || '', v => patch(i, {unit: v.trim()})), 'For example % to skip battery readings given in volts. Leave empty for any.'),
      field('Must Hold For (Seconds)', textBox(r.forSec || 0, v => patch(i, {forSec: Math.max(0, +v || 0)}), 'number')),
      field('Severity', choice(SEVERITIES.map(s => [s[0], s[1]]), r.severity, v => patch(i, {severity: v}, true))),
      field('Message', textBox(r.message || '', v => patch(i, {message: v})), 'Use {name}, {state} and {value}.'),
      field('Show As', el('div', {className: 'schoice'}, ...[['banner', 'Banner'], ['popup', 'Pop-Up'], ['sound', 'Sound']].map(([k, n]) => button(n, () => patch(i, {where: toggle(r.where, k)}, true), (r.where || []).includes(k))))),
      field('On These Screens', el('div', {className: 'schoice'}, ...SCREENS.map(([k, n]) => button(n, () => patch(i, {screens: toggle(r.screens, k)}, true), (r.screens || []).includes(k))))),
      field('Repeat After (Minutes)', textBox(r.repeatMin || 0, v => patch(i, {repeatMin: Math.max(0, +v || 0)}), 'number'), 'An acknowledged alert comes back after this long if it is still active (0 = never).'),
      ...((r.where || []).includes('popup') ? [field('Pop-Up Camera', entityField(['camera'], r.camera || '', v => patch(i, {camera: v}, true))), field('Start Live Video in the Pop-Up', el('div', {className: 'schoice'}, ...[[true, 'Live'], [false, 'Still Picture']].map(([k, n]) => button(n, () => patch(i, {live: k}, true), (r.live !== false) === k)))), field('Close the Pop-Up After (Seconds)', textBox(r.autoCloseSec || 0, v => patch(i, {autoCloseSec: Math.max(0, +v || 0)}), 'number'))] : []),
      button('Preview This Alert', () => { house3dAlert({id: 'preview-' + r.id, title: fill(r.name, (r.entities || [])[0] || ''), message: fill(r.message, (r.entities || [])[0] || ''), severity: r.severity, where: r.where, camera: r.camera, autoCloseSec: r.autoCloseSec, live: r.live}); }));
    return el('div', {className: 'rule'}, head, more);
  });
  return [...lines, ...(rules.length ? [] : [el('small', {textContent: 'No rules yet.'})]),
    picker({items: Object.keys(RULE_PRESETS).map(n => ({value: n, name: n})), onpick: n => save([...rules, {id: 'r' + Date.now().toString(36), enabled: true, entities: [], screens: ['wall', 'phone', 'pc'], ...RULE_PRESETS[n]}]), placeholder: '+ Add a Rule'}),
    el('label', {className: 'sfield'}, el('span', {textContent: 'Share Acknowledgements Between Screens'}), choice([[false, 'Off'], [true, 'On']], !!CONFIG.alerts.shareAcks, v => { setConfigIn('alerts', 'shareAcks', v); redraw(); }), el('small', {textContent: 'Needs the Home Assistant integration. Off = each screen keeps its own.'})),
    button('Show Alerts and History', alertList),
    button('Put the Built-In Rules Back', () => { setConfigIn('alerts', 'rules', clone(DEFAULTS.alerts.rules)); redraw(); }),
    el('small', {textContent: 'Anything can also raise an alert with the house_3d.alert service in the real integration. This device keeps its own acknowledgements.'})];
}
