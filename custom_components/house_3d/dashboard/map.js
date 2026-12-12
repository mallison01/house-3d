// A street map with everyone on it: drag and pinch, zones, today's path. The street tiles come from
// OpenStreetMap (free, no key); the dark look is a color filter.
const TINTS = ['#2f7bff', '#ff8a1f', '#a24bff', '#12a56b'];
const worldX = (lon, z) => (lon + 180) / 360 * 256 * 2 ** z;
const worldY = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 256 * 2 ** z; };
const toLon = (x, z) => x / (256 * 2 ** z) * 360 - 180;
const toLat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / (256 * 2 ** z)))) * 180 / Math.PI;
const since = iso => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
  return minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.floor(minutes / 60)} hr` : `${Math.floor(minutes / 1440)} days`;
};
const miles = (a, b) => {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 3959;
};

function mapPage(page) {
  const view = el('div', {className: 'map'}), tiles = el('div'), over = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), marks = el('div');
  const list = el('div', {className: 'panel people'});
  const known = watchedPeople().filter(p => p.lat != null);
  const home = (snap.zones || []).find(z => z.home);
  let center = home || known[0] || {lat: 0, lon: 0}, zoom = 12, dark = true, trails = true, picked = null;

  const draw = () => {
    const w = view.clientWidth, h = view.clientHeight;
    if (!w) return;
    const z = Math.round(zoom), scale = 2 ** (zoom - z), size = 256 * scale;
    const cx = worldX(center.lon, zoom), cy = worldY(center.lat, zoom);
    const at = p => [worldX(p.lon, zoom) - cx + w / 2, worldY(p.lat, zoom) - cy + h / 2];
    const imgs = [];
    const x0 = Math.floor((cx - w / 2) / size), y0 = Math.floor((cy - h / 2) / size);
    for (let x = x0; x * size < cx + w / 2; x++) for (let y = y0; y * size < cy + h / 2; y++) {
      if (y < 0 || y >= 2 ** z) continue;
      const src = (CONFIG.mapTiles || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png').replace('{z}', z).replace('{x}', ((x % 2 ** z) + 2 ** z) % 2 ** z).replace('{y}', y);
      // OpenStreetMap refuses pictures that arrive without saying which site asks; Home Assistant's pages send none, so each tile says so itself
      const img = tiles.querySelector(`[data-src="${src}"]`) || el('img', {src, alt: '', draggable: false, referrerPolicy: 'origin'});
      img.dataset.src = src;
      Object.assign(img.style, {left: x * size - cx + w / 2 + 'px', top: y * size - cy + h / 2 + 'px', width: size + 0.5 + 'px', height: size + 0.5 + 'px'});
      imgs.push(img);
    }
    tiles.replaceChildren(...imgs);
    view.classList.toggle('dark', dark);
    const pixels = (metres, lat) => metres / (40075016 * Math.cos(lat * Math.PI / 180) / (256 * 2 ** zoom));
    let drawing = '';
    for (const zone of snap.zones || []) {
      const [x, y] = at(zone), r = Math.max(4, pixels(zone.radius, zone.lat));
      drawing += `<circle class="zone${zone.home ? ' home' : ''}" cx="${x}" cy="${y}" r="${r}"/>` + (zoom > 12.5 || zone.home ? `<text x="${x}" y="${y + r + 12}">${zone.name.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>` : '');
    }
    known.forEach((p, i) => {
      const color = TINTS[i % TINTS.length];
      if (trails && p.trail?.length > 1) drawing += `<polyline class="trail" stroke="${color}" points="${p.trail.map(t => at({lat: t[0], lon: t[1]}).join(',')).join(' ')}"/>`;
      if (p.accuracy) { const [x, y] = at(p); drawing += `<circle fill="${color}" opacity=".15" cx="${x}" cy="${y}" r="${pixels(p.accuracy, p.lat)}"/>`; }
    });
    over.innerHTML = drawing;
    const placed = [];
    const badges = (snap.zones || []).map(zone => {
      const [x, y] = at(zone), b = el('span', {className: 'zoneicon' + (zone.home ? ' home' : ''), title: zone.name}, iconEl(zone.icon || (zone.home ? 'mdi:home' : 'mdi:map-marker')));
      Object.assign(b.style, {left: x + 'px', top: y + 'px'});
      return b;
    });
    marks.replaceChildren(...badges, ...known.map((p, i) => {
      let [x, y] = at(p);
      while (placed.some(q => Math.hypot(q[0] - x, q[1] - y) < 34)) x += 36;       // side by side when together
      placed.push([x, y]);
      const m = el('button', {className: 'person' + (picked === p ? ' on' : ''), textContent: p.name.slice(0, 1), title: `${p.name}: ${whereText(p)}`, onclick: () => fly(p)});
      Object.assign(m.style, {left: x + 'px', top: y + 'px', background: TINTS[i % TINTS.length]});
      return m;
    }));
  };
  const fly = p => { picked = p; center = {lat: p.lat, lon: p.lon}; zoom = Math.max(zoom, 15); draw(); people(); };
  const fitAll = () => {
    picked = null;
    const pts = [...known, ...(home ? [home] : [])];
    if (!pts.length) return;
    const lats = pts.map(p => p.lat), lons = pts.map(p => p.lon);
    center = {lat: (Math.max(...lats) + Math.min(...lats)) / 2, lon: (Math.max(...lons) + Math.min(...lons)) / 2};
    for (zoom = 17; zoom > 3; zoom -= 0.25)
      if (worldX(Math.max(...lons), zoom) - worldX(Math.min(...lons), zoom) < view.clientWidth - 120 &&
          worldY(Math.min(...lats), zoom) - worldY(Math.max(...lats), zoom) < view.clientHeight - 120) break;
    draw(); people();
  };
  const zoomBy = (by, px = view.clientWidth / 2, py = view.clientHeight / 2) => {       // keeps the spot under the finger still
    const next = Math.min(18, Math.max(3, zoom + by));
    const dx = px - view.clientWidth / 2, dy = py - view.clientHeight / 2;
    const lon = toLon(worldX(center.lon, zoom) + dx, zoom), lat = toLat(worldY(center.lat, zoom) + dy, zoom);
    zoom = next;
    center = {lon: toLon(worldX(lon, zoom) - dx, zoom), lat: toLat(worldY(lat, zoom) - dy, zoom)};
    draw();
  };

  const fingers = new Map();
  view.onpointerdown = e => { if (!e.target.closest('button')) { view.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); } };
  view.onpointermove = e => {
    const from = fingers.get(e.pointerId);
    if (!from) return;
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    const r = view.getBoundingClientRect();
    if (other) {                                       // pinch
      const before = Math.hypot(from[0] - other[0], from[1] - other[1]), after = Math.hypot(e.clientX - other[0], e.clientY - other[1]);
      if (before) zoomBy(Math.log2(after / before), (e.clientX + other[0]) / 2 - r.left, (e.clientY + other[1]) / 2 - r.top);
    } else {
      center = {lon: toLon(worldX(center.lon, zoom) - (e.clientX - from[0]), zoom), lat: toLat(worldY(center.lat, zoom) - (e.clientY - from[1]), zoom)};
      draw();
    }
  };
  view.onpointerup = view.onpointercancel = e => fingers.delete(e.pointerId);
  view.onwheel = e => { e.preventDefault(); const r = view.getBoundingClientRect(); zoomBy(-e.deltaY / 300, e.clientX - r.left, e.clientY - r.top); };

  const people = () => list.replaceChildren(el('h3', {textContent: 'People'}), el('div', {className: 'sectiles one'}, ...known.map((p, i) => {
    const away = home && !isHome(p) ? ` · ${miles(home, p).toFixed(1)} mi from home` : '';
    const detail = [whereText(p) + away, p.since && 'For ' + since(p.since), p.battery != null && `Battery ${round(p.battery)}%`].filter(Boolean).join(' · ');
    const item = rsLine(p.name, detail, () => fly(p), picked === p, tileIconFor('people'));
    item.style.borderLeft = `4px solid ${TINTS[i % TINTS.length]}`;
    return item;
  }), ...watchedPeople().filter(p => p.lat == null).map(p => rsLine(p.name, 'No location', null, false, tileIconFor('people')))));

  view.append(tiles, over, marks,
    el('div', {className: 'mapbuttons'}, button('+', () => zoomBy(1)), button('−', () => zoomBy(-1)), button('Everyone', fitAll),
      button('Home', () => { if (home) { picked = null; center = home; zoom = 17; draw(); people(); } }),
      button("Today's Path", e => { trails = !trails; e.target.classList.toggle('on', trails); draw(); }, trails),
      button('Light Map', e => { dark = !dark; e.target.classList.toggle('on', !dark); draw(); })),
    el('small', {className: 'credit', textContent: '© OpenStreetMap contributors'}));
  page.replaceChildren(el('div', {className: 'mappage'}, view, list));
  fitAll();
}
