// The Energy screen, from the same setup and statistics Home Assistant's Energy dashboard uses, with the same
// four tabs: Summary, Electricity, Gas and Now.
const GRID = SERIES[0], SOLAR = SERIES[3], EXPORT = SERIES[6], GAS = SERIES[1];
const RANGES = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', '7 Days'], ['month', '30 Days']];
const kwh = v => v >= 100 ? Math.round(v) : v.toFixed(v >= 10 ? 1 : 2);
const money = v => (v < 0 ? '−$' : '$') + Math.abs(v).toFixed(2);
const power = v => Math.abs(v) >= 1000 ? (v / 1000).toFixed(2) + ' kW' : Math.round(v) + ' W';
const total = list => list.reduce((a, b) => a + b, 0);
const watts = id => { const s = S(id); return isNaN(s.state) ? 0 : +s.state * (s.unit_of_measurement === 'kW' ? 1000 : 1); };
const circuitName = c => (S(c.stat_consumption).friendly_name || c.stat_consumption.replace('sensor.', '').replace(/_/g, ' '))
  .replace(/Emporia Vue 3 Energy Monitor |emporiavue3 /gi, '')
  .replace(/\s*(electric consumption)?\s*(\[kwh\]|total daily energy|consumed energy|energy( 2)?)$/i, '').replace(/^(.+) Plug \1$/i, '$1').trim();

const dayStart = (back = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - back); return d; };
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromIso = text => new Date(text + 'T00:00');
// the first moment there are hourly or daily figures for
const earliest = table => Math.min(Date.now(), ...Object.values(table).map(rows => rows[0]?.start ?? Infinity));

// range is one of RANGES, or {from, to} days. Short spans go by the hour, long ones by the month.
function energyData(range) {
  const fixed = {today: [0, 0], yesterday: [1, 1], week: [6, 0], month: [29, 0]}[range];
  const from = fixed ? dayStart(fixed[0]) : range.from, to = fixed ? dayStart(fixed[1]) : range.to;
  const count = Math.round((to - from) / 864e5) + 1;
  const by = count <= 2 && from >= earliest(snap.energy.hours) - 36e5 ? 'hour' : count <= 92 ? 'day' : 'month';
  const slots = [];
  if (by === 'hour') for (let h = 0; h < count * 24; h++) slots.push(new Date(from.getTime() + h * 36e5));
  else for (let d = new Date(from); d <= to; by === 'day' ? d.setDate(d.getDate() + 1) : d.setMonth(d.getMonth() + 1, 1)) slots.push(new Date(d));
  const key = t => by === 'hour' ? t.getTime() : by === 'day' ? t.toDateString() : `${t.getFullYear()}-${t.getMonth()}`;
  const table = by === 'hour' ? snap.energy.hours : snap.energy.days;
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1);
  const values = id => {
    const found = new Map();
    for (const r of table[id] || []) {
      const t = new Date(r.start);
      if (t >= from && t < end) found.set(key(t), (found.get(key(t)) || 0) + Math.max(0, r.change || 0));
    }
    return slots.map(s => found.get(key(s)) || 0);
  };
  const labels = slots.map(s => by === 'hour' ? (count > 1 ? s.toLocaleDateString('en-US', {weekday: 'short'}) + ' ' : '') + s.toLocaleTimeString('en-US', {hour: 'numeric'})
    : s.toLocaleDateString('en-US', by === 'day' ? {month: 'numeric', day: 'numeric'} : {month: 'short', year: '2-digit'}));
  return {slots, labels, values, hourly: by === 'hour', from, to};
}

// power right now for a circuit: its live rate sensor, or when it has none (or it is unavailable)
// the latest full hour of its energy statistic, so a circuit never drops out of the Now tab
function circuitWatts(c) {
  const live = c.stat_rate && snap.states[c.stat_rate];
  if (live && !isNaN(live.state)) return watts(c.stat_rate);
  const rows = (snap.energy.hours[c.stat_consumption] || []).filter(r => r.end <= Date.now());
  return rows.length ? Math.max(0, rows[rows.length - 1].change || 0) * 1000 : 0;
}

// the one circuit list both tabs draw from: same circuits, names and order (ranked by the last 30 days,
// so the order never jumps between ranges or tabs); only the value differs, set by valueOf(circuit)
function circuitItems(prefs, valueOf) {
  const month = energyData('month');
  const items = prefs.device_consumption.map(c => ({...c, name: circuitName(c), month: total(month.values(c.stat_consumption))}));
  items.forEach(i => i.value = valueOf(i));
  return items.sort((a, b) => b.month - a.month);
}

// the circuits as a tree: some are measured inside another one
function circuitTree(items) {
  const known = new Set(items.map(i => i.stat_consumption));
  const under = id => items.filter(i => (i.included_in_stat && known.has(i.included_in_stat) ? i.included_in_stat : null) === id)
    .map(i => ({name: i.name, value: i.value, month: i.month, kids: under(i.stat_consumption)}));
  return under(null);
}

// where the power goes, left to right; a band's thickness is its share
function sankey(sources, home, circuits, format) {
  const smallest = home.value * 0.004;
  // which circuits fold into Other is decided on the 30-day share, so both tabs show the same circuits
  const monthSmallest = total(circuits.map(c => c.month)) * 0.004;
  const tidy = (node, depth) => {
    let kids = (node.kids || []).map(k => tidy(k, depth + 1));
    if (!kids.length) return {...node, kids};
    const small = kids.filter(k => k.month < monthSmallest);
    kids = kids.filter(k => k.month >= monthSmallest);
    const rest = node.value - total(kids.map(k => k.value)) - total(small.map(k => k.value));
    if (small.length) kids.push({name: 'Other', value: total(small.map(k => k.value)), month: 0, kids: [], gray: true});
    if (rest > smallest) kids.push({name: 'Untracked Consumption', value: rest, kids: [], gray: true});
    return {...node, kids, value: Math.max(node.value, total(kids.map(k => k.value)))};
  };
  const tree = tidy({...home, kids: circuits}, 0);
  const X = [8, 235, 470, 700, 925], W = 16, H = 300, k = H / Math.max(tree.value, 1e-9);
  const size = n => Math.max(n.value * k, 1.5);
  // labels never overlap: each is measured, wrapped to the room it has (a parent's label must stop before the
  // next column, whose rows sit at the same height), and its row is made tall enough to hold every line
  const LINE = 19, FONT = 15, EDGE = 1194;
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = `${FONT}px ${getComputedStyle(document.body).fontFamily}`;
  const wide = s => ctx.measureText(s).width * 1.12;      // a little extra: the highlighted label is bold
  const wrap = (n, depth) => {
    const left = X[depth + 1] + W + 5, limit = (n.kids.length ? X[depth + 2] - 8 : EDGE) - left;
    const lines = [''];
    for (const word of String(n.name).split(' ')) {
      const here = lines[lines.length - 1];
      if (here && wide(here + ' ' + word) > limit) lines.push(word); else lines[lines.length - 1] = here ? here + ' ' + word : word;
    }
    const value = format(n.value), last = lines[lines.length - 1];
    return {lines, value, own: wide(last + ' ' + value) > limit};   // own: the figure needs a line of its own
  };
  const room = (n, depth = 0) => {
    if (n.room) return n.room;
    n.label = wrap(n, depth);
    n.rows = n.label.lines.length + (n.label.own ? 1 : 0);
    const kids = total(n.kids.map(k => room(k, depth + 1)));
    return n.room = Math.max(size(n) + 2, n.rows * LINE + 1, kids);
  };
  let shapes = '', labels = '', defs = '', gid = 0;   // labels are drawn last so bands never cover them
  // every piece carries the id of the node it ends at, so hovering one lights the whole path through it
  let nid = 0;
  const band = (x0, y0, x1, y1, h, color, title, color2 = color, node = '') => {
    const m = (x0 + x1) / 2, id = 'sg' + (gid++);
    defs += `<linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="${color2}"/></linearGradient>`;
    shapes += `<path class="band" data-id="${node}" fill="url(#${id})" d="M${x0},${y0} C${m},${y0} ${m},${y1} ${x1},${y1} v${h} C${m},${y1 + h} ${m},${y0 + h} ${x0},${y0 + h} Z"><title>${clean(title)}</title></path>`;
  };
  const place = (n, depth, top, color) => {
    const h = size(n), y = top + (room(n) - h) / 2, x = X[depth + 1];
    n.id ??= 'n' + nid++;
    const shade = n.gray ? '#7b8394' : color;
    shapes += `<rect data-id="${n.id}" x="${x}" y="${y}" width="${W}" height="${h}" rx="2" fill="${shade}"><title>${clean(n.name)}: ${format(n.value)}</title></rect>`;
    const parts = n.label.lines.map(l => `<tspan class="nm">${clean(l)}</tspan>`);
    parts[parts.length - 1] += n.label.own ? '' : ` <tspan>${format(n.value)}</tspan>`;
    if (n.label.own) parts.push(`<tspan>${format(n.value)}</tspan>`);
    labels += `<text data-id="${n.id}" y="${y + h / 2 + 5 - (parts.length - 1) * LINE / 2}">${parts.map((p, i) => p.replace('<tspan', `<tspan x="${x + W + 5}" dy="${i ? LINE : 0}"`)).join('')}</text>`;
    let from = y, at = top + (room(n) - total(n.kids.map(k => room(k)))) / 2;
    n.kids.forEach((kid, i) => {
      const own = depth === 0 ? SERIES[i % SERIES.length] : shade;
      const thick = size(kid);
      kid.id ??= 'n' + nid++;
      band(x + W, from, X[depth + 2], at + (room(kid) - thick) / 2, thick, shade, `${n.name} to ${kid.name}: ${format(kid.value)}`, kid.gray ? '#7b8394' : own, kid.id);
      from += thick;
      place(kid, depth + 1, at, own);
      at += room(kid);
    });
    return y;
  };
  const height = room(tree);
  const homeTop = place(tree, 0, 0, '#12a5c9');
  const feeding = sources.filter(s => s.value > 0);   // a source that gives nothing is not drawn
  let at = homeTop;
  feeding.forEach((s, i) => {
    const h = size(s);
    s.id = 'src' + i;
    shapes += `<rect data-id="${s.id}" x="${X[0]}" y="${at}" width="${W}" height="${h}" rx="2" fill="${s.color}"/>`;
    labels += `<text data-id="${s.id}" x="${X[0] + W + 5}" y="${at + h / 2 + 4}">${s.name} <tspan>${format(s.value)}</tspan></text>`;
    band(X[0] + W, at, X[1], at, h, s.color, `${s.name}: ${format(s.value)}`, s.color, s.id);
    at += h;
  });
  const holder = el('div', {className: 'sankey'});
  holder.innerHTML = `<svg viewBox="0 0 1200 ${height + 6}"><defs>${defs}</defs>${shapes}${labels}</svg>`;
  // hovering any piece lights the whole path through it: back to the grid and solar, and on to every circuit it feeds
  const up = {}, down = {};
  const walk = n => n.kids.forEach(kid => { up[kid.id] = n.id; (down[n.id] ??= []).push(kid.id); walk(kid); });
  walk(tree);
  const sourceIds = feeding.map(s => s.id);
  sourceIds.forEach(id => { up[tree.id] = null; (down[id] ??= []).push(tree.id); });
  const svg = holder.querySelector('svg');
  const lit = id => {
    const set = new Set([id]);
    const above = (x) => { if (x === tree.id) sourceIds.forEach(s => set.add(s)); else if (up[x]) { set.add(up[x]); above(up[x]); } };
    const below = x => (down[x] || []).forEach(k => { set.add(k); below(k); });
    if (!sourceIds.includes(id)) above(id);
    below(id);
    return set;
  };
  svg.addEventListener('pointerover', e => {
    const id = e.target.closest('[data-id]')?.dataset.id;
    if (!id) return;
    const on = lit(id);
    svg.classList.add('tracing');
    svg.querySelectorAll('[data-id]').forEach(p => p.classList.toggle('lit', on.has(p.dataset.id)));
  });
  svg.addEventListener('pointerleave', () => { svg.classList.remove('tracing'); svg.querySelectorAll('.lit').forEach(p => p.classList.remove('lit')); });
  return holder;
}

// the one flow picture used by both the Summary and Now tabs, so they always read the same way:
// the grid and the solar the home actually used feed the home, which feeds its circuits
function flowBox(title, fromGrid, solarUsed, items, format) {
  const home = fromGrid + solarUsed;
  return box('', el('h3', {textContent: title}), sankey(
    [{name: 'Grid', value: fromGrid, color: GRID}, {name: 'Solar', value: solarUsed, color: SOLAR}], {name: 'Home', value: home}, circuitTree(items), format));
}

function ring(label, value, color, note) {
  const f = Math.min(1, Math.max(0, value)), C = 2 * Math.PI * 42;
  const g = el('div', {className: 'ring-gauge'});
  g.innerHTML = `<svg viewBox="0 0 100 100"><circle class="gtrack" cx="50" cy="50" r="42"/><circle cx="50" cy="50" r="42" fill="none" stroke="${color}" stroke-width="11" stroke-linecap="round"
    stroke-dasharray="${f * C} ${C}" transform="rotate(-90 50 50)"/><text x="50" y="57">${Math.round(f * 100)}%</text></svg><b>${label}</b><small>${note}</small>`;
  return g;
}

function energyPage(page) {
  const prefs = snap.energy?.prefs;
  if (!prefs) return void page.replaceChildren(box('', el('p', {textContent: 'No energy figures in the snapshot.'})));
  const source = type => prefs.energy_sources.find(s => s.type === type);
  const grid = source('grid'), solar = source('solar'), gas = source('gas');
  const price = +S(grid.entity_energy_price).state || grid.number_energy_price || 0;
  const gasUnit = gas ? S(gas.stat_energy_from).unit_of_measurement || '' : '';
  let tab = 'Summary', range = 'today', picked = {from: dayStart(13), to: dayStart(0)};
  const custom = () => typeof range === 'object';
  const picker = () => {
    const first = new Date(earliest({grid: snap.energy.days[grid.stat_energy_from] || []}));
    const field = (label, which) => {
      const input = el('input', {type: 'date', value: isoDay(picked[which]), min: isoDay(first), max: isoDay(dayStart(0))});
      input.onchange = () => {
        if (!input.value) return;
        picked = {...picked, [which]: fromIso(input.value)};
        if (picked.from > picked.to) picked = {from: picked[which], to: picked[which]};
        range = {...picked};
        draw();
      };
      return el('label', {}, el('span', {textContent: label}), input);
    };
    return el('div', {className: 'daterange'}, field('From', 'from'), field('To', 'to'),
      el('small', {textContent: `Figures go back to ${first.toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'})}`}));
  };

  const stat = (name, value, note, color) => {
    const t = el('div', {className: 'stat estat'}, el('span', {textContent: name}), el('b', {textContent: value}), el('small', {textContent: note || ''}));
    t.style.borderTopColor = color;
    return t;
  };
  const node = (x, y, color, icon, top, bottom) => `<circle cx="${x}" cy="${y}" r="46" fill="#161b24" stroke="${color}" stroke-width="3"/>
    <text x="${x}" y="${y - 16}" class="icon">${icon}</text><text x="${x}" y="${y + 8}" class="big">${top}</text><text x="${x}" y="${y + 26}" class="small">${bottom}</text>`;
  const flowPicture = (title, sun, bought, sold, used, gasValue, format) => {
    const path = (d, color, live) => `<path class="flowline${live ? ' live' : ''}" d="${d}" stroke="${color}"/>`;
    const flow = box('flow');
    flow.innerHTML = `<h3>${title}</h3><svg viewBox="0 0 320 300">
      ${path('M160 106 V150 Q160 170 190 170 H216', SOLAR, sun > 0)}${path('M104 170 H216', GRID, bought > 0)}${path('M130 105 Q118 150 96 155', EXPORT, sold > 0)}
      ${node(160, 58, SOLAR, '☀️', format(sun), 'Solar')}
      ${node(58, 170, GRID, '🔌', format(bought), sold > 0 ? `${format(sold)} back` : 'From grid')}
      ${node(262, 170, '#cfd6e4', '🏠', format(used), 'Home')}
      ${gas ? node(160, 248, GAS, '🔥', kwh(gasValue), clean(gasUnit) + ' gas') : ''}</svg>`;
    return flow;
  };

  const nowTab = () => {
    const inW = watts(grid.power_config?.stat_rate_from), outW = watts(grid.power_config?.stat_rate_to), sunW = watts(solar.stat_rate);
    const homeW = Math.max(0, sunW + inW - outW);
    const rows = id => (snap.energy.power?.[id] || []).map(r => [r.start, r.mean ?? 0]);
    const bought = rows(grid.power_config?.stat_rate_from), sold = new Map(rows(grid.power_config?.stat_rate_to)), sun = new Map(rows(solar.stat_rate));
    const kW = v => Math.max(0, v) / 1000;
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const profile = lineChart('Power Profile', [
      {name: 'Grid', color: GRID, fill: true, points: bought.map(([t, v]) => [t, kW(v)])},
      {name: 'Solar', color: SOLAR, fill: true, points: bought.map(([t]) => [t, kW(sun.get(t) || 0)])},
      {name: 'Consumption', color: '#e8ecf4', points: bought.map(([t, v]) => [t, kW(v - (sold.get(t) || 0) + (sun.get(t) || 0))])},
    ], 'kW', {height: 230, width: 800, from: midnight.getTime(), to: midnight.getTime() + 864e5});
    const items = circuitItems(prefs, circuitWatts);
    const sunUsed = Math.max(0, sunW - outW), gasToday = gas ? total(energyData('today').values(gas.stat_energy_from)) : 0;
    const stats = el('div', {className: 'stats'},
      stat('Home Using', power(homeW), `${money(Math.max(0, inW - outW) / 1000 * price)} per hour`, '#cfd6e4'),
      stat('From Grid', power(inW), 'right now', GRID),
      stat('Solar Making', power(sunW), homeW ? Math.round(sunUsed / homeW * 100) + '% of what you use' : '', SOLAR),
      stat('To Grid', power(outW), 'right now', EXPORT),
      gas ? stat('Gas', `${kwh(gasToday)} ${gasUnit}`, 'today', GAS) : null);
    return [
      stats,
      el('div', {className: 'energycols'}, flowPicture('Distribution', sunW, inW, outW, homeW, gasToday, power), box('', profile)),
      flowBox('Power Flow', inW, sunUsed, items, power),
    ];
  };

  const draw = () => {
    const d = energyData(range);
    const bought = d.values(grid.stat_energy_from), sold = d.values(grid.stat_energy_to), made = d.values(solar.stat_energy_from);
    const gasUsed = gas ? d.values(gas.stat_energy_from) : [];
    const own = made.map((v, i) => Math.max(0, v - sold[i]));
    const [B, X, M, G] = [bought, sold, made, gasUsed].map(total);
    const home = B + Math.max(0, M - X);

    const items = circuitItems(prefs, c => total(d.values(c.stat_consumption)));
    items.forEach(i => { i.values = d.values(i.stat_consumption); i.now = circuitWatts(i); });
    const known = new Set(items.map(i => i.stat_consumption));
    const top = items.filter(i => !i.included_in_stat || !known.has(i.included_in_stat));

    const stats = el('div', {className: 'stats'},
      stat('Home Used', kwh(home) + ' kWh', money((B - X) * price) + ' net', '#cfd6e4'),
      stat('From Grid', kwh(B) + ' kWh', money(B * price), GRID),
      stat('Solar Made', kwh(M) + ' kWh', home ? Math.round(Math.max(0, M - X) / home * 100) + '% of what you used' : '', SOLAR),
      stat('To Grid', kwh(X) + ' kWh', money(X * price) + ' credit', EXPORT),
      gas ? stat('Gas', `${kwh(G)} ${gasUnit}`, money(G * (gas.number_energy_price || 0)), GAS) : null);

    let forecast = null;
    if (range === 'today' && snap.energy.forecast) {
      const per = d.slots.map(() => null);
      for (const f of Object.values(snap.energy.forecast)) for (const [t, wh] of Object.entries(f.wh_hours || {})) {
        const i = d.slots.findIndex(s => new Date(t) >= s && new Date(t) - s < 36e5);
        if (i >= 0) per[i] = (per[i] || 0) + wh / 1000;
      }
      forecast = {name: 'Forecast', color: '#e8ecf4', values: per};
    }
    const usage = () => box('', barChart('Electricity Usage', d.labels, [
      {name: 'Solar used', color: SOLAR, values: own}, {name: 'From grid', color: GRID, values: bought},
      {name: 'To grid', color: EXPORT, values: sold, down: true}], 'kWh', {height: 230, width: 800}));
    const gasChart = () => box('', barChart('Gas Usage', d.labels, [{name: 'Gas', color: GAS, values: gasUsed}], gasUnit, {height: 200, width: 1200}));
    const sources = () => {
      const t = el('table', {className: 'sources-table'});
      const line = (name, color, amount, cost) => `<tr><td><i style="background:${color}"></i>${name}</td><td>${amount}</td><td>${cost}</td></tr>`;
      t.innerHTML = `<tr><th>Source</th><th>Energy</th><th>Cost</th></tr>` +
        line('Solar', SOLAR, kwh(M) + ' kWh', '–') + line('Grid consumed', GRID, kwh(B) + ' kWh', money(B * price)) +
        line('Grid returned', EXPORT, kwh(X) + ' kWh', money(-X * price)) +
        (gas ? line('Gas', GAS, `${kwh(G)} ${clean(gasUnit)}`, money(G * (gas.number_energy_price || 0))) : '') +
        `<tr><th>Total</th><th></th><th>${money((B - X) * price + G * (gas?.number_energy_price || 0))}</th></tr>`;
      return box('', el('h3', {textContent: 'Sources'}), t);
    };
    const flowOfPeriod = () => flowBox('Energy Flow', B, Math.max(0, M - X), items, v => kwh(v) + ' kWh');

    let body;
    if (tab === 'Now') body = nowTab();
    else if (tab === 'Summary') body = [stats, el('div', {className: 'energycols'}, flowPicture('Distribution', M, B, X, home, G, v => kwh(v)), usage()), flowOfPeriod()];
    else if (tab === 'Electricity') {
      const solarChart = box('', barChart('Solar Production', d.labels, [{name: 'Solar', color: SOLAR, values: made}], 'kWh', {height: 200, width: 600, line: forecast}));
      const rings = box('rings', ring('Self-sufficiency', home ? (home - B) / home : 0, SOLAR, 'of what you used was your own'),
        ring('Solar kept', M ? (M - X) / M : 0, GRID, 'of your solar was used here'),
        ring('Grid returned', B ? X / B : 0, EXPORT, 'sent back for each unit bought'));
      // the biggest circuits over time, stacked
      const big = top.slice(0, 7), rest = d.labels.map((_, i) => total(top.slice(7).map(c => c.values[i])));
      const detail = box('', barChart('Circuits Over Time', d.labels,
        [...big.map((c, i) => ({name: c.name, color: SERIES[i], values: c.values})), {name: 'Other', color: '#7b8394', values: rest}], 'kWh', {height: 230, width: 1200}));
      const most = Math.max(0.001, ...items.map(i => i.value));
      const bar = (i, depth) => {
        const fill = el('i');
        fill.style.width = i.value / most * 100 + '%';
        return el('div', {className: 'use' + (depth ? ' sub' : '')}, el('span', {textContent: i.name}), el('em', {textContent: power(i.now)}),
          el('b', {textContent: kwh(i.value) + ' kWh'}), el('div', {className: 'track'}, fill));
      };
      const rows = (list, depth) => list.flatMap(i => [bar(i, depth), ...(depth < 2 ? rows(items.filter(c => c.included_in_stat === i.stat_consumption), depth + 1) : [])]);
      const untracked = home - total(top.map(i => i.value));
      body = [stats, el('div', {className: 'halves'}, usage(), solarChart), el('div', {className: 'halves'}, rings, sources()), detail,
        box('uses', el('h3', {textContent: 'Where It Goes'}), el('div', {className: 'usecols'}, ...rows(top, 0)),
          untracked > 0.05 ? el('small', {textContent: `Not measured: ${kwh(untracked)} kWh`}) : null)];
    } else {
      body = [stats, gasChart(), box('', el('h3', {textContent: 'Gas'}), el('p', {textContent: G > 0
        ? `${kwh(G)} ${gasUnit} used, ${money(G * (gas.number_energy_price || 0))} at ${money(gas.number_energy_price || 0)} per ${gasUnit}.`
        : 'The gas meter recorded no use in this period.'}))];
    }
    page.replaceChildren(el('div', {className: 'energypage'},
      el('div', {className: 'energyhead'},
        el('div', {className: 'etabs'}, ...['Summary', 'Electricity', 'Gas', 'Now'].map(n => button(n, () => { tab = n; draw(); }, n === tab))),
        tab === 'Now' ? null : el('div', {className: 'ranges'}, ...RANGES.map(([id, name]) => button(name, () => { range = id; draw(); }, id === range)),
          button('Custom', () => { range = {...picked}; draw(); }, custom()))),
      tab !== 'Now' && custom() ? picker() : null,
      el('div', {className: 'energybody'}, ...body)));
  };
  draw();
}
