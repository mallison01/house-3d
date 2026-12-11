// The smoker, a device out in the yard: the gauges from your Smoker dashboard, a day of readings and a
// target temperature for each probe.
const probeIds = () => CONFIG.smokerProbes.map((p, i) => ({n: i + 1, name: p.name, tip: p.tip, air: p.air}));
const degrees = id => isNaN(S(id).state) || S(id).state === '' ? null : +S(id).state;
const smokerOn = () => probeIds().some(p => degrees(p.tip) != null || degrees(p.air) != null);
const smokerLine = () => probeIds().map(p => degrees(p.tip)).filter(v => v != null).map(v => round(v) + '°').join(' / ') || 'Off';

function gauge(label, value, max, color, target) {
  const arc = f => { const a = Math.PI * (1 - Math.min(1, Math.max(0, f))); return [60 + 48 * Math.cos(a), 62 - 48 * Math.sin(a)]; };
  const path = f => { const [x, y] = arc(f); return `M12 62 A48 48 0 0 1 ${x} ${y}`; };
  let marks = `<path class="gtrack" d="M12 62 A48 48 0 0 1 108 62"/>`;
  if (value != null) marks += `<path class="gfill" stroke="${color}" d="${path(value / max)}"/>`;
  if (target) { const [x, y] = arc(target / max); marks += `<circle cx="${x}" cy="${y}" r="5" fill="#fff"/>`; }
  const g = el('div', {className: 'gauge' + (target && value >= target ? ' done' : '')});
  g.innerHTML = `<svg viewBox="0 0 120 74">${marks}<text x="60" y="58">${value == null ? '–' : round(value) + '°'}</text></svg><span>${clean(label)}</span>`;
  return g;
}

function smokerCard() {
  layout.smoker ||= {};
  const body = el('div', {className: 'wpop'});
  const draw = () => {
    body.replaceChildren(
      smokerOn() ? null : el('p', {textContent: 'The probes are off or out of range.'}),
      el('div', {className: 'probes'}, ...probeIds().map(p => {
        const target = layout.smoker[p.n] || 0;
        const set = v => () => { layout.smoker[p.n] = v; saveLayout(); draw(); };
        const tip = degrees(p.tip);
        return box('probe', el('h3', {textContent: p.name}),
          el('div', {className: 'gauges'}, gauge('Internal', tip, 250, SERIES[1], target), gauge('Ambient', degrees(p.air), 500, SERIES[0])),
          row(el('span', {textContent: 'Target'}), button('−', set(Math.max(0, (target || 165) - 1))),
            el('b', {textContent: target ? target + '°' : 'None'}), button('+', set((target || 164) + 1))),
          row(...[['Poultry', 165], ['Pork Butt', 203], ['Brisket', 203], ['Ribs', 198]].map(([n, v]) => button(n, set(v))), button('Clear', set(0))),
          el('small', {textContent: !target ? '' : tip == null ? 'Waiting for a reading.' : tip >= target ? 'Done: it reached the target.' : `${round(target - tip)}° to go.`}));
      })),
      el('div', {className: 'graphs'},
        lineChart('Internal, 24 hours', probeIds().map(p => ({name: p.name, points: history_(p.tip)})), '°F'),
        lineChart('Ambient, 24 hours', probeIds().map(p => ({name: p.name, points: history_(p.air)})), '°F')));
  };
  draw();
  sheet('Smoker', body).classList.add('wide');
}
