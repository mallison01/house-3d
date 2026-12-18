// The Weather screen: a quiet front page from your station, and a detail view behind every tile.
// The radar address and the indoor controls come from your own weather dashboard.
const walkCards = (c, found, test) => {
  if (Array.isArray(c)) c.forEach(x => walkCards(x, found, test));
  else if (c && typeof c === 'object') { if (test(c)) found.push(c); Object.values(c).forEach(v => walkCards(v, found, test)); }
  return found;
};

const history_ = (id, hours = 24) => snap.history?.[hours > 24 ? `${id}@${hours}` : id] || [];
const when = v => /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v).toLocaleString('en-US', {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}) : null;
const valueText = id => when(S(id).state) || (isNaN(S(id).state) ? pretty(S(id).state) : show(id, Number.isInteger(+S(id).state) ? 0 : +S(id).state < 10 ? 2 : 1));

function forecastCard() {
  const sky = S(CONFIG.weatherEntity).state;
  const holder = el('div', {className: 'fc'});
  let kind = 'daily';
  const draw = () => {
    const list = snap.forecast[kind].slice(0, kind === 'daily' ? 7 : 24);
    const label = d => kind === 'daily' ? weekday(d.datetime) : new Date(d.datetime).toLocaleTimeString('en-US', {hour: 'numeric'});
    const temps = {name: kind === 'daily' ? 'High' : 'Temperature', color: SERIES[1], points: list.map(d => [+new Date(d.datetime), d.temperature])};
    const lows = kind === 'daily' ? [{name: 'Low', color: SERIES[0], points: list.filter(d => d.templow != null).map(d => [+new Date(d.datetime), d.templow])}] : [];
    holder.replaceChildren(
      row(button('Daily', () => { kind = 'daily'; draw(); }, kind === 'daily'), button('Hourly', () => { kind = 'hourly'; draw(); }, kind === 'hourly')),
      el('div', {className: 'strip'}, ...list.map(d => el('span', {title: skyName(d.condition)},
        el('small', {textContent: label(d)}), el('i', {textContent: SKY[d.condition] || ''}), el('b', {textContent: round(d.temperature) + '°'}),
        el('em', {textContent: d.templow == null ? '' : round(d.templow) + '°'}),
        el('small', {textContent: d.precipitation ? d.precipitation.toFixed(2) + ' in' : d.precipitation_probability ? d.precipitation_probability + '%' : ''})))),
      lineChart('Temperature', [temps, ...lows].map(s => ({...s})), '°F', {height: 130}),
      barChart('Precipitation', list.map(label), [{name: 'Precipitation', values: list.map(d => d.precipitation || 0)}], 'in', {height: 90}));
  };
  draw();
  const sun = S('sun.sun'), at = v => v ? timeText(new Date(v)) : '–';
  return box('forecast',
    el('div', {className: 'nowline'}, el('i', {textContent: SKY[sky] || ''}), el('b', {textContent: show(gw('outdoor_temperature'))}),
      el('span', {}, skyName(sky), el('br'), `Feels ${show(gw('feels_like_temperature'))} · ${show(gw('humidity'))}`),
      el('span', {className: 'suntimes'}, `🌅 ${at(sun.next_rising)}`, el('br'), `🌇 ${at(sun.next_setting)}`)),
    holder);
}

// colors and small drawings used by the tiles here and elsewhere
const tempColor = t => t < 32 ? '#6aa8ff' : t < 50 ? '#46c3d9' : t < 68 ? '#4fc98a' : t < 80 ? '#e5b53b' : t < 90 ? '#f08a3c' : '#ee5d5d';
const compass = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
function spark(points) {
  if (points.length < 2) return '';
  const t0 = points[0][0], t1 = points.at(-1)[0], values = points.map(p => p[1]);
  const lo = Math.min(...values), hi = Math.max(...values);
  const line = points.map(([t, v]) => `${((t - t0) / (t1 - t0) * 100).toFixed(1)},${(26 - (hi === lo ? 0.1 : (v - lo) / (hi - lo)) * 22).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none"><polygon points="0,28 ${line} 100,28"/><polyline points="${line}"/></svg>`;
}
const range = (points, digits = 0) => points.length ? `↑ ${Math.max(...points.map(p => p[1])).toFixed(digits)}  ↓ ${Math.min(...points.map(p => p[1])).toFixed(digits)}` : '';

// ---------------- detail views: one per subject, each with a banner, facts, graphs over four spans and records ----------------
const W_ID = name => CONFIG.weatherPrefix + name;
const SPANS = [['24h', '24 Hours', 1], ['7d', '7 Days', 7], ['30d', '30 Days', 30], ['1y', '1 Year', 365]];
const clock = v => v ? timeText(new Date(v)) : '–';
const shortDate = t => new Date(t).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'});
const statRows = (table, id, days) => (snap.wx?.[table]?.[id] || []).filter(r => r.start >= Date.now() - days * 864e5);
// one line for a graph: the live readings for a day, hourly averages for a week, daily figures beyond that
function series(id, span, key = 'mean') {
  if (span === '24h') return history_(id);
  const rows = span === '7d' ? statRows('hours', id, 7) : statRows('days', id, span === '30d' ? 30 : 365);
  return rows.filter(r => r[key] != null).map(r => [r.start, r[key]]);
}
function record(id, key, highest = true) {
  const rows = (snap.wx?.days?.[id] || []).filter(r => r[key] != null);
  return rows.length ? rows.reduce((a, r) => (highest ? r[key] > a[key] : r[key] < a[key]) ? r : a) : null;
}
const factTile = (name, value, color, onclick) => {
  const t = el(onclick ? 'button' : 'div', {className: 'fact2', onclick}, el('b', {textContent: value}), el('span', {textContent: name}));
  if (color) t.style.setProperty('--c', color);
  return t;
};
const recordTile = (name, r, key, unit, digits = 1) => r ? el('div', {className: 'record'}, el('span', {textContent: name}),
  el('b', {textContent: `${r[key].toFixed(digits)} ${unit}`}), el('small', {textContent: shortDate(r.start)})) : null;

function detail(title, color, head, facts, charts, records) {
  const banner = el('div', {className: 'banner'});
  banner.innerHTML = `${head.art || ''}<i>${head.icon}</i><b>${clean(head.value)}</b><span>${clean(head.line)}</span>`;
  const graphs = el('div', {className: 'graphs'}), picks = el('div', {className: 'spans'});
  let span = '24h';
  const draw = () => {
    picks.replaceChildren(...SPANS.map(([id, name]) => button(name, () => { span = id; draw(); }, id === span)));
    graphs.replaceChildren(...charts(span).filter(Boolean));
  };
  if (charts) draw();
  const kept = (records || []).filter(Boolean);
  const body = el('div', {className: 'wdetail'}, banner, facts.length ? el('div', {className: 'facts2'}, ...facts.filter(Boolean)) : null,
    ...(charts ? [picks, graphs] : []),
    kept.length ? el('h4', {textContent: `Records since ${shortDate(Math.min(...Object.values(snap.wx.days).map(r => r[0]?.start ?? Date.now())))}`}) : null,
    kept.length ? el('div', {className: 'records'}, ...kept) : null);
  body.style.setProperty('--c', color);
  sheet(title, body).classList.add('wide');
  return body;
}

// highs, averages and lows once the span is long enough for them to mean something
const bands = (id, span, names) => span === '30d' || span === '1y'
  ? [{name: names[0], color: SERIES[1], points: series(id, span, 'max')}, {name: names[1], color: SERIES[3], points: series(id, span, 'mean')}, {name: names[2], color: SERIES[0], points: series(id, span, 'min')}]
  : null;

const TOPICS = {
  temp() {
    const id = W_ID('outdoor_temperature'), now = +S(id).state, today = history_(id);
    const yesterday = (snap.wx?.days?.[id] || []).at(-2);
    detail('Temperature', tempColor(now), {icon: SKY[S(CONFIG.weatherEntity).state] || '🌡️', value: `${now.toFixed(1)}°`, line: `Feels like ${(+S(W_ID('feels_like_temperature')).state).toFixed(1)}° · ${skyName(S(CONFIG.weatherEntity).state)}`, art: spark(today)}, [
      factTile('Today High', today.length ? Math.max(...today.map(p => p[1])).toFixed(1) + '°' : '–', SERIES[1]),
      factTile('Today Low', today.length ? Math.min(...today.map(p => p[1])).toFixed(1) + '°' : '–', SERIES[0]),
      yesterday ? factTile('Yesterday High', yesterday.max.toFixed(1) + '°', SERIES[1]) : null,
      yesterday ? factTile('Yesterday Low', yesterday.min.toFixed(1) + '°', SERIES[0]) : null,
      factTile('Dew Point', show(W_ID('dewpoint'), 1), '#3d9bff'),
      factTile('Vapor Pressure Deficit', show(W_ID('vapour_pressure_deficit'), 2), '#3ccfb0'),
    ], span => [lineChart('Temperature', bands(id, span, ['High', 'Average', 'Low']) || [
      {name: 'Temperature', color: SERIES[1], points: series(id, span)}, {name: 'Feels like', color: SERIES[3], points: series(W_ID('feels_like_temperature'), span)},
      {name: 'Dew point', color: SERIES[0], points: series(W_ID('dewpoint'), span)}], '°F', {width: 1200, height: 240})],
    [recordTile('Highest Temperature', record(id, 'max'), 'max', '°F'), recordTile('Lowest Temperature', record(id, 'min', false), 'min', '°F'),
      recordTile('Warmest Day on Average', record(id, 'mean'), 'mean', '°F'), recordTile('Coldest Day on Average', record(id, 'mean', false), 'mean', '°F')]);
  },
  wind() {
    const from = +S(W_ID('wind_direction')).state || 0;
    detail('Wind', '#3ccfb0', {icon: '💨', value: show(W_ID('wind_speed'), 1), line: `From the ${compass[Math.round(from / 22.5) % 16]} (${Math.round(from)}°)`, art: spark(history_(W_ID('wind_gust')))}, [
      factTile('Gust Now', show(W_ID('wind_gust'), 1), '#3ccfb0'),
      factTile('Top Gust Today', show(W_ID('max_daily_wind_gust'), 1), SERIES[1]),
      factTile('10 Minute Direction', compass[Math.round((+S(W_ID('wind_direction_10m_avg')).state || 0) / 22.5) % 16], '#3ccfb0'),
    ], span => [lineChart('Wind and Gusts', [
      {name: span === '30d' || span === '1y' ? 'Average wind' : 'Wind', color: SERIES[2], points: series(W_ID('wind_speed'), span)},
      {name: span === '30d' || span === '1y' ? 'Top gust' : 'Gust', color: SERIES[1], points: series(W_ID('wind_gust'), span, span === '24h' ? 'mean' : 'max')}], 'mph', {width: span === '24h' ? 700 : 1200, height: 230}),
      span === '24h' ? windRose('Where It Came From', history_(W_ID('wind_direction')).filter(p => p[0] > Date.now() - 4 * 36e5), history_(W_ID('wind_speed'))) : null],
    [recordTile('Strongest Gust', record(W_ID('wind_gust'), 'max'), 'max', 'mph'), recordTile('Windiest Day on Average', record(W_ID('wind_speed'), 'mean'), 'mean', 'mph')]);
  },
  humidity() {
    detail('Humidity', '#3d9bff', {icon: '💧', value: show(W_ID('humidity')), line: `Dew point ${show(W_ID('dewpoint'), 1)}`, art: spark(history_(W_ID('humidity')))}, [
      factTile('Inside the House', show(CONFIG.sensors.homeHumidity, 0), '#9887ef'),
      factTile('Dew Point', show(W_ID('dewpoint'), 1), '#3d9bff'),
      factTile('Vapor Pressure Deficit', show(W_ID('vapour_pressure_deficit'), 2), '#3ccfb0'),
    ], span => [lineChart('Humidity', [{name: 'Outside', color: SERIES[0], points: series(W_ID('humidity'), span)},
      {name: 'Inside', color: SERIES[6], points: series(CONFIG.sensors.homeHumidity, span)}], '%', {width: 1200, height: 240})],
    [recordTile('Most Humid', record(W_ID('humidity'), 'max'), 'max', '%', 0), recordTile('Driest', record(W_ID('humidity'), 'min', false), 'min', '%', 0)]);
  },
  pressure() {
    const id = W_ID('relative_pressure'), today = history_(id);
    detail('Pressure', '#9887ef', {icon: '🧭', value: show(id, 2), line: pressureTrend(), art: spark(today)}, [
      factTile('High, 24 Hours', today.length ? Math.max(...today.map(p => p[1])).toFixed(2) : '–', SERIES[1]),
      factTile('Low, 24 Hours', today.length ? Math.min(...today.map(p => p[1])).toFixed(2) : '–', SERIES[0]),
      factTile('Station Pressure', show(W_ID('absolute_pressure'), 2), '#9887ef'),
    ], span => [lineChart('Pressure', [{name: 'Pressure', color: SERIES[6], points: series(id, span)}], 'inHg', {width: 1200, height: 240})],
    [recordTile('Highest Pressure', record(id, 'max'), 'max', 'inHg', 2), recordTile('Lowest Pressure', record(id, 'min', false), 'min', 'inHg', 2)]);
  },
  rain() {
    const rate = +S(W_ID('rain_rate_piezo')).state, id = W_ID('daily_rain_piezo');
    const total = (name, part) => factTile(name, show(W_ID(part + '_rain_piezo'), 2), '#4d8dff');
    const bars = span => {
      let rows;
      if (span === '24h') rows = statRows('hours', id, 1).map(r => [clock(r.start).replace(':00', ''), r.change || 0]);
      else if (span !== '1y') rows = statRows('days', id, span === '7d' ? 7 : 30).map(r => [new Date(r.start).toLocaleDateString('en-US', {month: 'numeric', day: 'numeric'}), r.change || 0]);
      else {
        const months = new Map();
        for (const r of statRows('days', id, 365)) { const k = new Date(r.start).toLocaleDateString('en-US', {month: 'short', year: '2-digit'}); months.set(k, (months.get(k) || 0) + (r.change || 0)); }
        rows = [...months];
      }
      return barChart('Rainfall', rows.map(r => r[0]), [{name: 'Rain', color: SERIES[0], values: rows.map(r => +Math.max(0, r[1]).toFixed(2))}], 'in', {width: 1200, height: 240});
    };
    detail('Rain', '#4d8dff', {icon: rate > 0 ? '🌧️' : '☂️', value: rate > 0 ? `${rate.toFixed(2)} in/h` : 'Dry', line: `${show(id, 2)} so far today`, art: rate > 0 ? '<i class="drops"></i>' : ''}, [
      total('This Storm', 'event'), total('Past Hour', 'hourly'), total('Today', 'daily'), total('This Week', 'weekly'), total('This Month', 'monthly'), total('This Year', 'yearly'),
    ], span => [bars(span)], [recordTile('Wettest Day', record(id, 'change'), 'change', 'in', 2), recordTile('Heaviest Rain Rate', record(W_ID('rain_rate_piezo'), 'max'), 'max', 'in/h', 2)]);
  },
  sun() {
    const sun = S('sun.sun'), uv = +S(W_ID('uv_index')).state;
    detail('Sun', '#e5b53b', {icon: sun.state === 'above_horizon' ? '☀️' : '🌙', value: show(W_ID('solar_radiation'), 0), line: `UV ${uv} · ${uvWord(uv)}`, art: spark(history_(W_ID('solar_radiation')))}, [
      factTile('Sunrise', clock(sun.next_rising), '#e5b53b'), factTile('Sunset', clock(sun.next_setting), '#e76624'),
      factTile('Sun Height', show(CONFIG.sensors.sunElevation, 0), '#e5b53b'), factTile('Brightness', show(W_ID('solar_lux'), 0), '#e5b53b'),
    ], span => [
      lineChart('Solar Radiation', [{name: span === '30d' || span === '1y' ? 'Daily peak' : 'Radiation', color: SERIES[3], fill: true, points: series(W_ID('solar_radiation'), span, span === '24h' || span === '7d' ? 'mean' : 'max')}], 'W/m²', {width: 600, height: 220}),
      lineChart('UV Index', [{name: 'UV', color: SERIES[6], fill: true, points: series(W_ID('uv_index'), span, span === '24h' || span === '7d' ? 'mean' : 'max')}], '', {width: 600, height: 220})],
    [recordTile('Strongest Sun', record(W_ID('solar_radiation'), 'max'), 'max', 'W/m²', 0), recordTile('Highest UV', record(W_ID('uv_index'), 'max'), 'max', '', 0)]);
  },
  lightning() {
    const id = W_ID('lightning_strikes'), last = when(S(W_ID('last_lightning_strike')).state);
    detail('Lightning', '#b48cff', {icon: '⚡', value: show(id, 0), line: last ? `Last strike ${last}` : 'No strikes recorded'}, [
      factTile('Last Strike Distance', show(W_ID('lightning_strike_distance'), 0), '#b48cff'), factTile('Last Strike', last || '–', '#b48cff'),
    ], span => {
      const rows = statRows('days', id, span === '1y' ? 365 : span === '30d' ? 30 : 7);
      return [barChart('Strikes per Day', rows.map(r => new Date(r.start).toLocaleDateString('en-US', {month: 'numeric', day: 'numeric'})),
        [{name: 'Strikes', color: SERIES[6], values: rows.map(r => Math.max(0, r.max ?? r.change ?? 0))}], '', {width: 1200, height: 230})];
    }, [recordTile('Most Strikes in a Day', record(id, 'max'), 'max', '', 0)]);
  },
};

function uvWord(uv) { return uv < 3 ? 'Low' : uv < 6 ? 'Moderate' : uv < 8 ? 'High' : 'Very high'; }
function pressureTrend() {
  const past = history_(W_ID('relative_pressure')).filter(p => p[0] < Date.now() - 3 * 36e5).at(-1);
  if (!past) return 'No trend yet';
  const change = +S(W_ID('relative_pressure')).state - past[1];
  return change > 0.02 ? 'Rising' : change < -0.02 ? 'Falling: weather may change' : 'Steady';
}

// inside the house or the garage: the controls from your dashboard, each room's temperature, and graphs
function insideDetail(which) {
  const garage = which === 'garage';
  const id = garage ? CONFIG.sensors.garageTemp : CONFIG.sensors.homeTemp;
  const now = +S(id).state;
  const tiles = walkCards(snap.weatherDash, [], c => c.type === 'custom:button-card' && c.entity === CONFIG.sensors.homeTemp);
  const content = tiles[0]?.tap_action?.browser_mod?.data?.content;
  const wanted = walkCards(content, [], c => /mushroom-(climate|entity)-card/.test(c.type || '') && /^(climate|fan|cover|switch)\./.test(c.entity) && !CONFIG.hiddenClimates.includes(c.entity))
    .filter(c => /garage/.test(c.entity) === garage);
  if (garage) wanted.unshift({entity: CONFIG.sensors.garageThermostat, name: 'Garage Thermostat'});
  const controls = wanted.map(c => {
    const kind = c.entity.split('.')[0];
    const text = () => kind === 'climate' ? climateLine(c.entity) : valueText(c.entity);
    const icon = {climate: '🌡️', fan: '🌀', cover: '🪟', switch: '🔌'}[kind];
    const tile = factTile(`${icon} ${c.name}`, text(), ['on', 'open'].includes(S(c.entity).state) ? '#4fc98a' : '#6d7890', e => card(e.clientX, e.clientY, c.name, (b, redraw) => {
      if (kind === 'climate') climateControls(b, c.entity, redraw);
      else if (kind === 'fan') fanControls(b, c.entity, redraw);
      else if (kind === 'switch') plugControls(b, {name: c.name, entities: [c.entity]}, redraw);
      else b.append(row(button('Open', () => { put(c.entity, {state: 'open'}); redraw(); }, S(c.entity).state === 'open'), button('Closed', () => { put(c.entity, {state: 'closed'}); redraw(); }, S(c.entity).state === 'closed')));
      tile.querySelector('b').textContent = text();
    }));
    return tile;
  });
  if (garage) controls.push(factTile('Fine Dust (PM2.5)', show(CONFIG.sensors.garageDust, 0), '#4fc98a'));
  const rooms = garage ? [] : CONFIG.roomTemps.filter(r => r[0] !== 'Garage' && !isNaN(S(r[1]).state)).map(r => factTile(r[0], round(S(r[1]).state) + '°', tempColor(+S(r[1]).state)));
  const body = detail(garage ? 'Garage' : 'Inside the House', tempColor(now),
    {icon: garage ? '🚗' : '🏠', value: `${now.toFixed(1)}°`, line: garage ? `Outside ${show(W_ID('outdoor_temperature'), 0)}` : `Humidity ${show(CONFIG.sensors.homeHumidity, 0)}`, art: spark(history_(id))},
    controls, span => [lineChart(garage ? 'Garage and Outside' : 'House and Outside', [{name: garage ? 'Garage' : 'House', color: SERIES[1], points: series(id, span)},
      {name: 'Outside', color: SERIES[0], points: series(W_ID('outdoor_temperature'), span)}], '°F', {width: 1200, height: 230})]);
  if (rooms.length) body.append(el('h4', {textContent: 'Room by Room'}), el('div', {className: 'facts2'}, ...rooms));
}

// ---------------- the front page: now, six tiles, radar and the days ahead ----------------
function weatherTile(topic, name, icon, color, value, note, art = '') {
  const tile = el('button', {className: 'wtile', onclick: () => TOPICS[topic]()});
  tile.style.setProperty('--c', color);
  tile.innerHTML = `${art}<span class="head"><i>${icon}</i>${name}</span><b>${clean(value)}</b><small>${clean(note)}</small>`;
  return tile;
}

function weekCard() {
  const holder = el('div', {className: 'box week'});
  let kind = 'daily';
  const draw = () => {
    const open = () => sheet('Forecast', forecastCard()).classList.add('wide');
    let body;
    if (kind === 'daily') {
      const days = snap.forecast.daily.slice(0, 7);
      const lo = Math.min(...days.map(d => d.templow ?? d.temperature)), hi = Math.max(...days.map(d => d.temperature));
      body = el('div', {className: 'weekrows'}, ...days.map(d => {
        const low = d.templow ?? d.temperature, bar = el('i');
        bar.style.left = (low - lo) / (hi - lo || 1) * 100 + '%';
        bar.style.width = Math.max(3, (d.temperature - low) / (hi - lo || 1) * 100) + '%';
        bar.style.background = `linear-gradient(90deg, ${tempColor(low)}, ${tempColor(d.temperature)})`;
        return el('button', {onclick: open}, el('span', {textContent: weekday(d.datetime)}), el('span', {textContent: SKY[d.condition] || '', title: skyName(d.condition)}),
          el('small', {textContent: d.precipitation ? d.precipitation.toFixed(2) + ' in' : ''}), el('em', {textContent: round(low) + '°'}),
          el('div', {className: 'bar'}, bar), el('b', {textContent: round(d.temperature) + '°'}));
      }));
    } else {
      body = el('button', {className: 'hours', onclick: open}, ...snap.forecast.hourly.slice(0, 12).map(d => el('span', {},
        el('small', {textContent: new Date(d.datetime).toLocaleTimeString('en-US', {hour: 'numeric'})}), el('i', {textContent: SKY[d.condition] || ''}),
        el('b', {textContent: round(d.temperature) + '°'}), el('em', {textContent: d.precipitation ? d.precipitation.toFixed(2) : ''}))));
    }
    holder.replaceChildren(el('div', {className: 'weekhead'}, el('h3', {textContent: kind === 'daily' ? 'The Week Ahead' : 'The Next 12 Hours'}),
      button('Week', () => { kind = 'daily'; draw(); }, kind === 'daily'), button('Hours', () => { kind = 'hourly'; draw(); }, kind === 'hourly')), body);
  };
  draw();
  return holder;
}

// one small tile like the ones on the old weather dashboard: icon, name and a plain reading
function statTile(name, icon, color, value, onclick, history) {
  const tile = el('button', {className: 'stat', onclick});
  tile.style.setProperty('--c', color);
  tile.innerHTML = `${history ? spark(history_(history)) : ''}<i>${icon}</i><span>${clean(name)}</span><b>${clean(value)}</b>`;
  return tile;
}
const unitOf = id => S(id).unit_of_measurement || '';
const reading1 = (id, digits = 1) => isNaN(S(id).state) ? pretty(S(id).state) : `${(+S(id).state).toFixed(digits)} ${unitOf(id)}`.trim();

function weatherPage(page) {
  const temp = +S(W_ID('outdoor_temperature')).state, sky = S(CONFIG.weatherEntity).state, sun = S('sun.sun');
  const today = history_(W_ID('outdoor_temperature'));
  const hero = el('button', {className: 'hero slim', onclick: () => TOPICS.temp()});
  hero.style.setProperty('--c', tempColor(temp));
  hero.innerHTML = `${spark(today)}<i>${SKY[sky] || ''}</i><b>${round(temp)}°</b>
    <span><strong>${clean(skyName(sky))}</strong>${clean(range(today))}</span>
    <small>🌅 ${clock(sun.next_rising)}<br>🌇 ${clock(sun.next_setting)}</small>`;

  const from = +S(W_ID('wind_direction')).state || 0, uv = +S(W_ID('uv_index')).state;
  const raining = S('binary_sensor.' + CONFIG.weatherPrefix.slice(7) + 'rain_state_piezo').state === 'on';
  const open = (topic) => () => TOPICS[topic]();
  const stats = el('div', {className: 'wxstats'},
    statTile('Outdoor', '🌡️', '#ff6b6b', reading1(W_ID('outdoor_temperature')), open('temp'), W_ID('outdoor_temperature')),
    statTile('Feels Like', '🥵', '#ffa94d', reading1(W_ID('feels_like_temperature')), open('temp'), W_ID('feels_like_temperature')),
    statTile('Humidity', '💧', '#4dabf7', reading1(W_ID('humidity'), 0), open('humidity'), W_ID('humidity')),
    statTile('Home Avg Temp', '🏠', '#74c0fc', reading1(CONFIG.sensors.homeTemp), () => insideDetail('house'), CONFIG.sensors.homeTemp),
    statTile('Home Avg Humid', '💦', '#63e6be', reading1(CONFIG.sensors.homeHumidity), () => insideDetail('house'), CONFIG.sensors.homeHumidity),
    statTile('Garage Avg Temp', '🚗', '#ffa94d', reading1(CONFIG.sensors.garageTemp), () => insideDetail('garage'), CONFIG.sensors.garageTemp),
    statTile('Wind Speed', '🌬️', '#74c0fc', reading1(W_ID('wind_speed')), open('wind'), W_ID('wind_speed')),
    statTile('Wind Gust', '💨', '#ff6b6b', reading1(W_ID('wind_gust')), open('wind'), W_ID('wind_gust')),
    statTile('Wind Direction', '🧭', '#ffd43b', compass[Math.round(from / 22.5) % 16], open('wind'), W_ID('wind_direction')),
    statTile('Lightning Strikes', '⚡', '#ffd43b', reading1(W_ID('lightning_strikes'), 0), open('lightning'), W_ID('lightning_strikes')),
    statTile('Strike Distance', '📍', '#ffa94d', reading1(W_ID('lightning_strike_distance'), 2), open('lightning'), W_ID('lightning_strike_distance')),
    statTile('Rain State', raining ? '🌧️' : '☀️', '#4dabf7', raining ? 'Raining' : 'Dry', open('rain'), W_ID('rain_rate_piezo')));
  // what the old dashboard did not have, kept small
  const more = el('div', {className: 'morestats'},
    el('button', {onclick: open('rain')}, el('span', {textContent: 'Rain Today'}), el('b', {textContent: reading1(W_ID('daily_rain_piezo'), 2)})),
    el('button', {onclick: open('pressure')}, el('span', {textContent: 'Pressure'}), el('b', {textContent: reading1(W_ID('relative_pressure'), 2)})),
    el('button', {onclick: open('sun')}, el('span', {textContent: 'UV Index'}), el('b', {textContent: `${uv} · ${uvWord(uv)}`})));

  // the front yard, big enough to see without opening it
  const [live] = liveCamera('front_yard', 'Front Yard');         // plays by itself (relayed live video); a still picture refreshed every 10 seconds until it starts or where video is not possible
  const camera = el('button', {className: 'camcard', onclick: () => sheet('Front Yard', ...liveCamera('front_yard', 'Front Yard'))},
    live, el('span', {textContent: 'Front Yard'}));         // tap it for the big window

  const radar = walkCards(snap.weatherDash || {}, [], c => c.type === 'iframe')[0];
  const right = el('div', {className: 'wcol'});
  if (radar && /^https:\/\/embed\.windy\.com\//.test(radar.url)) {
    const frame = el('iframe', {src: radar.url, title: 'Radar', className: 'radar', referrerPolicy: 'no-referrer'});
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    right.append(frame);
  }
  right.append(weekCard());
  page.replaceChildren(el('div', {className: 'weatherpage'}, el('div', {className: 'wcol'}, hero, stats, more, camera), right));
}
