// The live Home Assistant connection. When the page runs inside the House 3D panel (an iframe of the Home Assistant frontend) the panel
// exposes its `hass` object as window.parent.__house3d; this file turns it into what the rest of the dashboard already uses:
//   haSnapshot()  the `snap` object (states, people, zones, areas, forecast, calendars)
//   send()        a control's change becomes a real service call (the screen then follows the state_changed that comes back)
//   storage       layout.json and devices.json are read and saved through the integration's websocket API instead of the file server
// Outside the panel (python serve.py on this PC) HA is null and the simulated gateway in ui.js stays in charge.
const HA = (() => { try { return window.parent !== window && window.parent.__house3d ? window.parent.__house3d : null; } catch { return null; } })();
const haCall = (domain, service, data = {}, target) => HA.hass.callService(domain, service, data, target);
const haWS = msg => HA.hass.callWS(msg);
const KEEP_OUT = ['access_token', 'entity_picture_local'];
const flat = s => { const o = {state: s.state}; for (const [k, v] of Object.entries(s.attributes || {})) if (!KEEP_OUT.includes(k)) o[k] = v; o.last_changed = s.last_changed; return o; };

// a camera's still picture: the sample images in the mock, Home Assistant's own picture address (it carries a short-lived token) inside the panel
const camUrl = id => HA ? (HA.hass.states['camera.' + id]?.attributes.entity_picture || `img/cam_${id}.jpg`) : `img/cam_${id}.jpg`;
if (HA) setInterval(() => {                       // pictures with data-cam refresh every 10 seconds while they are on screen
  for (const img of document.querySelectorAll('img[data-cam]')) {
    const url = camUrl(img.dataset.cam);
    if (!url || !img.isConnected || img._loading) continue;
    // load the new picture off screen and swap it in when it has arrived, so the old one stays up meanwhile (no blank frame)
    const next = new Image(); img._loading = true;
    next.onload = () => { img._loading = false; if (img.isConnected) img.src = next.src; };
    next.onerror = () => { img._loading = false; };
    next.src = url + (url.includes('?') ? '&' : '?') + 't=' + Date.now();
  }
}, 10000);
async function haSnapshot() {
  const hass = HA.hass, states = {};
  for (const [id, s] of Object.entries(hass.states)) states[id] = flat(s);
  const people = Object.entries(hass.states).filter(([id]) => id.startsWith('person.')).map(([id, s]) => {
    const a = s.attributes, src = a.source && hass.states[a.source];
    return {id, name: a.friendly_name || id, state: s.state, lat: a.latitude ?? null, lon: a.longitude ?? null, accuracy: a.gps_accuracy ?? null, since: s.last_changed, picture: a.entity_picture || null,
      battery: src?.attributes?.battery_level ?? null, trail: a.latitude != null ? [[a.latitude, a.longitude]] : []};
  });
  const trackers = trackersFrom(hass.states);
  const zones = Object.entries(hass.states).filter(([id]) => id.startsWith('zone.')).map(([id, s]) => ({id, name: s.attributes.friendly_name, lat: s.attributes.latitude, lon: s.attributes.longitude, radius: s.attributes.radius, icon: s.attributes.icon}));
  // which area every entity belongs to (entity's own area, else its device's)
  const areas = {}, remotes = {};       // remotes: media player -> {remote entity on the same device, integration}, for the TV remote buttons
  try {
    const [ents, devs, ars] = await Promise.all([haWS({type: 'config/entity_registry/list'}), haWS({type: 'config/device_registry/list'}), haWS({type: 'config/area_registry/list'})]);
    const areaName = Object.fromEntries(ars.map(a => [a.area_id, a.name])), devArea = Object.fromEntries(devs.map(d => [d.id, d.area_id]));
    for (const e of ents) { const a = e.area_id || devArea[e.device_id]; if (a) areas[e.entity_id] = areaName[a]; }
    for (const e of ents) if (e.entity_id.startsWith('media_player.') && e.device_id) {
      const r = ents.find(x => x.device_id === e.device_id && x.entity_id.startsWith('remote.') && x.platform === e.platform);
      if (r) remotes[e.entity_id] = {remote: r.entity_id, platform: r.platform};
    }
  } catch (e) { console.warn('House 3D: could not read the area list', e); }
  const snapshot = {states, people, zones, trackers, areas, remotes, taken: new Date().toLocaleTimeString('en-US'), forecast: {hourly: [], daily: []}, calendars: [], users: [], history: {}, wx: {hours: [], days: []},
    energy: {prefs: null, hours: {}, days: {}, power: {}}, weatherDash: {views: []}, smokerDash: {views: []}};
  snapshot.users = [{name: hass.user.name, admin: hass.user.is_admin}];       // the HA login decides who may use Edit
  await haForecast(snapshot);
  await haCalendars(snapshot);
  // the long-term figures (energy, weather and room statistics) take several seconds; the page opens without them and the pages that need them wait for this
  snapshot.loading = Promise.all([haEnergy(snapshot), haWeatherStats(snapshot)]).then(() => haHistory(snapshot)).catch(() => {}).finally(() => { snapshot.loading = null; if (typeof changed === 'function') changed(); });
  return snapshot;
}
async function haForecast(snapshot) {
  const id = CONFIG.weatherEntity;
  if (!HA.hass.states[id]) return;
  for (const [key, type] of [['daily', 'daily'], ['hourly', 'hourly']]) {
    try {
      const r = await haWS({type: 'execute_script', sequence: [{action: 'weather.get_forecasts', target: {entity_id: id}, data: {type}, response_variable: 'f'}, {stop: 'done', response_variable: 'f'}]});
      snapshot.forecast[key] = r.response?.[id]?.forecast || [];
    } catch { /* this weather entity has no such forecast */ }
  }
}

// ---------------- the pages that need long-term figures: each piece fills its part of the snapshot and fails alone ----------------
const iso = d => d.toISOString().replace(/\.\d+Z$/, 'Z');
const statsFor = (ids, from, period, types = ['mean', 'min', 'max', 'change']) => ids.length
  // units: some meters count in Wh and others in kWh; ask Home Assistant for everything in kWh and W so the figures add up
  ? haWS({type: 'recorder/statistics_during_period', start_time: iso(from), statistic_ids: ids, period, types, units: {energy: 'kWh', power: 'W'}}) : Promise.resolve({});
async function haCalendars(snapshot) {
  try {
    const from = new Date(Date.now() - 45 * 864e5), to = new Date(Date.now() + 100 * 864e5);
    const cals = await HA.hass.callApi('GET', 'calendars');
    snapshot.calendars = await Promise.all(cals.map(async c => {
      const events = await HA.hass.callApi('GET', `calendars/${c.entity_id}?start=${iso(from)}&end=${iso(to)}`).catch(() => []);
      return {id: c.entity_id, name: c.name, events: events.filter(e => e.summary).map(e => ({title: e.summary, start: e.start.dateTime || e.start.date, end: e.end.dateTime || e.end.date,
        allDay: !!e.start.date, where: e.location, notes: e.description}))};
    }));
  } catch (e) { console.warn('House 3D: calendars unavailable', e); }
}
async function haEnergy(snapshot) {
  try {
    const prefs = await haWS({type: 'energy/get_prefs'});
    const sources = prefs.energy_sources || [], used = prefs.device_consumption || [];
    const ids = [...new Set([...sources.flatMap(s => [s.stat_energy_from, s.stat_energy_to]), ...used.map(u => u.stat_consumption)].filter(Boolean))];
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const day = n => new Date(midnight.getTime() - n * 864e5);
    const rates = [...new Set(sources.flatMap(s => [s.type === 'solar' ? s.stat_rate : null, s.power_config?.stat_rate_from, s.power_config?.stat_rate_to]).filter(Boolean))];
    const [hours, days, power, forecast] = await Promise.all([statsFor(ids, day(31), 'hour'), statsFor(ids, day(730), 'day'), statsFor(rates, midnight, '5minute', ['mean']),
      haWS({type: 'energy/solar_forecast'}).catch(() => null)]);
    snapshot.energy = {prefs, hours, days, power, forecast};
  } catch (e) { console.warn('House 3D: energy unavailable (not set up in Home Assistant?)', e); }
}
// the weather pages read the sensors named on the owner's weather dashboard (Setup > General > Weather Dashboard)
async function haDashboardConfig(path) {
  if (!path) return {views: []};
  try { return await haWS({type: 'lovelace/config', url_path: path}); } catch { return {views: []}; }
}
async function haWeatherStats(snapshot) {
  try {
    snapshot.weatherDash = await haDashboardConfig(CONFIG.weatherDashboard);
    snapshot.smokerDash = await haDashboardConfig(CONFIG.smokerDashboard);
    const text = JSON.stringify(snapshot.weatherDash);
    const ids = [...new Set((text.match(/\bsensor\.[a-z0-9_]+/g) || []).filter(id => (id.startsWith(CONFIG.weatherPrefix) || /avg|average|combined/.test(id)) && !/battery|_rssi/.test(id)))];
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const [hours, days] = await Promise.all([statsFor(ids, new Date(midnight - 31 * 864e5), 'hour'), statsFor(ids, new Date(midnight - 730 * 864e5), 'day')]);
    snapshot.wx = {hours, days};
  } catch (e) { console.warn('House 3D: weather statistics unavailable', e); }
}
// a day of readings for every sensor the weather and smoker dashboards mention (about 600 points each), a week of rain
async function haHistory(snapshot) {
  try {
    const text = JSON.stringify([snapshot.weatherDash, snapshot.smokerDash]);
    const ids = [...new Set((text.match(/\bsensor\.[a-z0-9_]+/g) || []).filter(id => !/emporiavue|energy/.test(id)))].filter(id => snapshot.states[id]);
    const pull = async (list, hours, suffix) => {
      if (!list.length) return;
      const r = await haWS({type: 'history/history_during_period', start_time: iso(new Date(Date.now() - hours * 36e5)), entity_ids: list, minimal_response: true, no_attributes: true, significant_changes_only: false});
      for (const [id, rows] of Object.entries(r)) {
        const gap = hours * 3600 * 1000 / 600; let last = 0; const points = [];
        for (const p of rows) { const t = (p.lu ?? p.lc ?? 0) * 1000, v = parseFloat(p.s); if (isNaN(v) || t - last < gap) continue; last = t; points.push([t, v]); }
        snapshot.history[id + suffix] = points;
      }
    };
    // a day of each thermostat's own temperature reading (an attribute, so these come with attributes), for the trend line on its card
    const pullClimate = async () => {
      const list = Object.keys(snapshot.states).filter(id => id.startsWith('climate.'));
      if (!list.length) return;
      const r = await haWS({type: 'history/history_during_period', start_time: iso(new Date(Date.now() - 24 * 36e5)), entity_ids: list, minimal_response: false, no_attributes: false, significant_changes_only: false});
      for (const [id, rows] of Object.entries(r)) {
        const gap = 24 * 3600 * 1000 / 300; let last = 0; const points = [];
        for (const p of rows) { const t = (p.lu ?? p.lc ?? 0) * 1000, v = parseFloat(p.a?.current_temperature); if (isNaN(v) || t - last < gap) continue; last = t; points.push([t, v]); }
        snapshot.history[id + '@temp'] = points;
      }
    };
    await Promise.all([pullClimate(), pull(ids, 24, ''), pull(snapshot.states[CONFIG.rainSensor] ? [CONFIG.rainSensor] : [], 168, '@168')]);
  } catch (e) { console.warn('House 3D: history unavailable', e); }
}

// every state HA reports flows in here: only entities that really changed are applied, then the screens redraw once
let haLast = {}, haQueued = false, haAt = 0;
function haSync() {
  const states = HA.hass.states;
  let any = false;
  for (const [id, s] of Object.entries(states)) {
    const key = s.last_updated + s.last_changed;
    if (haLast[id] === key) continue;
    haLast[id] = key; snap.states[id] = flat(s); any = true;
  }
  for (const id of Object.keys(snap.states)) if (!states[id]) { delete snap.states[id]; delete haLast[id]; any = true; }
  // the screens redraw at most once per redrawMs, however often Home Assistant reports (a power sensor can change every second)
  if (any && !haQueued) {
    haQueued = true;
    setTimeout(() => requestAnimationFrame(() => { haQueued = false; haAt = Date.now(); refreshPeople(); changed(); }), Math.max(0, haAt + (CONFIG.redrawMs ?? 600) - Date.now()));
  }
}
// phones, cars and other trackers that report a position, apart from the people they belong to (the Devices tab of the map)
function trackersFrom(states) {
  const owned = new Set(Object.values(states).filter(s => s.entity_id?.startsWith('person.')).flatMap(s => s.attributes.device_trackers || []));
  return Object.entries(states).filter(([id, s]) => id.startsWith('device_tracker.') && !owned.has(id) && s.attributes.latitude != null)
    .map(([id, s]) => ({id, name: s.attributes.friendly_name || id, state: s.state, lat: s.attributes.latitude, lon: s.attributes.longitude, since: s.last_changed, picture: s.attributes.entity_picture || null, icon: s.attributes.icon, battery: s.attributes.battery_level ?? null}));
}
function refreshPeople() {
  if (snap.trackers) snap.trackers = trackersFrom(HA.hass.states);
  for (const p of snap.people || []) {
    const s = HA.hass.states[p.id]; if (!s) continue;
    Object.assign(p, {picture: s.attributes.entity_picture || p.picture, state: s.state, lat: s.attributes.latitude ?? null, lon: s.attributes.longitude ?? null, since: s.last_changed});
  }
}
// the panel calls this each time Home Assistant hands it a new hass object
window.house3dHass = () => { if (HA && snap?.states && snap.people) haSync(); };       // not before the first snapshot is complete

// ---------------- controls: a change becomes a service call ----------------
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function haServiceFor(id, p) {
  const [domain] = id.split('.'), target = {entity_id: id}, s = S(id);
  const onOff = (data = {}) => p.state === 'off' ? [domain, 'turn_off', {}] : [domain, 'turn_on', data];
  switch (domain) {
    case 'light': {
      if (p.state === 'off') return ['light', 'turn_off', {}, target];
      const d = {};
      if (p.brightness != null) d.brightness = Math.max(1, Math.min(255, Math.round(p.brightness)));
      if (p.picked) d.rgb_color = hexRgb(p.picked);
      if (p.effect) d.effect = p.effect;
      if (p.color_temp_kelvin) d.color_temp_kelvin = p.color_temp_kelvin;
      return ['light', 'turn_on', d, target];
    }
    case 'fan':
      if (p.state === 'off' || p.percentage === 0) return ['fan', 'turn_off', {}, target];
      return ['fan', p.percentage != null ? 'set_percentage' : 'turn_on', p.percentage != null ? {percentage: p.percentage} : {}, target];
    case 'cover':
      if (p.current_position != null && p.current_position > 0 && p.current_position < 100) return ['cover', 'set_cover_position', {position: p.current_position}, target];
      return ['cover', p.state === 'open' || p.current_position === 100 ? 'open_cover' : 'close_cover', {}, target];
    case 'climate':
      if (p.state && p.state !== s.state) return ['climate', 'set_hvac_mode', {hvac_mode: p.state}, target];
      if (p.fan_mode) return ['climate', 'set_fan_mode', {fan_mode: p.fan_mode}, target];
      { const d = {}; for (const k of ['temperature', 'target_temp_low', 'target_temp_high']) if (p[k] != null) d[k] = p[k]; return ['climate', 'set_temperature', d, target]; }
    case 'alarm_control_panel': {                        // Alarmo or any alarm panel: the wanted state becomes the matching arm or disarm service, with the code when one was typed
      const d = p.code ? {code: String(p.code)} : {};
      const svc = {disarmed: 'alarm_disarm', armed_home: 'alarm_arm_home', armed_away: 'alarm_arm_away', armed_night: 'alarm_arm_night', armed_vacation: 'alarm_arm_vacation', triggered: 'alarm_trigger'}[p.state];
      if (svc) return ['alarm_control_panel', svc, d, target];
      break;
    }
    case 'media_player':
      if (p.volume_level != null) return ['media_player', 'volume_set', {volume_level: p.volume_level}, target];
      if (p.is_volume_muted != null) return ['media_player', 'volume_mute', {is_volume_muted: p.is_volume_muted}, target];
      if (p.play_app) return ['media_player', 'play_media', {media_content_type: 'app', media_content_id: p.play_app}, target];       // open an app by its package name (Android TV and Google TV boxes)
      if (p.source) return ['media_player', 'select_source', {source: p.source}, target];
      if (p.sound_mode) return ['media_player', 'select_sound_mode', {sound_mode: p.sound_mode}, target];
      return ['media_player', p.state === 'off' ? 'turn_off' : 'turn_on', {}, target];
    case 'input_select': case 'select': return [domain, 'select_option', {option: p.state}, target];
    case 'lock': return ['lock', p.state === 'locked' ? 'lock' : 'unlock', {}, target];
    case 'number': case 'input_number': return [domain, 'set_value', {value: +p.state}, target];
    default: { const [d, svc, data] = onOff(); return [d, svc, data, target]; }
  }
}
async function haSend(changes) {
  asking++; document.body.classList.add('asking');
  try {
    await Promise.all(changes.map(({id, patch}) => { const [d, svc, data, target] = haServiceFor(id, patch); return haCall(d, svc, data, target); }));
  } catch (e) { console.error('House 3D: Home Assistant refused', e); if (typeof alertFromCode === 'function') alertFromCode('Home Assistant Refused That', String(e.message || e)); }
  finally { if (!--asking) document.body.classList.remove('asking'); }
}

// the registry the Edit panel's Bring In list and the plan builder read (the same shape the file ha_registry.json has)
async function haRegistry() {
  const [ents, devs, ars] = await Promise.all([haWS({type: 'config/entity_registry/list'}), haWS({type: 'config/device_registry/list'}), haWS({type: 'config/area_registry/list'})]);
  const states = {};
  for (const [id, s] of Object.entries(HA.hass.states)) states[id] = {state: s.state, name: s.attributes.friendly_name || id, class: s.attributes.device_class || null, unit: s.attributes.unit_of_measurement || null,
    members: Array.isArray(s.attributes.entity_id) ? s.attributes.entity_id : null};
  return {
    entities: ents.map(e => ({id: e.entity_id, platform: e.platform, device: e.device_id, area: e.area_id, category: e.entity_category, hidden: e.hidden_by, disabled: e.disabled_by})),
    devices: Object.fromEntries(devs.map(d => [d.id, {name: d.name_by_user || d.name, maker: d.manufacturer, model: d.model, area: d.area_id, disabled: d.disabled_by}])),
    areas: Object.fromEntries(ars.map(a => [a.area_id, a.name])), states};
}

// ---------------- storage: layout.json and devices.json live in Home Assistant ----------------
// asking for the file returns what is saved there; the first time (nothing saved yet) the bundled copy is used
if (HA) {
  const realFetch = window.fetch.bind(window), NAMES = ['layout.json', 'devices.json'];
  const nameOf = url => NAMES.find(n => String(url).split('?')[0].endsWith(n));
  const json = (data, status = 200) => new Response(JSON.stringify(data), {status, headers: {'Content-Type': 'application/json'}});
  window.fetch = async (url, opts = {}) => {
    if (String(url).split('?')[0].endsWith('ha_registry.json')) return json(await haRegistry());
    const path = String(url).split('?')[0];
    if (path.endsWith('rebuild') && opts.method === 'POST') {
      try { const r = await haWS({type: 'house_3d/rebuild'}); return json({ok: true, output: `${r.devices} devices, ${r.placed} placed`}); }
      catch (e) { return json({ok: false, output: String(e.message || e)}, 500); }
    }
    if (path.endsWith('pins') && !opts.method) return json(await haWS({type: 'house_3d/pin_list'}).catch(() => []));
    if (path.endsWith('unlock')) { try { return json(await haWS({type: 'house_3d/pin_check', pin: JSON.parse(opts.body).pin})); } catch (e) { return new Response(null, {status: e.code === 'too_many' ? 429 : 403}); } }
    if (path.endsWith('pins') && opts.method === 'POST') {
      try { const d = JSON.parse(opts.body); await haWS({type: 'house_3d/pin_set', name: d.name, pin: d.pin ?? null}); return new Response(null, {status: 204}); }
      catch (e) { return new Response(null, {status: e.code === 'pin_taken' ? 409 : 400}); }
    }
    const name = nameOf(url);
    if (!name) return realFetch(url, opts);
    if ((opts.method || 'GET') === 'GET') {
      const saved = await haWS({type: 'house_3d/get', name}).catch(() => null);
      return saved?.data ? json(saved.data) : realFetch(url, opts);
    }
    try { await haWS({type: 'house_3d/set', name, data: JSON.parse(opts.body)}); return new Response(null, {status: 204}); }
    catch (e) { console.error(e); return new Response(null, {status: 403}); }
  };
}
