// Small charts shared by the Weather, Energy and Smoker screens: one scale per chart, a readout that follows
// your finger, a legend when there is more than one line, and the same numbers as a table.
const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const clean = t => String(t).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'}[c]));
const num = v => Math.abs(v) >= 100 ? Math.round(v).toLocaleString('en-US') : +v.toFixed(Math.abs(v) >= 10 ? 1 : 2) + '';
const timeLabel = (t, span) => new Date(t).toLocaleString('en-US', span > 90 * 864e5 ? {month: 'short', year: '2-digit'} : span > 8 * 864e5 ? {month: 'numeric', day: 'numeric'} : span > 2 * 864e5 ? {weekday: 'short'} : {hour: 'numeric'});
const pointLabel = (t, span) => new Date(t).toLocaleString('en-US', span > 8 * 864e5 ? {month: 'short', day: 'numeric', year: 'numeric'} : {weekday: 'short', hour: 'numeric', minute: '2-digit'});

// a chart is drawn at the width it really has (1 pixel of drawing = 1 pixel of screen), so its text and lines keep their size on a phone, a tablet or an ultra wide screen
function fitWidth(body, set, repaint) {
  if (typeof ResizeObserver === 'undefined') return;
  let last = 0;
  new ResizeObserver(() => { const w = Math.round(body.clientWidth); if (w >= 200 && Math.abs(w - last) > 2) { last = w; set(w); repaint(); } }).observe(body);
}

function niceTicks(lo, hi) {
  if (hi === lo) hi = lo + 1;
  const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
  const ticks = [];
  for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.999; v += step) ticks.push(+v.toFixed(6));
  return ticks;
}

function figure(title, series, unit, body, tableRows) {
  const table = el('table', {className: 'vtable', hidden: true});
  table.innerHTML = tableRows.map((r, i) => `<tr>${r.map(c => i ? `<td>${clean(c)}</td>` : `<th>${clean(c)}</th>`).join('')}</tr>`).join('');
  const flip = button('Table', () => { table.hidden = !table.hidden; body.hidden = !table.hidden; flip.classList.toggle('on', !table.hidden); });
  const legend = series.length > 1 ? el('div', {className: 'legend'}, ...series.map(s => {
    const key = el('i');
    key.style.background = s.color;
    const item = el('span', {className: s.off ? 'off' : ''}, key, `${s.name}${s.now != null ? ' ' + num(s.now) : ''}`);
    if (s.toggle) item.onclick = s.toggle;
    return item;
  })) : null;
  return el('div', {className: 'figure'},
    el('div', {className: 'fighead'}, el('b', {textContent: title}), series.length === 1 && series[0].now != null ? el('strong', {textContent: `${num(series[0].now)} ${unit}`}) : el('span', {textContent: unit}), flip),
    legend, body, table);
}

// series: [{name, color, points: [[time, value], ...]}]
function lineChart(title, every, unit = '', options = {}) {
  const {height = 170, width = 600, from, to} = options;
  let series = every.filter(s => s.points?.length);
  if (!series.length) return el('div', {className: 'figure'}, el('div', {className: 'fighead'}, el('b', {textContent: title})), el('small', {textContent: 'No readings in this period.'}));
  series.forEach((s, i) => { s.color ||= SERIES[i % SERIES.length]; s.now ??= s.points.at(-1)[1]; });
  let node;
  for (const s of series) s.toggle = () => { s.off = !s.off; if (series.every(o => o.off)) s.off = false; node.replaceWith(lineChart(title, every, unit, options)); };
  const all = series;
  series = series.filter(s => !s.off);
  const times = series.flatMap(s => s.points.map(p => p[0])), values = series.flatMap(s => s.points.map(p => p[1]));
  const t0 = from ?? Math.min(...times), t1 = to ?? Math.max(...times, t0 + 1);
  const ticks = niceTicks(Math.min(...values, ...(series.some(s => s.fill) ? [0] : [])), Math.max(...values)), lo = ticks[0], hi = ticks.at(-1);
  const body = el('div', {className: 'plot'});
  let W = width; const H = height, L = 40, R = 8, T = 8, B = 20;
  const x = t => L + (t - t0) / (t1 - t0) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const paint = () => {
  let html = ticks.map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 5}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`).join('');
  const steps = from != null ? 6 : 4;
  for (let i = 0; i <= steps; i++) { const t = t0 + (t1 - t0) * i / steps; html += `<text class="axis" x="${x(t)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : i === steps ? 'end' : 'middle'}">${timeLabel(t, t1 - t0)}</text>`; }
  html += series.filter(s => s.fill).map(s => `<polygon fill="${s.color}" opacity=".35" points="${x(s.points[0][0])},${y(0)} ${s.points.map(p => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ')} ${x(s.points.at(-1)[0])},${y(0)}"/>`).join('');
  html += series.map(s => `<polyline fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" points="${s.points.map(p => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ')}"/>`).join('');
  html += `<line class="cross" y1="${T}" y2="${H - B}" visibility="hidden"/>`;
  body.querySelector('svg')?.remove(); body.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 ${W} ${H}">${html}</svg>`);
  };
  paint(); fitWidth(body, w => W = w, paint);
  const tip = el('div', {className: 'tip', hidden: true});
  body.append(tip);
  const valueAt = (points, t) => { let last = null; for (const p of points) { if (p[0] > t) break; last = p[1]; } return last; };
  const move = e => {
    const r = body.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * W;
    const t = t0 + Math.min(1, Math.max(0, (px - L) / (W - L - R))) * (t1 - t0);
    const cross = body.querySelector('.cross');
    cross.setAttribute('x1', x(t)); cross.setAttribute('x2', x(t)); cross.setAttribute('visibility', 'visible');
    tip.hidden = false;
    tip.innerHTML = `<b>${pointLabel(t, t1 - t0)}</b>` +
      series.map(s => { const v = valueAt(s.points, t); return `<span><i style="background:${s.color}"></i>${clean(s.name)} <em>${v == null ? '–' : num(v) + ' ' + clean(unit)}</em></span>`; }).join('');
    tip.style.left = x(t) / W > 0.55 ? 'auto' : x(t) / W * 100 + 3 + '%';
    tip.style.right = x(t) / W > 0.55 ? (1 - x(t) / W) * 100 + 3 + '%' : 'auto';
  };
  body.onpointerdown = body.onpointermove = move;
  body.onpointerleave = () => { tip.hidden = true; body.querySelector('.cross').setAttribute('visibility', 'hidden'); };
  const rows = [['Time', ...series.map(s => s.name)]];
  for (let i = 0; i <= 12; i++) {
    const t = t0 + (t1 - t0) * i / 12;
    rows.push([pointLabel(t, t1 - t0), ...series.map(s => { const v = valueAt(s.points, t); return v == null ? '–' : num(v); })]);
  }
  return node = figure(title, all, unit, body, rows);
}

// bars: labels along the bottom; series stack upward, ones marked down:true hang below zero
function barChart(title, labels, series, unit = '', {height = 190, width = 600, line} = {}) {
  series.forEach((s, i) => s.color ||= SERIES[i % SERIES.length]);
  const up = labels.map((_, i) => series.filter(s => !s.down).reduce((a, s) => a + (s.values[i] || 0), 0));
  const down = labels.map((_, i) => series.filter(s => s.down).reduce((a, s) => a + (s.values[i] || 0), 0));
  const tallest = Math.max(0.1, ...up, ...(line ? line.values.map(v => v || 0) : [])), deepest = Math.max(0, ...down);
  const ticks = niceTicks(deepest > tallest / 50 ? -deepest : 0, tallest);      // a trace of export does not earn half the chart
  const lo = ticks[0], hi = ticks.at(-1), H = height, L = 40, R = 8, T = 8, B = 20;
  let W = width, step = 0, thick = 0;
  const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const paint = () => {
  step = (W - L - R) / labels.length; thick = Math.max(2, Math.min(28, step - 3));
  let html = ticks.map(v => `<line class="grid${v === 0 ? ' zero' : ''}" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 5}" y="${y(v) + 4}" text-anchor="end">${num(Math.abs(v))}</text>`).join('');
  const every = Math.ceil(labels.length / 8);
  labels.forEach((label, i) => {
    const cx = L + step * (i + 0.5);
    if (i % every === 0) html += `<text class="axis" x="${cx}" y="${H - 5}" text-anchor="middle">${clean(label)}</text>`;
    let top = 0, bottom = 0;
    for (const s of series) {
      const v = s.values[i] || 0;
      if (v <= 0) continue;
      const a = s.down ? bottom : top + v, b = s.down ? bottom - v : top;
      if (s.down) bottom -= v; else top += v;
      html += `<rect x="${cx - thick / 2}" y="${y(a)}" width="${thick}" height="${Math.max(0.5, y(b) - y(a) - 1)}" rx="2" fill="${s.color}"/>`;
    }
    html += `<rect class="hit" data-i="${i}" x="${L + step * i}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent"/>`;
  });
  if (line) html += `<polyline pointer-events="none" fill="none" stroke="${line.color}" stroke-width="2" stroke-dasharray="5 4" points="${line.values.map((v, i) => v == null ? '' : `${L + step * (i + 0.5)},${y(v)}`).join(' ')}"/>`;
  body.querySelector('svg')?.remove(); body.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 ${W} ${H}">${html}</svg>`);
  };
  const body = el('div', {className: 'plot'});
  paint(); fitWidth(body, w => W = w, paint);
  const tip = el('div', {className: 'tip', hidden: true});
  body.append(tip);
  const shown = line ? [...series, line] : series;
  const move = e => {
    const i = e.target.dataset?.i;
    if (i == null) return;
    tip.hidden = false;
    tip.innerHTML = `<b>${clean(labels[i])}</b>` + shown.map(s => `<span><i style="background:${s.color}"></i>${clean(s.name)} <em>${s.values[i] == null ? '–' : num(s.values[i]) + ' ' + clean(unit)}</em></span>`).join('');
    const at = (+i + 0.5) / labels.length;
    tip.style.left = at > 0.55 ? 'auto' : at * 100 + 8 + '%';
    tip.style.right = at > 0.55 ? (1 - at) * 100 + 5 + '%' : 'auto';
  };
  body.onpointerdown = body.onpointermove = move;
  body.onpointerleave = () => tip.hidden = true;
  const rows = [['', ...shown.map(s => s.name)], ...labels.map((l, i) => [l, ...shown.map(s => s.values[i] == null ? '–' : num(s.values[i]))])];
  return figure(title, shown, unit, body, rows);
}

// where the wind has been coming from: longer petal = more often
function windRose(title, directions, speeds) {
  const names = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const count = Array(16).fill(0), total = Array(16).fill(0);
  const speedAt = t => { let last = 0; for (const p of speeds) { if (p[0] > t) break; last = p[1]; } return last; };
  for (const [t, d] of directions) { const i = Math.round(d / 22.5) % 16; count[i]++; total[i] += speedAt(t); }
  const all = directions.length || 1, most = Math.max(1, ...count);
  const point = (r, deg) => `${100 + r * Math.sin(deg * Math.PI / 180)},${100 - r * Math.cos(deg * Math.PI / 180)}`;
  let html = [25, 50, 75].map(r => `<circle class="grid" cx="100" cy="100" r="${r}" fill="none"/>`).join('');
  count.forEach((c, i) => {
    if (!c) return;
    const r = c / most * 75, a = i * 22.5;
    html += `<path fill="${SERIES[0]}" d="M100,100 L${point(r, a - 9)} A${r},${r} 0 0 1 ${point(r, a + 9)} Z"><title>${names[i]}: ${Math.round(c / all * 100)}% of the time, ${(total[i] / c).toFixed(1)} mph average</title></path>`;
  });
  html += [0, 4, 8, 12].map(i => `<text class="axis" x="${point(88, i * 22.5).split(',')[0]}" y="${+point(88, i * 22.5).split(',')[1] + 4}" text-anchor="middle">${names[i]}</text>`).join('');
  const body = el('div', {className: 'plot rose'});
  body.innerHTML = `<svg viewBox="0 0 200 200">${html}</svg>`;
  const rows = [['From', 'Share of time', 'Average mph'], ...count.map((c, i) => [names[i], Math.round(c / all * 100) + '%', c ? (total[i] / c).toFixed(1) : '–']).filter((_, i) => count[i])];
  return figure(title, [], 'last 4 hours', body, rows);
}
