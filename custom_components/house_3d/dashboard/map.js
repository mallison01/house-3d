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
  const trailOf = new Map(), histOf = new Map();                        // the day's path and the state changes of the person or device that is picked
  let center = home || known[0] || {lat: 0, lon: 0}, zoom = 12, dark = true, trails = true, picked = null, tab = 'people';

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
      if (trails && (trailOf.get(p.id) || p.trail)?.length > 1) drawing += `<polyline class="trail" stroke="${color}" points="${(trailOf.get(p.id) || p.trail).map(t => at({lat: t[0], lon: t[1]}).join(',')).join(' ')}"/>`;
      if (p.accuracy) { const [x, y] = at(p); drawing += `<circle fill="${color}" opacity=".15" cx="${x}" cy="${y}" r="${pixels(p.accuracy, p.lat)}"/>`; }
    });
    over.innerHTML = drawing;
    const badges = (snap.zones || []).map(zone => {
      const [x, y] = at(zone), b = el('span', {className: 'zoneicon' + (zone.home ? ' home' : ''), title: zone.name}, iconEl(zone.icon || (zone.home ? 'mdi:home' : 'mdi:map-marker')));
      Object.assign(b.style, {left: x + 'px', top: y + 'px'});
      return b;
    });
    const pin = (p, i, track) => {
      const [x, y] = at(p);                                  // exactly where the phone is, at every zoom (like Home Assistant); the zone circle and its icon are drawn separately
      const m = el('button', {className: (track ? 'person tracker' : 'person') + (picked === p ? ' on' : ''), title: `${p.name}: ${whereText(p)}`, onclick: () => fly(p)},
        p.picture ? el('img', {src: p.picture, alt: '', draggable: false}) : track ? iconEl(p.icon || 'mdi:cellphone') : el('b', {textContent: p.name.slice(0, 1)}));
      Object.assign(m.style, {left: x + 'px', top: y + 'px', zIndex: picked === p ? 3 : 2, ...(p.picture || track ? {} : {background: TINTS[i % TINTS.length]})});
      return m;
    };
    marks.replaceChildren(...badges, ...known.map((p, i) => pin(p, i, false)).sort((a, b) => (a.style.zIndex || 0) - (b.style.zIndex || 0)), ...(tab === 'devices' ? (snap.trackers || []).map((p, i) => pin(p, i + 2, true)) : []));
  };
  const fly = p => {
    picked = p; center = {lat: p.lat, lon: p.lon}; zoom = Math.max(zoom, 15); draw(); people();
    if (!histOf.has(p.id) && typeof haWS === 'function') {            // the last day of the picked one: where it has been (the path) and when it came and went (the activity list)
      histOf.set(p.id, []);
      Promise.resolve().then(() => haWS({type: 'history/history_during_period', start_time: new Date(Date.now() - 24 * 36e5).toISOString(), entity_ids: [p.id], minimal_response: false, no_attributes: false, significant_changes_only: false}))
        .then(r => { const rows = r[p.id] || []; histOf.set(p.id, rows); const pts = rows.filter(x => x.a?.latitude != null).map(x => [x.a.latitude, x.a.longitude]); if (pts.length > 1) trailOf.set(p.id, pts); if (picked === p) { draw(); people(); } })
        .catch(() => histOf.delete(p.id));
    }
  };
  const flyZone = z => { picked = null; center = {lat: z.lat, lon: z.lon}; zoom = Math.max(zoom, 16); draw(); people(); };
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

  // the side list has three tabs like Home Assistant's: People, Devices and Zones
  const avatar = (p, i) => p.picture ? el('img', {className: 'mapavatar', src: p.picture, alt: ''}) : el('span', {className: 'mapavatar letter', textContent: p.name.slice(0, 1), style: `background:${TINTS[i % TINTS.length]}`});
  const entry = (p, i, detail, onclick) => { const b = el('button', {className: 'mapitem' + (picked === p ? ' on' : ''), onclick}, avatar(p, i), el('span', {}, el('b', {textContent: p.name}), el('small', {textContent: detail}))); b.style.borderLeft = `4px solid ${TINTS[i % TINTS.length]}`; return b; };
  const ago = iso => since(iso) + ' ago';
  const stateName = s => s === 'not_home' ? 'Away' : s === 'home' ? 'Home' : s;
  const detail = (p, i) => {
    const rows = histOf.get(p.id) || [], acts = [];
    for (const r of rows) { const name = stateName(r.s); if (!acts.length || acts[acts.length - 1].name !== name) acts.push({name, at: new Date((r.lu ?? r.lc ?? 0) * 1000)}); }
    acts.reverse();
    const rowFor = a => {
      const z = (snap.zones || []).find(z => z.name === a.name || (z.home && a.name === 'Home'));
      return el('div', {className: 'mapact' + (z ? ' zone' : '')}, z ? el('span', {className: 'mapavatar zoneav'}, iconEl(z.icon || (z.home ? 'mdi:home' : 'mdi:map-marker'))) : el('i', {className: 'line'}),
        el('span', {}, el('b', {textContent: a.name}), el('small', {textContent: `${timeText(a.at)} · ${ago(a.at.toISOString())}`})));
    };
    const shown = list.dataset.more === p.id ? acts : acts.slice(0, 6);
    return el('div', {className: 'mapdetail'},
      el('div', {className: 'maphead'}, button('‹', () => { picked = null; people(); draw(); }, false, 'mapback'), avatar(p, i),
        el('span', {}, el('b', {textContent: p.name}), el('small', {textContent: [whereText(p), p.since && ago(p.since)].filter(Boolean).join(' · ')}))),
      el('div', {className: 'maplist'}, el('h5', {textContent: 'Activity'}), ...(acts.length ? shown.map(rowFor) : [el('p', {textContent: histOf.has(p.id) ? 'Loading the day…' : 'No activity.'})]),
        ...(acts.length > 6 && list.dataset.more !== p.id ? [button('Show More', () => { list.dataset.more = p.id; people(); })] : [])));
  };
  const people = () => {
    if (picked && (tab === 'people' || tab === 'devices')) { const pool = tab === 'people' ? known : snap.trackers || []; list.replaceChildren(detail(picked, Math.max(0, pool.indexOf(picked)) + (tab === 'devices' ? 2 : 0))); return; }
    const tabs = el('div', {className: 'maptabs'}, ...[['people', 'People'], ['devices', 'Devices'], ['zones', 'Zones']].map(([id, name]) => button(name, () => { tab = id; picked = null; people(); draw(); }, tab === id)));
    let items;
    if (tab === 'people') items = [...known.map((p, i) => {
      const away = home && !isHome(p) ? ` · ${miles(home, p).toFixed(1)} mi from home` : '';
      return entry(p, i, [whereText(p) + away, p.since && 'For ' + since(p.since), p.battery != null && `Battery ${round(p.battery)}%`].filter(Boolean).join(' · '), () => fly(p));
    }), ...watchedPeople().filter(p => p.lat == null).map(p => entry(p, 0, 'No location', null))];
    else if (tab === 'devices') items = (snap.trackers || []).map((p, i) => entry(p, i + 2, [whereText(p), p.since && 'For ' + since(p.since), p.battery != null && `Battery ${round(p.battery)}%`].filter(Boolean).join(' · '), () => fly(p)));
    else items = (snap.zones || []).map((z, i) => { const b = el('button', {className: 'mapitem'}, el('span', {className: 'mapavatar zoneav'}, iconEl(z.icon || (z.home ? 'mdi:home' : 'mdi:map-marker'))), el('span', {}, el('b', {textContent: z.name}), el('small', {textContent: z.radius ? Math.round(z.radius * 3.281) + ' ft radius' : ''}))); b.onclick = () => flyZone(z); return b; });
    list.replaceChildren(tabs, el('div', {className: 'maplist'}, ...(items.length ? items : [el('p', {textContent: tab === 'devices' ? 'No trackers report a position.' : 'Nothing here.'})])));
  };

  view.append(tiles, over, marks,
    el('div', {className: 'mapbuttons'}, button('+', () => zoomBy(1)), button('−', () => zoomBy(-1)), button('Everyone', fitAll),
      button('Home', () => { if (home) { picked = null; center = home; zoom = 17; draw(); people(); } }),
      button("Today's Path", e => { trails = !trails; e.target.classList.toggle('on', trails); draw(); }, trails),
      button('Light Map', e => { dark = !dark; e.target.classList.toggle('on', !dark); draw(); })),
    el('small', {className: 'credit', textContent: '© OpenStreetMap contributors'}));
  page.replaceChildren(el('div', {className: 'mappage'}, view, list));
  fitAll();
}
