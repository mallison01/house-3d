// The Climate and Media screens and the small readings in the side column.
const SKY = {sunny: '☀️', 'clear-night': '🌙', partlycloudy: '⛅', cloudy: '☁️', fog: '🌫️', rainy: '🌧️', pouring: '🌧️',
  lightning: '🌩️', 'lightning-rainy': '⛈️', snowy: '🌨️', 'snowy-rainy': '🌨️', windy: '💨', 'windy-variant': '💨', hail: '🌨️', exceptional: '⚠️'};
const SKY_NAME = {partlycloudy: 'Partly Cloudy', 'clear-night': 'Clear', 'lightning-rainy': 'Thunderstorms', 'snowy-rainy': 'Sleet', 'windy-variant': 'Windy'};
const skyName = c => SKY_NAME[c] || pretty(c);
const weekday = d => new Date(d).toLocaleDateString('en-US', {weekday: 'short'});
const gw = name => CONFIG.weatherPrefix + name;
const show = (id, digits = 0) => { const s = S(id); return isNaN(s.state) ? pretty(s.state) : (+s.state).toFixed(digits) + (s.unit_of_measurement ? (s.unit_of_measurement.startsWith('°') ? '°' : ' ' + s.unit_of_measurement) : ''); };
const box = (cls, ...children) => el('div', {className: 'panel ' + cls}, ...children);

// ---------------- climate: both thermostats and every room's temperature on the house ----------------
const ACTIONS = {cooling: ['❄️ Cooling', COOL], heating: ['🔥 Heating', HEAT], fan: ['🌀 Fan Running', '#3ccfb0'], idle: ['✓ Idle', '#5d6679'], off: ['⏻ Off', '#5d6679']};

// the weather outside, next to the thermostats; tap for the full forecast
function outsideStrip() {
  const sky = S(CONFIG.weatherEntity).state, temp = +S(gw('outdoor_temperature')).state;
  const fact = (name, value) => el('span', {className: 'fact'}, el('b', {textContent: value}), name);
  const strip = el('button', {className: 'outstrip', onclick: () => sheet('Forecast', forecastCard()).classList.add('wide')},
    el('div', {className: 'outnow'}, el('i', {textContent: SKY[sky] || ''}), el('b', {textContent: round(temp) + '°'}),
      el('span', {}, 'Outside', el('small', {textContent: `${skyName(sky)} · feels ${round(S(gw('feels_like_temperature')).state)}°`}))),
    el('div', {className: 'outfacts'}, fact('Humidity', show(gw('humidity'))), fact('Wind', show(gw('wind_speed'))), fact('Rain Today', show(gw('daily_rain_piezo'), 2))),
    el('div', {className: 'outdays'}, ...snap.forecast.daily.slice(0, 5).map(d => el('span', {}, el('small', {textContent: weekday(d.datetime)}),
      el('i', {textContent: SKY[d.condition] || ''}), el('b', {textContent: round(d.temperature) + '°'}), el('em', {textContent: d.templow == null ? '' : round(d.templow) + '°'})))));
  strip.style.setProperty('--c', tempColor(temp));
  return strip;
}

async function climatePage(page) {
  const thermostat = ([name, id, tempId, humidityId]) => {
    const holder = el('div', {className: 'thermo'});
    const draw = () => {
      const s = S(id), [action, color] = ACTIONS[s.state === 'off' ? 'off' : s.hvac_action] || ACTIONS.idle;
      holder.style.setProperty('--c', s.state === 'off' ? '#5d6679' : color === '#5d6679' ? (s.state === 'heat' ? HEAT : COOL) : color);
      const body = el('div', {className: 'popbody'});
      const fill = () => { body.replaceChildren(); climateControls(body, id, draw); };
      fill();
      const art = el('div', {className: 'trend'});
      art.innerHTML = spark(history_(tempId));
      holder.replaceChildren(
        el('div', {className: 'thermohead'}, el('h3', {textContent: name}), el('span', {textContent: action})),
        body,
        el('div', {className: 'thermofoot'}, el('span', {}, el('b', {textContent: show(humidityId)}), 'Humidity'),
          el('span', {}, el('b', {textContent: range(history_(tempId)) || '–'}), 'Today')),
        art);
    };
    draw();
    return holder;
  };

  const info_ = await (await fetch('img/plan_house.json')).json();
  const map = el('div', {className: 'tempmap'});
  const root = svg('svg', {viewBox: '140 205 1110 915'});
  map.append(root);
  svg('image', {href: 'img/plan_house.png', x: info_.x0, y: info_.y0, width: info_.w, height: info_.h, preserveAspectRatio: 'none'}, root);
  const rooms = CONFIG.roomTemps.filter(r => !isNaN(S(r[1]).state));
  let only = null;
  const chart = el('div');
  const drawChart = () => chart.replaceChildren(lineChart(only ? `${only[0]}, 24 hours` : 'Every Room, 24 hours',
    (only ? [only, ['Outside', gw('outdoor_temperature')]] : rooms).map(r => ({name: r[0], points: history_(r[1])})), '°F', {height: 150}));
  for (const r of rooms) {
    const [name, id, x, y] = r, value = +S(id).state, color = tempColor(value);
    const glow = svg('radialGradient', {id: 'glow-' + x + '-' + y}, root);
    svg('stop', {offset: 0, 'stop-color': color, 'stop-opacity': 0.75}, glow);
    svg('stop', {offset: 1, 'stop-color': color, 'stop-opacity': 0}, glow);
    svg('circle', {cx: x, cy: y, r: 150, fill: `url(#glow-${x}-${y})`, 'pointer-events': 'none'}, root);
    const g = svg('g', {class: 'temp'}, root);
    const humId = r[4] || id.replace(/_current_temperature$/, '_current_humidity').replace(/_temperature$/, '_humidity'), hum = +S(humId).state;       // the room's own humidity sensor: named in Setup, else the matching sensor of the same device
    const withHum = S(humId).state != null && !isNaN(hum) && humId !== id;
    svg('rect', {x: x - 68, y: y - (withHum ? 50 : 36), width: 136, height: withHum ? 100 : 72, rx: 18, stroke: color}, g);
    svg('text', {x, y: y + (withHum ? -10 : 4), class: 'v'}, g).textContent = round(value) + '°';
    svg('text', {x, y: y + (withHum ? 14 : 26), class: 'n'}, g).textContent = name;
    if (withHum) svg('text', {x, y: y + 38, class: 'h'}, g).textContent = '💧 ' + round(hum) + '%';
    g.onclick = () => { only = only === r ? null : r; drawChart(); };
  }
  drawChart();
  const sorted = [...rooms].sort((a, b) => +S(a[1]).state - +S(b[1]).state);
  const summary = sorted.length ? `Coolest: ${sorted[0][0]} ${round(S(sorted[0][1]).state)}° · Warmest: ${sorted.at(-1)[0]} ${round(S(sorted.at(-1)[1]).state)}°` : '';
  page.replaceChildren(el('div', {className: 'climatepage'}, ...CONFIG.climates.map(thermostat), outsideStrip(),
    box('around', el('div', {className: 'thermohead'}, el('h3', {textContent: 'Around the House'}), el('small', {textContent: summary})), map, chart)));
}

// ---------------- media: pick a device, get its screen, remote and apps ----------------
const APPS = [[/youtube/i, '▶️', '#e0312f'], [/netflix/i, '🎬', '#b20710'], [/plex/i, '🍿', '#cc8a00'], [/prime|amazon/i, '📦', '#1593d6'], [/disney/i, '✨', '#1b3f9c'],
  [/hulu/i, '📗', '#12a05c'], [/spotify|music|pandora|tidal/i, '🎵', '#17913f'], [/game|xbox|play|steam/i, '🎮', '#6a3fc4'], [/hdmi|video|comp|av/i, '🔌', '#39506f'],
  [/^tv$|antenna|live|channel/i, '📺', '#2f6f8f'], [/dvd|bd|blu/i, '💿', '#5a5f70'], [/phono|cd|tuner|fm|am|radio/i, '📻', '#8a5a2b'], [/strm|net|bluetooth|usb/i, '📡', '#2b6a8a']];
// app logos, drawn small as pictures (the box gives only a name and a package): known services get their mark, anything else a colored letter tile
const appLogo = (inner, bg) => `<svg class="applogo" viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill="${bg}"/>${inner}</svg>`;
const APP_LOGOS = [
  [/youtube.?music/i, () => appLogo('<circle cx="24" cy="24" r="14" fill="none" stroke="#fff" stroke-width="2.5"/><path d="M20 16l13 8-13 8z" fill="#fff"/>', '#c4302b')],
  [/youtube/i, () => appLogo('<rect x="6" y="12" width="36" height="24" rx="7" fill="#ff0000"/><path d="M20 17l12 7-12 7z" fill="#fff"/>', '#fff')],
  [/emby/i, () => appLogo('<path d="M12 8l16 16-16 16 6 0 16-16-16-16z" fill="#52b54b"/><path d="M22 14l10 10-10 10-4-4 6-6-6-6z" fill="#7fd878" opacity=".9"/>', '#1d2024')],
  [/netflix/i, () => appLogo('<path d="M15 9h5l8 19V9h5v30h-5l-8-19v19h-5z" fill="#e50914"/>', '#0b0b0b')],
  [/plex/i, () => appLogo('<path d="M15 8h9l9 16-9 16h-9l9-16z" fill="#e5a00d"/>', '#1f2326')],
  [/kodi/i, () => appLogo('<path d="M24 5l8 8v10l-8 8-8-8V13z" fill="#17b2e7"/><path d="M33 24l7 7-7 7-8-8z M15 24l-7 7 7 7 8-8z" fill="#0f84ab"/><path d="M24 31l5 5-5 6-5-6z" fill="#17b2e7"/>', '#1a1d22')],
  [/spotify/i, () => appLogo('<circle cx="24" cy="24" r="16" fill="#1ed760"/><path d="M15 20c6-2 13-1.5 18 1.5M16 26c5-1.5 11-1 15 1.5M17 31.5c4-1 8-.7 12 1.2" fill="none" stroke="#0b0b0b" stroke-width="3" stroke-linecap="round"/>', '#121212')],
  [/prime|amazon/i, () => appLogo('<text x="24" y="25" text-anchor="middle" font-size="15" font-weight="800" fill="#fff" font-family="sans-serif">prime</text><path d="M12 32c8 5 17 5 24 0" fill="none" stroke="#00a8e1" stroke-width="3" stroke-linecap="round"/>', '#0f171e')],
  [/disney/i, () => appLogo('<text x="24" y="30" text-anchor="middle" font-size="17" font-weight="800" fill="#fff" font-family="serif">D+</text>', '#113ccf')],
  [/hulu/i, () => appLogo('<text x="24" y="30" text-anchor="middle" font-size="16" font-weight="800" fill="#1ce783" font-family="sans-serif">hulu</text>', '#0b0c0f')],
  [/paramount/i, () => appLogo('<path d="M6 36L24 10l18 26z" fill="#0064ff"/><circle cx="24" cy="14" r="2.5" fill="#fff"/>', '#0b1a33')],
  [/^max$|hbo/i, () => appLogo('<text x="24" y="30" text-anchor="middle" font-size="16" font-weight="800" fill="#fff" font-family="sans-serif">max</text>', '#002be7')],
  [/sling/i, () => appLogo('<text x="24" y="31" text-anchor="middle" font-size="20" font-weight="800" fill="#3aa0ff" font-family="sans-serif">S</text>', '#0b1020')],
  [/steam/i, () => appLogo('<circle cx="24" cy="24" r="14" fill="#c7d5e0"/><circle cx="29" cy="20" r="4.5" fill="#171a21"/><circle cx="20" cy="29" r="3" fill="#171a21"/>', '#171a21')],
  [/unifi|protect/i, () => appLogo('<circle cx="24" cy="24" r="12" fill="none" stroke="#2bb3ff" stroke-width="3"/><circle cx="24" cy="24" r="4" fill="#2bb3ff"/>', '#0b1722')],
  [/download/i, () => appLogo('<path d="M24 9v20m-9-8l9 9 9-9M12 38h24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>', '#2f7d32')],
  [/speed/i, () => appLogo('<path d="M10 32a14 14 0 1128 0" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M24 32l7-11" stroke="#ffb020" stroke-width="3.5" stroke-linecap="round"/>', '#2b3a55')],
  [/play games|games/i, () => appLogo('<rect x="9" y="17" width="30" height="16" rx="8" fill="#fff"/><path d="M17 21v8m-4-4h8" stroke="#2a8f4a" stroke-width="2.5"/><circle cx="30" cy="23" r="1.8" fill="#2a8f4a"/><circle cx="34" cy="27" r="1.8" fill="#2a8f4a"/>', '#2a8f4a')],
  [/movies|google tv|videos/i, () => appLogo('<rect x="8" y="12" width="32" height="24" rx="4" fill="none" stroke="#fff" stroke-width="3"/><path d="M21 18l9 6-9 6z" fill="#fff"/>', '#c4302b')],
  [/imdb/i, () => appLogo('<text x="24" y="29" text-anchor="middle" font-size="14" font-weight="900" fill="#000" font-family="sans-serif">IMDb</text>', '#f5c518')]];
const LETTER_COLORS = ['#2f6f8f', '#7a4fb0', '#b0653a', '#3a8a5a', '#a83a5a', '#4a62b8', '#8a7a2a'];
const appIconHtml = name => {
  const hit = APP_LOGOS.find(([t]) => t.test(name));
  if (hit) return hit[1]();
  const hue = LETTER_COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % LETTER_COLORS.length];
  return appLogo(`<text x="24" y="32" text-anchor="middle" font-size="24" font-weight="700" fill="#fff" font-family="sans-serif">${clean(name.trim()[0] || '?').toUpperCase()}</text>`, hue);
};
const appLook = name => APPS.find(([test]) => test.test(name)) || [null, '▫️', '#3a4254'];
const ART = {};
let mediaPick = (() => { try { return localStorage.getItem('house3d.mediaPick') || 'Living Room TV'; } catch { return 'Living Room TV'; } })();      // the device last used stays picked, even after a restart
const pickMedia = name => { mediaPick = name; try { localStorage.setItem('house3d.mediaPick', name); } catch {} };

// what a device looks like, drawn small, for when its screen is dark: a TV on its stand, or a streaming box (m.type: 'tv' or 'streamer'; guessed from the name when not set)
const deviceType = m => m.type || (/shield|stream|cast|roku|apple|fire|box/i.test(m.name) ? 'streamer' : 'tv');
function deviceArt(m) {
  if (deviceType(m) === 'streamer') return '<svg class="devart" viewBox="0 0 160 90"><defs><linearGradient id="sbx" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4150"/><stop offset="1" stop-color="#15181f"/></linearGradient></defs><rect x="22" y="34" width="116" height="26" rx="6" fill="url(#sbx)" stroke="#5a6478" stroke-width="1.5"/><rect x="30" y="44" width="30" height="3" rx="1.5" fill="#76b900"/><circle cx="124" cy="47" r="3" fill="#2a3040" stroke="#5a6478"/><ellipse cx="80" cy="68" rx="52" ry="4" fill="#0006"/></svg>';
  return '<svg class="devart" viewBox="0 0 160 90"><defs><linearGradient id="tvs" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b212c"/><stop offset=".55" stop-color="#0b0e14"/><stop offset="1" stop-color="#171c26"/></linearGradient></defs><rect x="14" y="8" width="132" height="64" rx="4" fill="#07090d" stroke="#5a6478" stroke-width="2"/><rect x="18" y="12" width="124" height="56" rx="2" fill="url(#tvs)"/><path d="M18 12h46l-30 56H18z" fill="#fff" opacity=".04"/><rect x="72" y="72" width="16" height="8" fill="#3a4150"/><rect x="48" y="80" width="64" height="4" rx="2" fill="#4a5366"/></svg>';
}
function screenArt(m) {
  const id = player(m), s = S(id), on = isOn(id);
  const src = playingSource(id), p = src === id ? s : {...s, ...S(src)}, picture = on && !m.zones && p.entity_picture;
  const playing = p.media_title || appName(s) || s.source;
  const art = el('div', {className: 'screen' + (on ? ' on' : '') + (m.zones ? ' receiver' : '') + (picture ? ' hasart' : '')});
  if (picture) art.style.backgroundImage = `url(${JSON.stringify(picture)})`;
  art.style.setProperty('--c', on ? appLook(playing || '')[2] : '#232936');
  if (m.zones) art.innerHTML = `<div class="lcd"><b>${on ? clean(String(s.source || 'On').split(' ···')[0]) : 'STANDBY'}</b><span>${on ? clean(String(s.sound_mode || '').split(' ···')[0]) + ' · VOL ' + round((s.volume_level ?? 0.3) * 100) : ''}</span></div><i class="knob3"></i>`;
  else if (on) art.innerHTML = `<div><b>${clean(playing || 'On')}</b><span>${pretty(s.state)}</span></div>`;
  else art.innerHTML = `${deviceArt(m)}<small class="offnote">${s.state === 'unavailable' ? 'Not responding' : 'Off'}</small>`;       // off: a drawing of the device itself, not a blank screen
  return art;
}

function mediaPage(page) {
  let find = '', loading = false;
  const draw = () => {
    const m = CONFIG.media.find(x => x.name === mediaPick) || CONFIG.media[0], id = player(m), s = S(id), on = isOn(id);
    const strip = el('div', {className: 'devices'}, ...CONFIG.media.map(d => el('button', {className: d === m ? 'sel' : '', onclick: () => { pickMedia(d.name); find = ''; draw(); }},
      screenArt(d), el('b', {textContent: d.name}), el('small', {textContent: `${d.where} · ${isOn(player(d)) ? 'On' : S(player(d)).state === 'unavailable' ? 'Unavailable' : 'Off'}`}))));
    const sent = el('small', {textContent: s.state === 'unavailable' ? 'Not responding right now (probably off).' : ''});
    const key = remoteKey(id, sent);
    const power_ = button('⏻  ' + (on ? 'Turn Off' : 'Turn On'), () => { put(id, {state: on ? 'off' : 'on'}); draw(); }, on, 'powerbig');
    const virtual = useVirtual();
    const left = box('now', screenArt(m), power_, nowPlaying(id, true), el('span', {textContent: 'Volume'}), volume(id), sent);
    const middle = virtual ? box('remote popbody', remoteSwitch(draw)) : box('remote popbody', remoteSwitch(draw),
      ...(m.remote ? [el('div', {className: 'ring'}, key('▲', 'Up', 'up'), key('◀', 'Left', 'left'), key('OK', 'Select', 'ok'), key('▶', 'Right', 'right'), key('▼', 'Down', 'down')),
        row(key('↩ Back', 'Back'), key('⌂ Home', 'Home'), key('☰ Menu', 'Menu'))] : []),
      row(key('⏮', 'Previous'), key('⏪', 'Rewind'), key('⏯', 'Play / Pause'), key('⏩', 'Fast Forward'), key('⏭', 'Next')));
    if (virtual) { const inner = el('div', {className: 'vwrap'}); virtualRemote(inner, m, draw); inner.querySelector('.nowplaying')?.remove(); inner.querySelector('.remotetop')?.remove(); middle.append(inner); }
    if (m.zones) {
      for (const [i, zone] of m.zones.entries()) {
        const zon = isOn(zone);
        middle.append(row(el('span', {textContent: `Zone ${i + 2}`}), button('On', () => { put(zone, {state: 'on'}); draw(); }, zon), button('Off', () => { put(zone, {state: 'off'}); draw(); }, !zon)));
        if (zon) middle.append(volume(zone));
      }
      if (s.sound_mode_list) middle.append(el('span', {textContent: 'Sound'}), el('div', {className: 'sources'},
        ...s.sound_mode_list.map(v => button(v.split(' ···')[0], () => { put(id, {sound_mode: v}); draw(); }, v === s.sound_mode))));
    }
    const apps = el('div', {className: 'apps'});
    const list = s.source_list || [];
    const launch = list.length ? [] : (CONFIG.mediaApps?.[m.name] || []);          // no input list: the apps set up in Setup > Media are opened by their package name
    const entries = list.length ? list.map(v => [v, v]) : launch.map(([name, pkg]) => [name, pkg]);
    const fill = () => apps.replaceChildren(...entries.filter(([v]) => v.toLowerCase().includes(find.toLowerCase())).slice(0, 60).map(([v, run]) => {
      const name = v.split(' ···')[0], [, icon, color] = appLook(name);
      const b = el('button', {className: list.length && v === s.source ? 'sel' : '', title: name, onclick: () => { if (!list.length && m.adb) { adbRun(m.adb, adbLaunchCommand(run)); sent.textContent = 'Opening ' + name; } else put(id, list.length ? {source: run, state: 'on'} : {play_app: run, state: 'on'}); draw(); }},
        list.length ? el('i', {textContent: icon}) : el('i', {className: 'logo', innerHTML: appIconHtml(name)}), el('span', {textContent: name}));
      b.style.setProperty('--c', color);
      return b;
    }));
    fill();
    const search = el('input', {placeholder: `Search ${entries.length} inputs and apps`, value: find});
    search.oninput = () => { find = search.value; fill(); };
    const load = m.adb ? button(loading ? 'Reading Installed Apps…' : '⟳ Load Installed Apps', async () => {
      loading = true; draw();
      try {
        const found = adbPackages(await adbRun(m.adb, 'pm list packages -3')), old = new Map((CONFIG.mediaApps?.[m.name] || []).map(([n, p]) => [p, n]));       // names already chosen stay
        if (found.length) setConfig('mediaApps', {...(CONFIG.mediaApps || {}), [m.name]: found.map(p => [old.get(p) || adbAppName(p), p]).sort((a, b) => a[0].localeCompare(b[0]))});
        else sent.textContent = 'The box gave no list. Is Network debugging on, and is the entity right?';
      } catch (e) { sent.textContent = 'Could not read the apps: ' + (e.message || e); }
      loading = false; draw();
    }) : null;
    const right = box('applist', el('h3', {textContent: 'Inputs and Apps'}), load, entries.length > 12 ? search : null,
      entries.length ? apps : el('p', {textContent: 'This device does not offer a list. Use the remote, or in Setup > Media give it an Android Debug Bridge entity and load its apps.'}));
    page.replaceChildren(el('div', {className: 'mediapage'}, strip, el('div', {className: 'mediamain'}, left, middle, right)));
  };
  draw();
}

// ---------------- who is home ----------------
const whereText = p => p.state === 'home' ? 'Home' : p.state === 'not_home' ? 'Away' : p.state === 'unknown' ? 'Unknown' : p.state;
const isHome = p => p.state === 'home';
