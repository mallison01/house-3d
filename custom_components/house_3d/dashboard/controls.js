// The thermostat dial and the remote controls. Mockup: they change the copy in the browser only.

// ---------------- thermostat: drag the dial or use the buttons ----------------
const MODE_NAMES = {off: 'Off', heat: 'Heat', cool: 'Cool', heat_cool: 'Auto', fan_only: 'Fan Only'};
const MODE_ICONS = {off: '⏻', heat: '🔥', cool: '❄️', heat_cool: '🔁', fan_only: '🌀'};
const HEAT = '#ff8a3d', COOL = '#3d9bff';

function climateControls(body, id, redraw) {
  const s = () => S(id), mode = s().state;
  const lo = s().min_temp ?? 50, hi = s().max_temp ?? 90;
  const keys = mode === 'heat_cool' ? ['target_temp_low', 'target_temp_high'] : mode === 'heat' || mode === 'cool' ? ['temperature'] : [];
  const tint = key => key === 'target_temp_low' || (key === 'temperature' && mode === 'heat') ? HEAT : COOL;
  const angle = t => -135 + (Math.min(hi, Math.max(lo, t)) - lo) / (hi - lo) * 270;      // degrees from straight up
  const point = (a, r = 82) => [100 + r * Math.sin(a * Math.PI / 180), 100 - r * Math.cos(a * Math.PI / 180)];
  const arc = (a0, a1) => { const [x0, y0] = point(a0), [x1, y1] = point(a1); return `M${x0} ${y0}A82 82 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };

  const dial = el('div', {className: 'dial'});
  let active = keys[0];
  const paint = () => {
    const now = s().current_temperature;
    let marks = `<path class="track" d="${arc(-135, 135)}"/>`;
    for (let i = 0; i <= 54; i++) {
      const a = -135 + i * 5, t = lo + i / 54 * (hi - lo);
      const lit = now != null && keys.find(k => tint(k) === HEAT ? t >= now && t <= s()[k] : t <= now && t >= s()[k]);
      const near = now != null && Math.abs(angle(now) - a) < 2.6;
      const [x0, y0] = point(a, near ? 60 : 64), [x1, y1] = point(a, 72);
      marks += `<line class="tick${near ? ' near' : ''}" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}"${lit ? ` style="stroke:${tint(lit)}"` : ''}/>`;
    }
    for (const key of keys) {
      const a = angle(s()[key]);
      const [from, to] = tint(key) === HEAT ? [-135, a] : [a, 135];
      if (to - from > 0.5) marks += `<path class="band" stroke="${tint(key)}" d="${arc(from, to)}"/>`;
    }
    if (now != null) { const [x, y] = point(angle(now)); marks += `<circle class="nowdot" cx="${x}" cy="${y}" r="4"/>`; }
    for (const key of keys) { const [x, y] = point(angle(s()[key])); marks += `<circle class="knob" cx="${x}" cy="${y}" r="${key === active ? 11 : 9}" stroke="${tint(key)}"/>`; }
    const targets = keys.map(k => `<tspan fill="${tint(k)}">${round(s()[k])}°</tspan>`).join('<tspan fill="#8c95a8" dx="4" dy="0"> · </tspan>');
    const action = !keys.length ? MODE_NAMES[mode] : now == null ? '' : mode === 'cool' && now > s().temperature ? 'Cooling' :
      mode === 'heat' && now < s().temperature ? 'Heating' : mode === 'heat_cool' && now < s().target_temp_low ? 'Heating' :
      mode === 'heat_cool' && now > s().target_temp_high ? 'Cooling' : 'Holding';
    dial.innerHTML = `<svg viewBox="0 0 200 178">${marks}<text class="action" x="100" y="68">${action}</text>
      <text class="target${keys.length > 1 ? ' two' : ''}" x="100" y="112">${targets || (now == null ? '–' : round(now) + '°')}</text>
      <text class="current" x="100" y="138">${now == null ? '' : 'Now ' + round(now) + '°'}</text></svg>`;
  };
  const set = (key, value) => {
    let v = Math.min(hi, Math.max(lo, Math.round(value)));
    if (key === 'target_temp_low') v = Math.min(v, s().target_temp_high - 2);
    if (key === 'target_temp_high') v = Math.max(v, s().target_temp_low + 2);
    if (v !== s()[key]) put(id, {[key]: v});
    paint();
  };
  const dragged = e => {
    const r = dial.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * 200 - 100, y = (e.clientY - r.top) / r.height * 178 - 100;
    return Math.atan2(x, -y) * 180 / Math.PI;
  };
  dial.onpointerdown = e => {
    if (!keys.length) return;
    const temp = a => lo + (Math.min(135, Math.max(-135, a)) + 135) / 270 * (hi - lo);
    const t = temp(dragged(e));
    active = keys.reduce((best, k) => Math.abs(s()[k] - t) < Math.abs(s()[best] - t) ? k : best);
    dial.setPointerCapture(e.pointerId);
    const move = m => set(active, temp(dragged(m)));
    move(e);
    dial.onpointermove = move;
    dial.onpointerup = dial.onpointercancel = () => dial.onpointermove = null;
  };
  paint();
  body.append(dial);
  // the last day of this thermostat's own reading, so a glance shows whether the house is warming or cooling
  const trend = (snap.history?.[id + '@temp'] || []);
  if (trend.length > 1) {
    const now = trend.at(-1)[1];
    body.append(el('div', {className: 'climtrend', style: `--c:${tempColor(now)}`},
      el('div', {className: 'trendhead'}, el('span', {textContent: 'Last 24 Hours'}), el('b', {textContent: range(trend)})),
      Object.assign(el('div', {className: 'trendline'}), {innerHTML: spark(trend)})));
  }

  const change = p => { put(id, p); redraw(); };
  const bump = by => () => set(active, s()[active] + by);
  if (keys.length) body.append(el('div', {className: 'bumps'}, button('−', bump(-1)),
    ...(keys.length > 1 ? [row(...keys.map(k => button(k === 'target_temp_low' ? 'Heat' : 'Cool', e => {
      active = k; paint(); [...e.target.parentElement.children].forEach(b => b.classList.toggle('on', b === e.target));
    }, k === active)))] : [el('span')]), button('+', bump(1))));
  body.append(el('div', {className: 'modes'}, ...(s().hvac_modes || []).map(m => el('button', {className: m === mode ? 'on' : '', onclick: () => {
    const p = {state: m};
    if (m === 'heat_cool') Object.assign(p, {target_temp_low: s().target_temp_low ?? 68, target_temp_high: s().target_temp_high ?? 74});
    else if (m !== 'off') p.temperature = s().temperature ?? (m === 'heat' ? 68 : 74);
    change(p);
  }}, el('i', {textContent: MODE_ICONS[m] || '•'}), el('span', {textContent: MODE_NAMES[m] || pretty(m)})))));
  if (s().fan_modes) body.append(row(el('span', {textContent: 'Fan'}), ...s().fan_modes.map(f => button(pretty(f), () => change({fan_mode: f}), f === s().fan_mode))));
}
const climateLine = id => {
  const s = S(id);
  const target = s.state === 'heat_cool' ? `${round(s.target_temp_low)}–${round(s.target_temp_high)}°` : s.state === 'off' ? '' : `${round(s.temperature)}°`;
  return `${s.current_temperature == null ? '–' : round(s.current_temperature) + '°'} · ${MODE_NAMES[s.state] || pretty(s.state)} ${target}`;
};

// ---------------- TV and receiver remotes ----------------

const player = m => m.players.find(id => S(id).state !== 'unavailable') || m.players[0];
const isOn = id => !['off', 'unavailable', 'standby', 'unknown'].includes(S(id).state);
const mediaFor = d => CONFIG.media.find(m => d.entities.some(e => m.players.includes(e) || (m.zones || []).includes(e)));

function volume(id) {
  const features = S(id).supported_features;
  if (features != null && !(features & 4)) {                  // a player that cannot be set to a level (many Android TV players): step buttons only, like its own remote
    const note = el('span', {className: 'volnote', textContent: 'Volume goes through the device (HDMI-CEC), a step at a time. Hold a button to keep going.'});
    const send = (svc, data = {}) => Promise.resolve().then(() => haCall('media_player', svc, data, {entity_id: id})).then(() => { note.textContent = 'Sent.'; }).catch(e => { note.textContent = 'Not accepted: ' + (e?.message || e); });
    const holdable = (label, svc) => { const b = button(label, () => {}, false, 'volstep'); let t = null, n = 0; const stop = () => { clearTimeout(t); t = null; };
      const go = () => { send(svc); t = setTimeout(go, n++ ? 160 : 450); };
      b.onpointerdown = e => { e.preventDefault(); n = 0; go(); }; ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, stop)); b.onclick = null; return b; };
    return el('div', {className: 'volume'}, holdable('🔉', 'volume_down'), holdable('🔊', 'volume_up'), button('🔇', () => send('volume_mute', {is_volume_muted: !S(id).is_volume_muted})), note);
  }
  const level = () => round((S(id).volume_level ?? 0.3) * 100);
  const out = el('span', {textContent: level() + '%'});
  const range = el('input', {type: 'range', min: 0, max: 100, value: level()});
  const show = () => { range.value = level(); out.textContent = level() + '%'; };
  range.oninput = () => { put(id, {volume_level: range.value / 100}); show(); };
  const step = by => () => { put(id, {volume_level: Math.min(1, Math.max(0, (S(id).volume_level ?? 0.3) + by))}); show(); };
  const mute = button('🔇', () => { put(id, {is_volume_muted: !S(id).is_volume_muted}); mute.classList.toggle('on'); }, S(id).is_volume_muted);
  return el('div', {className: 'volume'}, button('🔉', step(-0.03)), range, button('🔊', step(0.03)), mute, out);
}
// The remote buttons. Each goes to the TV's own remote entity when it has one (Android TV, Vizio), else to the media player itself.
const REMOTE_CODES = {androidtv_remote: {up: 'DPAD_UP', down: 'DPAD_DOWN', left: 'DPAD_LEFT', right: 'DPAD_RIGHT', ok: 'DPAD_CENTER', back: 'BACK', home: 'HOME', menu: 'MENU',
    playpause: 'MEDIA_PLAY_PAUSE', prev: 'MEDIA_PREVIOUS', next: 'MEDIA_NEXT', rew: 'MEDIA_REWIND', ff: 'MEDIA_FAST_FORWARD',
    ...Object.fromEntries('0123456789'.split('').map(n => [n, n])), chup: 'CHANNEL_UP', chdown: 'CHANNEL_DOWN', volup: 'VOLUME_UP', voldown: 'VOLUME_DOWN', mute: 'MUTE',
    guide: 'GUIDE', info: 'INFO', settings: 'SETTINGS', tv: 'TV', search: 'SEARCH', captions: 'CAPTIONS', del: 'DEL', enter: 'ENTER'},
  vizio: {up: 'UP', down: 'DOWN', left: 'LEFT', right: 'RIGHT', ok: 'OK', back: 'BACK', home: 'SMARTCAST', menu: 'MENU'}};
const KEY_NAMES = {Up: 'up', Down: 'down', Left: 'left', Right: 'right', Select: 'ok', Back: 'back', Home: 'home', Menu: 'menu', Previous: 'prev', Rewind: 'rew', 'Play / Pause': 'playpause', 'Fast Forward': 'ff', Next: 'next'};
const tagKey = (b, what) => { b.dataset.k = KEY_NAMES[what] || what; return b; };         // the key's name rides on the button so the stylesheet can color it
function remoteKey(id, sent) {
  return (text, what, cls = '') => tagKey(button(text, () => {
    const code = KEY_NAMES[what] || what;
    if (typeof HA === 'undefined' || !HA) return void (sent.textContent = 'Would send: ' + what);
    const r = snap.remotes?.[id], mapped = r && REMOTE_CODES[r.platform]?.[code];
    const service = {playpause: 'media_play_pause', prev: 'media_previous_track', next: 'media_next_track', volup: 'volume_up', voldown: 'volume_down'}[code];
    if (code === 'mute' && !mapped) haCall('media_player', 'volume_mute', {is_volume_muted: !S(id).is_volume_muted}, {entity_id: id});
    else if (service && !mapped) haCall('media_player', service, {}, {entity_id: id});
    else if (mapped) haCall('remote', 'send_command', {command: mapped}, {entity_id: r.remote});
    else return void (sent.textContent = `${what} is not available for this device.`);
    sent.textContent = 'Sent: ' + what;
  }, false, cls), what);
}
// What is playing, the way Home Assistant's own media dialog shows it: the picture, the title, who or what it is from, and a bar that moves
// What is really playing: the player itself, else a player of the same device that knows (the Emby or Plex player beside an Android TV box), the way Home Assistant's media card shows it
function playingSource(id) {
  const s = S(id);
  if (s.media_title || !isOn(id)) return id;
  const m = (CONFIG.media || []).find(x => [x.players, x.zones].flat().includes(id)), tokens = [m?.short, m?.name].filter(Boolean).flatMap(t => t.toLowerCase().split(/\s+/)).filter(t => t.length > 3 && !['room', 'living', 'garage', 'master', 'bedroom'].includes(t));
  const found = Object.keys(snap.states).find(k => k.startsWith('media_player.') && k !== id && ['playing', 'paused'].includes(S(k).state) && S(k).media_title && tokens.some(t => k.includes(t)));
  return found || id;
}
const APP_NAMES = {'com.mb.android': 'Emby', 'com.plexapp.android': 'Plex', 'com.google.android.youtube.tv': 'YouTube', 'com.netflix.ninja': 'Netflix', 'com.amazon.amazonvideo.livingroom': 'Prime Video', 'com.disney.disneyplus': 'Disney+', 'com.hulu.livingroomplus': 'Hulu', 'com.spotify.tv.android': 'Spotify'};
const appName = s => APP_NAMES[s.app_id] || APP_NAMES[s.app_name] || s.app_name || '';

// ---- Android Debug Bridge: the box's real list of installed apps, and opening one ----
// m.adb is the entity of Home Assistant's Android Debug Bridge integration for the same box (Setup > Media). Its adb_command service runs a command on the box
// and leaves the answer in the entity's adb_response attribute.
const adbRun = async (entity, command) => {
  if (!HA) return MOCK_ADB(command);
  const before = S(entity).adb_response;
  await haCall('androidtv', 'adb_command', {command}, {entity_id: entity});
  for (let i = 0; i < 24; i++) {                       // the answer arrives with the next state change of the entity
    await new Promise(r => setTimeout(r, 250));
    const now = S(entity).adb_response;
    if (now != null && (now !== before || i > 8)) return String(now);
  }
  return String(S(entity).adb_response ?? '');
};
const MOCK_ADB = command => /list packages/.test(command) ? ['com.netflix.ninja', 'com.plexapp.android', 'tv.emby.embyatv', 'com.google.android.youtube.tv', 'org.xbmc.kodi', 'com.example.mysterytv', 'com.nvidia.ota.helper'].map(p => 'package:' + p).join('\n') : '';
const adbPackages = out => [...new Set(String(out).split(/\r?\n/).map(l => l.trim().replace(/^package:/, '')).filter(p => /^[a-z][\w]*(\.[\w]+)+$/i.test(p)))].sort();
const adbAppName = pkg => APP_NAMES[pkg] || (({'tv.emby.embyatv': 'Emby', 'org.xbmc.kodi': 'Kodi', 'com.wbd.stream': 'Max', 'com.nvidia.tegrazone3': 'GeForce NOW'})[pkg]) || pkg.split('.').filter(x => !/^(com|org|net|tv|android|app|apps|ninja|tvapp|androidtv|livingroom)$/i.test(x)).pop()?.replace(/^./, c => c.toUpperCase()) || pkg;
const adbLaunchCommand = pkg => `monkey -p ${pkg} -c android.intent.category.LEANBACK_LAUNCHER 1 | grep -q 'Events injected: 1' || monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`;
function nowPlaying(id, screenHasArt) {
  const base = S(id), src = playingSource(id), s = src === id ? base : {...base, ...S(src)}, on = isOn(id), title = s.media_title || appName(base) || '', sub = [s.media_series_title || s.media_artist, s.media_season ? 'Season ' + s.media_season : '', s.media_album_name, appName(base) && s.media_title ? appName(base) : ''].filter(Boolean).join(' · ');
  const art = screenHasArt && s.entity_picture ? el('span', {className: 'npart'}) : s.entity_picture ? el('img', {className: 'npart', src: s.entity_picture, alt: ''}) : el('div', {className: 'npart none', textContent: '🎬'});
  const clock = v => { v = Math.max(0, Math.round(v || 0)); const h = Math.floor(v / 3600), m = Math.floor(v % 3600 / 60), x = v % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  const bar = el('div', {className: 'npbar'}, el('i')), times = el('small', {className: 'nptimes'});
  const tick = () => {
    if (!bar.isConnected) return;
    const dur = s.media_duration, base = s.media_position;
    if (!dur || base == null) { bar.hidden = times.hidden = true; return; }
    const at = Math.min(dur, base + (s.state === 'playing' && s.media_position_updated_at ? (Date.now() - new Date(s.media_position_updated_at)) / 1000 : 0));
    bar.hidden = times.hidden = false; bar.firstChild.style.width = (at / dur * 100).toFixed(1) + '%'; times.textContent = clock(at) + ' / ' + clock(dur);
    setTimeout(tick, 1000);
  };
  setTimeout(tick, 0);
  return el('div', {className: 'nowplaying' + (on ? '' : ' idle')}, art, el('div', {className: 'npinfo'}, el('b', {textContent: on ? (title || 'On') : 'Off'}), el('span', {textContent: on ? sub : ''}), el('small', {textContent: on && s.state !== 'idle' ? pretty(s.state) : ''}), bar, times));
}
// The whole remote on screen: every button the device understands (the rest are left off), a number pad, volume and channel, text entry
let remoteStyle = null;
function virtualRemote(body, m, redraw) {
  const id = player(m), s = S(id), on = isOn(id), r = snap.remotes?.[id], codes = REMOTE_CODES[r?.platform] || {};
  const sent = el('small', {className: 'sentnote'}), key = remoteKey(id, sent);
  const has = c => !!codes[c] || ['playpause', 'prev', 'next', 'volup', 'voldown', 'mute'].includes(c);
  const keys = (list) => list.filter(([, , c]) => has(c)).map(([t, w, c]) => key(t, w || c));
  const group = (cls, list) => { const k = keys(list); return k.length ? el('div', {className: 'vgroup ' + cls}, ...k) : null; };
  const power = button('⏻', () => { put(id, {state: on ? 'off' : 'on'}); redraw(); }, on, 'power');
  body.append(nowPlaying(id), el('div', {className: 'remotetop'}, power, el('span', {textContent: s.state === 'unavailable' ? 'Unavailable' : on ? 'On' : 'Off'})));
  if (m.remote) {
    const navs = group('vnav', [['▲', 'up', 'up'], ['◀', 'left', 'left'], ['OK', 'ok', 'ok'], ['▶', 'right', 'right'], ['▼', 'down', 'down']]);
    if (navs) { navs.className = 'ring'; navs.querySelectorAll('button').forEach((b, i) => b.classList.add(['up', 'left', 'ok', 'right', 'down'][i])); body.append(navs); }
    body.append(...[group('vrow', [['↩ Back', 'back', 'back'], ['⌂ Home', 'home', 'home'], ['☰ Menu', 'menu', 'menu']]),
      group('vrow', [['Guide', 'guide', 'guide'], ['Info', 'info', 'info'], ['Settings', 'settings', 'settings'], ['Live TV', 'tv', 'tv'], ['Search', 'search', 'search']])].filter(Boolean));
  }
  body.append(...[group('vrow', [['🔉', 'voldown', 'voldown'], ['🔇', 'mute', 'mute'], ['🔊', 'volup', 'volup']]),
    group('vrow', [['CH ▲', 'chup', 'chup'], ['CH ▼', 'chdown', 'chdown']]),
    group('vrow', [['⏮', 'prev', 'prev'], ['⏪', 'rew', 'rew'], ['⏯', 'playpause', 'playpause'], ['⏩', 'ff', 'ff'], ['⏭', 'next', 'next']])].filter(Boolean));
  if (has('0')) body.append(el('div', {className: 'numpad'}, ...[...'123456789'].map(n => key(n, n)), key('⌫', 'del', 'del'), key('0', '0', '0'), key('⏎', 'enter', 'enter')));
  if (r?.platform === 'androidtv_remote') {
    const box = el('input', {className: 'typebox', placeholder: 'Type text to send to the screen', autocomplete: 'off'});
    // the TV takes key presses, not text, so each letter is sent as its own key (lowercase, which is what search boxes want)
    const KEYS = {' ': 'SPACE', '.': 'PERIOD', ',': 'COMMA', '-': 'MINUS', "'": 'APOSTROPHE', '/': 'SLASH', '@': 'AT', ';': 'SEMICOLON', '=': 'EQUALS', '+': 'PLUS', '*': 'STAR', '#': 'POUND'};
    const send = () => {
      const list = [...box.value].map(c => /[a-z]/i.test(c) ? c.toUpperCase() : /[0-9]/.test(c) ? c : KEYS[c]).filter(Boolean);
      if (!list.length) return;
      haCall('remote', 'send_command', {command: list, delay_secs: 0.08}, {entity_id: r.remote}); sent.textContent = 'Typed: ' + box.value; box.value = '';
    };
    box.onkeydown = e => { if (e.key === 'Enter') send(); };
    body.append(el('div', {className: 'typerow'}, box, button('Send', send)));
  }
  body.append(sent);
}
// switches a media panel between the short remote and the whole one; the choice is kept
function remoteSwitch(redraw) {
  remoteStyle ??= localStorage.getItem('h3d.remoteStyle') || CONFIG.mediaRemoteStyle || 'compact';
  const set = v => { remoteStyle = v; localStorage.setItem('h3d.remoteStyle', v); redraw(); };
  return row(button('Short Remote', () => set('compact'), remoteStyle === 'compact'), button('Virtual Remote', () => set('virtual'), remoteStyle === 'virtual'));
}
const useVirtual = () => (remoteStyle ??= localStorage.getItem('h3d.remoteStyle') || CONFIG.mediaRemoteStyle || 'compact') === 'virtual';
function mediaControls(body, m, redraw) {
  if (m.remote || m.name) body.append(remoteSwitch(redraw));
  if (useVirtual()) { virtualRemote(body, m, redraw); return; }

  const id = player(m), s = S(id), on = isOn(id);
  const sent = el('small', {textContent: s.state === 'unavailable' ? 'Not responding right now (probably off).' : on ? (s.media_title || s.app_name || '') : ''});
  const key = remoteKey(id, sent);
  const power = button('⏻', () => { put(id, {state: on ? 'off' : 'on'}); redraw(); }, on, 'power');
  body.append(el('div', {className: 'remotetop'}, power, el('span', {textContent: s.state === 'unavailable' ? 'Unavailable' : on ? 'On' : 'Off'})));
  if (m.remote) body.append(
    el('div', {className: 'ring'}, key('▲', 'Up', 'up'), key('◀', 'Left', 'left'), key('OK', 'Select', 'ok'), key('▶', 'Right', 'right'), key('▼', 'Down', 'down')),
    row(key('↩ Back', 'Back'), key('⌂ Home', 'Home'), key('☰ Menu', 'Menu')));
  body.append(volume(id), row(key('⏮', 'Previous'), key('⏪', 'Rewind'), key('⏯', 'Play / Pause'), key('⏩', 'Fast Forward'), key('⏭', 'Next')));
  const picks = (title, k, list) => body.append(el('span', {textContent: title}), el('div', {className: 'sources'},
    ...list.map(v => button(v.split(' ···')[0], () => { put(id, {[k]: v}); redraw(); }, v === s[k]))));
  if (s.source_list) picks(m.remote ? 'Inputs and Apps' : 'Input', 'source', s.source_list);
  if (s.sound_mode_list) {
    const select = el('select', {}, ...s.sound_mode_list.map(v => el('option', {value: v, textContent: v.split(' ···')[0], selected: v === s.sound_mode})));
    select.onchange = () => put(id, {sound_mode: select.value});
    body.append(el('label', {className: 'pick'}, el('span', {textContent: 'Sound'}), select));
  }
  for (const [i, zone] of (m.zones || []).entries()) {
    const zon = isOn(zone);
    body.append(row(el('span', {textContent: `Zone ${i + 2}`}), button('On', () => { put(zone, {state: 'on'}); redraw(); }, zon), button('Off', () => { put(zone, {state: 'off'}); redraw(); }, !zon)));
    if (zon) body.append(volume(zone));
  }
  body.append(sent);
}
// one card for several devices in a room, with a tab for each
function mediaCard(x, y, where) {
  const list = CONFIG.media.filter(m => m.where === where);
  card(x, y, where + ' Remote', (body, redraw) => {
    const m = list.find(m => m.name === body.dataset.tab) || list[0];
    if (list.length > 1) body.append(row(...list.map(o => button(o.short, () => { body.dataset.tab = o.name; redraw(); }, o === m))));
    mediaControls(body, m, redraw);
  });
}
