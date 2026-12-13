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
    svg('rect', {x: x - 68, y: y - 36, width: 136, height: 72, rx: 18, stroke: color}, g);
    svg('text', {x, y: y + 4, class: 'v'}, g).textContent = round(value) + '°';
    svg('text', {x, y: y + 26, class: 'n'}, g).textContent = name;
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
const appLook = name => APPS.find(([test]) => test.test(name)) || [null, '▫️', '#3a4254'];
const ART = {};
let mediaPick = (() => { try { return localStorage.getItem('house3d.mediaPick') || 'Living Room TV'; } catch { return 'Living Room TV'; } })();      // the device last used stays picked, even after a restart
const pickMedia = name => { mediaPick = name; try { localStorage.setItem('house3d.mediaPick', name); } catch {} };

function screenArt(m) {
  const id = player(m), s = S(id), on = isOn(id);
  const src = playingSource(id), p = src === id ? s : {...s, ...S(src)}, picture = on && !m.zones && p.entity_picture;
  const playing = p.media_title || appName(s) || s.source;
  const art = el('div', {className: 'screen' + (on ? ' on' : '') + (m.zones ? ' receiver' : '') + (picture ? ' hasart' : '')});
  if (picture) art.style.backgroundImage = `url(${JSON.stringify(picture)})`;
  art.style.setProperty('--c', on ? appLook(playing || '')[2] : '#232936');
  if (m.zones) art.innerHTML = `<div class="lcd"><b>${on ? clean(String(s.source || 'On').split(' ···')[0]) : 'STANDBY'}</b><span>${on ? clean(String(s.sound_mode || '').split(' ···')[0]) + ' · VOL ' + round((s.volume_level ?? 0.3) * 100) : ''}</span></div><i class="knob3"></i>`;
  else art.innerHTML = `<div><b>${on ? clean(playing || 'On') : s.state === 'unavailable' ? 'Not responding' : 'Off'}</b><span>${on ? pretty(s.state) : ART[m.name] || '📺'}</span></div>`;
  return art;
}

function mediaPage(page) {
  let find = '';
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
    const fill = () => apps.replaceChildren(...list.filter(v => v.toLowerCase().includes(find.toLowerCase())).slice(0, 60).map(v => {
      const name = v.split(' ···')[0], [, icon, color] = appLook(name);
      const b = el('button', {className: v === s.source ? 'sel' : '', title: name, onclick: () => { put(id, {source: v, state: 'on'}); draw(); }},
        el('i', {textContent: icon}), el('span', {textContent: name}));
      b.style.setProperty('--c', color);
      return b;
    }));
    fill();
    const search = el('input', {placeholder: `Search ${list.length} inputs and apps`, value: find});
    search.oninput = () => { find = search.value; fill(); };
    const right = box('applist', el('h3', {textContent: 'Inputs and Apps'}), list.length > 12 ? search : null,
      list.length ? apps : el('p', {textContent: 'This device does not offer a list. Use the remote.'}));
    page.replaceChildren(el('div', {className: 'mediapage'}, strip, el('div', {className: 'mediamain'}, left, middle, right)));
  };
  draw();
}

// ---------------- who is home ----------------
const whereText = p => p.state === 'home' ? 'Home' : p.state === 'not_home' ? 'Away' : p.state === 'unknown' ? 'Unknown' : p.state;
const isHome = p => p.state === 'home';
