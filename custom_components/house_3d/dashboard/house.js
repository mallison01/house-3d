// Whole house, single rooms and the property: the straight-down renders with doors and devices drawn over them.
// Everything is in plan units (x east, y south), the same as devices.json.


const ICONS = {smoker: '🍖', light: '💡', fan: '🌀', cover: '🪟', camera: '📷', climate: 'mdi:thermostat', plug: '🔌', purifier: '🍃', speaker: '🔊', tv: '📺',
  door: '🚪', motion: '🚶', leak: '💧', sensor: '📈', lock: '🔒', vacuum: '🤖'};
const inRects = (p, rects, pad = 8) => rects.some(([x0, y0, x1, y1]) => p[0] >= x0 - pad && p[0] <= x1 + pad && p[1] >= y0 - pad && p[1] <= y1 + pad);
const inHouse = p => p[0] >= 168 && p[0] <= 1216 && p[1] >= 226 && p[1] <= 1093;

// Which room a device is in: the one the owner set on the placement page, else (if chosen in Edit) its Home Assistant area, else where it sits on the map

const areaOf = d => d.entities.map(e => snap.areas?.[e]).find(Boolean);
const geometryRoom = d => {
  const p = d.points[0];
  const r = CONFIG.rooms.find(r => r.rects && inRects(p, r.rects) && !inRects(p, CONFIG.commonRects, -1));
  return r ? r.id : inRects(p, CONFIG.commonRects) ? 'common' : inHouse(p) ? null : 'outside';
};
const roomKeyOf = d => d.room || (layout.roomsFrom === 'hass' && CONFIG.areaRooms[areaOf(d)]) || geometryRoom(d);
// a camera mounted on an outside wall is also an outside camera: it shows on the Outside picture too
const exteriorCamera = d => {
  if (d.kind !== 'camera' || !d.points.length) return false;
  const p = d.points[0], rooms = [...CONFIG.rooms.filter(r => r.rects).flatMap(r => r.rects), ...(CONFIG.commonRects || [])], inside = ([x, y]) => rooms.some(([a, b, c, e]) => x >= a && x <= c && y >= b && y <= e);
  if (!inside(p)) return true;                                                  // outside the rooms altogether
  const m = CONFIG.view3d.exteriorCameraMargin ?? 30, yaw = (typeof v3CamYaw === 'function' ? v3CamYaw(d, p) : 0) * Math.PI / 180;
  return !inside([p[0] + Math.cos(yaw) * m, p[1] + Math.sin(yaw) * m]);          // on a wall and looking out, not into the room
};
function devicesIn(devices, roomId) {
  const whole = (!CONFIG.rooms.some(r => r.id === roomId) && roomId !== 'common') || roomId === 'house';
  return devices.filter(d => d.points.length && (roomId === 'common' ? roomKeyOf(d) === 'common' && !exteriorCamera(d) : whole ? roomKeyOf(d) !== 'outside' : roomId === 'outside' ? roomKeyOf(d) === roomId || exteriorCamera(d) : roomKeyOf(d) === roomId && !exteriorCamera(d)));   // a camera that looks out from a room's wall belongs to Outside
}
// the devices of a room in the order the owner chose in Edit (Edit > Devices in This Room)
const inOrder = (roomId, list) => arranged(list.map(d => ({id: d.id, d})), orderOf('tiles:' + roomId), true).map(x => x.d);

// doors that report their state: wall axis, position, opening, hinge end, which side the leaf swings to

const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.append(e);
  return e;
}
const label = (g, x, y, text, size, cls = 'plantext') => { const t = svg('text', {x, y, class: cls, 'font-size': size}, g); t.textContent = text; return t; };

// a ceiling-hung shop dust filter: a box with pleated filter slats, air streaming through when it runs
function drawDustFilter(g, d, x, y, view, tap) {
  const open = tap;
  const speed = S(CONFIG.filterFan.switch).state !== 'on' ? 0 : {Low: 1, Medium: 2}[S(CONFIG.filterFan.speed).state] || 3;
  const holder = svg('g', {transform: seen(view, d, x, y), class: 'fan dust' + (speed ? ' on' : '') + (open ? ' tap' : '')}, g);
  if (tap) pressable(holder, tap.open, tap.toggle);
  svg('rect', {x: -30, y: -17, width: 60, height: 34, rx: 4, class: 'box'}, holder);
  for (let i = -3; i <= 3; i++) svg('line', {x1: i * 7.5, y1: -12, x2: i * 7.5, y2: 12, class: 'slat'}, holder);
  if (speed) holder.style.setProperty('--flow', `${[0, 2.4, 1.4, 0.7][speed]}s`);
}
// a turning fan under its marker: blades for ceiling fans, a vent for exhaust fans
// where a flat shape goes when the room is seen from an angle: moved, and squashed to lie on the floor
const seen = (view, d, x, y) => {
  if (!view) return `translate(${x} ${y})`;
  const [px, py] = view.at(x, y, Math.min(d.z || 0, 8));
  return `translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${view.k.toFixed(3)} ${(view.k * view.flat).toFixed(3)})`;
};
// gradients for the fans, added to the picture once
function fanDefs(root) {
  if (!root || root.querySelector('#fanblade')) return;
  const defs = svg('defs', {}, root);
  const grad = (id, type, attrs, stops) => { const gr = svg(type, {id, ...attrs}, defs); stops.forEach(([o, c]) => svg('stop', {offset: o, 'stop-color': c}, gr)); };
  grad('fanblade', 'linearGradient', {x1: 0, y1: 0, x2: 0, y2: 1}, [[0, '#f4f6fb'], [0.55, '#c3cbdb'], [1, '#8e99ae']]);
  grad('fanspin', 'radialGradient', {cx: '50%', cy: '50%', r: '50%'}, [[0, '#00000000'], [0.35, '#00000022'], [0.8, '#00000030'], [1, '#00000000']]);
  grad('fanhub', 'radialGradient', {cx: '35%', cy: '30%', r: '75%'}, [[0, '#6b7385'], [1, '#1d212b']]);
}
// ---------------- fan motion: one turning angle per fan, kept between redraws, with a slow start and stop ----------------
// rate is turns in radians a second: 2.5 low, 5 medium, 9 high (an exhaust fan always 9). The picture is redrawn often; the angle and speed live here,
// so a redraw never restarts the blades, and a fan eases up to speed and down to a stop instead of jumping.
const fanMotion = new Map();
let fanLoop = 0, fanThen = 0;
const fanRate = (percent, exhaust) => !percent ? 0 : exhaust ? 9 : percent > 80 ? 9 : percent > 45 ? 5 : 2.5;
function fanFrame(now) {
  const dt = Math.min(0.05, (now - fanThen) / 1000); fanThen = now;
  let busy = false;
  for (const m of fanMotion.values()) {
    m.shown += (m.rate - m.shown) * Math.min(1, dt * 1.5);
    if (Math.abs(m.shown) < 0.05 && !m.rate) m.shown = 0;
    m.angle = (m.angle + m.shown * dt) % (Math.PI * 2);
    const deg = (m.angle * 180 / Math.PI).toFixed(2), blur = Math.min(1, m.shown / 4);       // above a certain speed the blades blur into a soft disc
    for (const n of m.nodes) {
      if (!n.spin.isConnected) { m.nodes.delete(n); continue; }
      n.spin.setAttribute('transform', `rotate(${deg})`);
      if (n.disc) { n.disc.style.opacity = blur; n.disc.style.display = blur > 0.02 ? 'block' : 'none'; }
      if (n.shadow) { n.shadow.style.opacity = 1 - blur; n.shadow.setAttribute('transform', `${n.shadow.dataset.t} rotate(${deg})`); }
    }
    if (m.shown || m.rate) busy = true;
  }
  fanLoop = busy ? requestAnimationFrame(fanFrame) : 0;
}
function bindSpin(key, rate, spin, shadow, disc) {
  const m = fanMotion.get(key) || {rate: 0, shown: 0, angle: Math.random() * 6.28, nodes: new Set()};
  fanMotion.set(key, m);
  m.rate = rate;
  m.nodes.add({spin, shadow, disc});
  const deg = (m.angle * 180 / Math.PI).toFixed(2), blur = Math.min(1, m.shown / 4);          // a fresh drawing starts exactly where the last one was
  spin.setAttribute('transform', `rotate(${deg})`);
  if (disc) { disc.style.opacity = blur; disc.style.display = blur > 0.02 ? 'block' : 'none'; }
  if (shadow) { shadow.style.opacity = 1 - blur; shadow.dataset.t = shadow.getAttribute('transform') || ''; shadow.setAttribute('transform', `${shadow.dataset.t} rotate(${deg})`); }       // each blade's shadow turns with its blade
  if (!fanLoop && (m.rate || m.shown)) { fanThen = performance.now(); fanLoop = requestAnimationFrame(fanFrame); }
}
function drawFan(g, d, x, y, view, tap) {
  if (filterFan(d)) return drawDustFilter(g, d, x, y, view, tap);
  const open = tap;
  const id = filterFan(d) ? CONFIG.filterFan.switch : fanEntityOf(d);
  if (!id) return;
  const s = S(id), speed = s.state !== 'on' ? 0 : filterFan(d) ? {Low: 33, Medium: 66}[S(CONFIG.filterFan.speed).state] ?? 100 : s.percentage ?? 100;
  const exhaust = /exhaust/.test(id), r = d.size || (exhaust ? 12 : filterFan(d) ? 14 : 52), count = exhaust ? 6 : filterFan(d) ? 3 : 5;
  const holder = svg('g', {transform: seen(view, d, x, y), class: 'fan' + (speed ? ' on' : '') + (open ? ' tap' : '')}, g);
  if (tap) pressable(holder, tap.open, tap.toggle);
  if (filterFan(d)) svg('rect', {x: -26, y: -26, width: 52, height: 52, rx: 6, class: 'box'}, holder);   // a box filter with a small fan inside
  fanDefs(g.ownerSVGElement);
  const shadow = svg('g', {class: 'shadowblades', transform: `translate(${(r * 0.03).toFixed(1)},${(r * 0.07).toFixed(1)})`}, holder);   // still: each blade casts its own shadow
  if (!exhaust) svg('circle', {r: r * 0.98, class: 'shadowdisc'}, holder);                                                       // spinning: they blur into a soft disc
  const spin = svg('g', {class: 'blades'}, holder);
  if (exhaust) svg('circle', {r, class: 'vent'}, spin);
  if (exhaust) {                                                  // a round grille with a swept impeller behind it
    svg('circle', {r: r * 0.86, class: 'ring'}, holder);
  }
  for (let i = 0; i < count; i++) {
    const deg = i * 360 / count, L = (f) => (r * f).toFixed(1);
    // a ceiling fan blade is a long rounded paddle on a short iron; an exhaust fan impeller blade is short and swept
    const path = exhaust
      ? `M${L(0.18)},${L(-0.04)} C${L(0.45)},${L(-0.30)} ${L(0.78)},${L(-0.26)} ${L(0.82)},${L(0.02)} C${L(0.6)},${L(-0.04)} ${L(0.4)},${L(0.1)} ${L(0.18)},${L(0.1)} Z`
      : `M${L(0.2)},${L(-0.075)} C${L(0.45)},${L(-0.135)} ${L(0.8)},${L(-0.155)} ${L(0.95)},${L(-0.1)} Q${L(1.01)},0 ${L(0.95)},${L(0.1)} C${L(0.8)},${L(0.155)} ${L(0.45)},${L(0.135)} ${L(0.2)},${L(0.075)} Z`;
    svg('path', {d: path, transform: `rotate(${deg})`}, shadow);
    const blade = svg('g', {transform: `rotate(${deg})`, class: 'bladeg'}, spin);
    if (!exhaust) svg('rect', {x: r * 0.1, y: -r * 0.03, width: r * 0.16, height: r * 0.06, rx: r * 0.02, class: 'iron'}, blade);
    svg('path', {d: path, class: 'blade'}, blade);
    if (!exhaust) svg('path', {d: `M${L(0.2)},0 L${L(0.45)},0 C${L(0.8)},${L(0.01)} ${L(0.9)},${L(0.02)} ${L(0.95)},${L(0.01)} Q${L(1.01)},${L(0.02)} ${L(0.95)},${L(0.1)} C${L(0.8)},${L(0.155)} ${L(0.45)},${L(0.135)} ${L(0.2)},${L(0.075)} Z`, class: 'bladelow'}, blade);   // the pitched, shaded half
    if (!exhaust) svg('path', {d: `M${L(0.3)},${L(-0.02)} L${L(0.9)},${L(-0.035)}`, class: 'bladeshine'}, blade);
  }
  svg('circle', {r: r * (exhaust ? 0.2 : 0.17), class: 'hub'}, holder);                       // motor housing, with a small cap on top
  const lamp = lightEntityOf(d), lit = lamp && S(lamp).state === 'on';                           // the glass bowl under the fan glows when its light is on
  svg('circle', {r: r * (exhaust ? 0.09 : 0.085), cx: -r * 0.03, cy: -r * 0.03, class: 'hubcap' + (lit ? ' lit' : '')}, holder);
  bindSpin(id, fanRate(speed, exhaust), spin, shadow, holder.querySelector('.shadowdisc'));
}

function drawDoors(g, unit) {
  for (const d of CONFIG.doors) {
    const open = S(d.sensor).state === 'on';
    const p = t => d.axis === 'y' ? [d.at, t] : [t, d.at];
    const hinge = d.hinge ? d.b : d.a, other = d.hinge ? d.a : d.b;
    const [hx, hy] = p(hinge), [ox, oy] = p(other);
    const width = d.b - d.a, dir = Math.sign(other - hinge), angle = 75 * Math.PI / 180;
    const along = Math.cos(angle) * width * dir, away = Math.sin(angle) * width * d.side;
    const [tx, ty] = !open ? [ox, oy] : d.axis === 'y' ? [hx + away, hy + along] : [hx + along, hy + away];
    if (open) svg('line', {x1: hx, y1: hy, x2: ox, y2: oy, class: 'gap'}, g);
    svg('line', {x1: hx, y1: hy, x2: tx, y2: ty, class: 'door' + (open ? ' open' : '')}, g);
    svg('title', {}, g.lastChild).textContent = `${d.name}: ${open ? 'Open' : 'Closed'}`;
  }
  // the overhead garage door: a bar when closed, the raised panel inside the garage when open
  const up = S(CONFIG.garageDoor).state !== 'closed';
  if (up) {
    svg('line', {x1: 170, y1: 710, x2: 170, y2: 1040, class: 'gap'}, g);
    svg('rect', {x: 186, y: 712, width: 120, height: 326, class: 'raised'}, g);
    label(g, 246, 704, 'Door Open', 15 * unit, 'plantext warn');
  } else svg('line', {x1: 170, y1: 712, x2: 170, y2: 1038, class: 'door'}, g);
}
// dishwasher, washer and dryer: the door drawn open or closed, and a small status tag
function drawAppliances(g, unit, redraw) {
  const [dishwasher, washer, dryer] = CONFIG.appliances.map(applianceState);
  if (dishwasher.open) svg('rect', {x: 1124, y: 307, width: 46, height: 41, class: 'flap'}, g);
  if (washer.open) { svg('rect', {x: 679, y: 960, width: 42, height: 34, class: 'drum'}, g); svg('rect', {x: 679, y: 995, width: 42, height: 10, class: 'flap'}, g); }
  if (dryer.open) svg('rect', {x: 624, y: 932, width: 38, height: 27, class: 'flap'}, g);
  applianceTags(g, unit, null, ['Dishwasher', 'Dryer', 'Washer'], 11.5, redraw);
}
// the status tags. In an angled view they sit above the machine and say the door too, since the drawn door is not there
function applianceTags(g, unit, cam, names, size = 11.5, redraw = null) {
  const at = {Dishwasher: [1140, 372], Dryer: [643, 918], Washer: [704, 918]};
  CONFIG.appliances.forEach((a, i) => {
    if (!names.includes(a.name)) return;
    const state = applianceState(a), name = a.name;
    const moved = layout.tagAt?.[name], home = moved || at[name];      // Edit lets each tag be dragged elsewhere
    const [x, y] = cam ? cam.at(...home, 3.5) : home;
    const text = cam ? `${name} · ${state.text}${state.open ? ' · Door Open' : ''}` : state.text;
    const sz = size * unit, w = Math.max(text.length, 5) * sz * 0.6 + sz;
    const lift = cam && !moved ? (name === 'Dryer' ? -1.3 : name === 'Washer' ? 1.3 : 0) * sz : 0;
    const tag = svg('g', {class: 'tag ' + state.kind}, g);
    tag.onpointerdown = e => {
      if (!editing) return;
      e.preventDefault(); e.stopPropagation();
      const root = g.ownerSVGElement, raw = m => new DOMPoint(m.clientX, m.clientY).matrixTransform(root.getScreenCTM().inverse()), from = raw(e);
      const move = m => { const p = raw(m); tag.setAttribute('transform', `translate(${p.x - from.x} ${p.y - from.y})`); };
      addEventListener('pointermove', move);
      addEventListener('pointerup', m => {
        removeEventListener('pointermove', move);
        if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 6) return tag.removeAttribute('transform');
        const p = raw(m), sx = x + p.x - from.x, sy = y + lift + p.y - from.y, at3 = cam ? cam.back(sx, sy, 3.5) : [sx, sy];
        (layout.tagAt ||= {})[name] = at3.map(Math.round);
        saveLayout(); redraw?.();
      }, {once: true});
    };
    svg('title', {}, tag).textContent = `${name}: ${state.text}, door ${state.open ? 'open' : 'closed'}`;
    svg('rect', {x: x - w / 2, y: y + lift - sz, width: w, height: sz * 1.5, rx: sz * 0.7}, tag);
    label(tag, x, y + lift + sz * 0.12, text, sz);
  });
}

// ---------------- the rendered lighting ----------------
// A night picture, the day picture faded over it, then one rendered picture per light added on top of both,
// so a room is bright exactly where its own lights reach. Shaded windows let daylight in as far as they are open.
let plans, glows;
const openness = id => { const s = S(id); return s.current_position != null ? s.current_position / 100 : s.state === 'closed' ? 0 : 1; };
function houseLighting(root, devices, outside, plan, pack) {
  const place = {preserveAspectRatio: 'none'};
  const picture = (href, box, parent, add) => svg('image', {href, x: box.x ?? box.x0, y: box.y ?? box.y0, width: box.w, height: box.h, ...place, ...add}, parent);
  const defs = svg('defs', {}, root);
  let sunlit, dusk;
  const whole = pack && {x: 0, y: 0, w: pack.res[0], h: pack.res[1]};
  if (pack) {                                       // a room seen from an angle: its own night and day pictures
    picture(`${pack.dir}/night.webp`, whole, root);
    sunlit = picture(`${pack.dir}/day.webp`, whole, root);
  } else if (outside) {
    picture(modelUrl('planProperty'), plan, root);
    dusk = svg('rect', {x: plan.x0, y: plan.y0, width: plan.w, height: plan.h, fill: '#050a1e'}, root);
  } else {
    picture(modelUrl('houseNight'), plan, root);
    sunlit = picture(modelUrl('planHouse'), plan, root);
  }
  const added = svg('g', {class: 'glows'}, root);
  const lamps = pack ? pack.lights.map(l => ({...l, node: picture(`${pack.dir}/${l.file}`, whole, added, {opacity: 0})}))
    : glows.lights.map(l => ({...l, node: picture(`img/house/${l.file}`, l, added, {opacity: 0})}));
  // Seen from an angle the whole house has its walls cut low, so a light's picture reaches over them into the next room and the yard.
  // Each light is cut to the room it is in (the walls' height included); a light in no room is kept inside the house.
  if (pack && pack.dir.endsWith('/house')) {
    const cam = cameraOf(pack), hull = pts => {
      const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const half = list => { const h = []; for (const q of list) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
      return [...half(p), ...half([...p].reverse())];
    };
    const rectsOf = key => key === 'common' ? CONFIG.commonRects : CONFIG.rooms.find(r => r.id === key)?.rects;
    const allRects = [...CONFIG.commonRects, ...CONFIG.rooms.filter(r => r.rects).flatMap(r => r.rects)];
    const clips = {};
    for (const l of lamps) {
      const d = devices.find(x => x.id === l.id), key = d ? roomKeyOf(d) : null;
      if (key === 'outside') continue;
      const rects = (key && rectsOf(key)) || allRects, name = 'clip-' + (key && rectsOf(key) ? key : 'house');
      if (!clips[name]) {
        const c = svg('clipPath', {id: name}, defs);
        for (const [a, b, e, f] of rects) {
          const corners = [[a - 6, b - 6], [e + 6, b - 6], [e + 6, f + 6], [a - 6, f + 6]];
          svg('polygon', {points: hull([...corners.map(q => cam.at(q[0], q[1], 0)), ...corners.map(q => cam.at(q[0], q[1], 4.8))]).map(q => q.map(v => v.toFixed(1)).join(',')).join(' ')}, c);
        }
        clips[name] = true;
      }
      l.node.setAttribute('clip-path', `url(#${name})`);
    }
  }
  // outside lights (eaves, porch, sconces) have no rendered picture, so each glows as a soft circle where it is, on every view that shows the outside
  const out = (() => {
    const v3 = CONFIG.view3d, k = v3.feetPerPlanUnit || 1, cam = pack ? cameraOf(pack) : null, list = [];
    for (const d of outside ? devices.filter(x => x.kind === 'light' && x.points?.length && roomKeyOf(x) === 'outside') : []) {
      if (d.points.length > 1) {                       // a string of lights (eaves, trim): one soft glowing line along its path, like the cabinet strips
        const f = svg('filter', {id: `outblur-${d.id.replace(/\W/g, '_')}`, x: '-20%', y: '-20%', width: '140%', height: '140%'}, defs);
        svg('feGaussianBlur', {stdDeviation: Math.max(2, (v3.stringGlowSizeFt ?? 1.8) / k * 0.35)}, f);
        const pts = [...d.points, ...(d.closed ? [d.points[0]] : [])].map(([x, y]) => (cam ? cam.at(x, y, Math.min(d.z || 0, 8.5)) : [x, y]).join(',')).join(' ');
        list.push({d, stops: [], line: svg('polyline', {points: pts, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-width': Math.max(3, (v3.stringGlowSizeFt ?? 1.8) / k * 0.9), filter: `url(#outblur-${d.id.replace(/\W/g, '_')})`, opacity: 0, 'pointer-events': 'none'}, added)});
        continue;
      }
      d.points.forEach(([x, y], i) => {
      const at = cam ? cam.at(x, y, Math.min(d.z || 0, 8.5)) : [x, y], edge = cam ? cam.at(x + 1, y, Math.min(d.z || 0, 8.5)) : [x + 1, y];
      const r = (v3.outsideHaloSize ?? 2.5) / k * Math.max(0.2, Math.hypot(edge[0] - at[0], edge[1] - at[1])), id = `outglow-${d.id.replace(/\W/g, '_')}-${i}`;
      const g = svg('radialGradient', {id}, defs), stop = svg('stop', {offset: '0%', 'stop-color': '#ffe2b0', 'stop-opacity': 1}, g);
      svg('stop', {offset: '100%', 'stop-color': '#ffe2b0', 'stop-opacity': 0}, g);
      list.push({d, stops: [...g.children], node: svg('circle', {cx: at[0], cy: at[1], r, fill: `url(#${id})`, opacity: 0, 'pointer-events': 'none'}, added)});
      });
    }
    return list;
  })();
  const windows = (pack ? [] : glows.windows).map(w => ({...w, node: picture(`img/house/${w.file}`, w, added, {opacity: 0})}));
  const tint = color => {
    const id = 'tint' + color.slice(1);
    if (!defs.querySelector('#' + id)) {
      const [r, g, b] = [1, 3, 5].map(i => (parseInt(color.slice(i, i + 2), 16) / 255).toFixed(3));
      const f = svg('filter', {id, 'color-interpolation-filters': 'sRGB'}, defs);
      svg('feColorMatrix', {type: 'matrix', values: `${r} 0 0 0 0 0 ${g} 0 0 0 0 0 ${b} 0 0 0 0 0 1 0`}, f);
    }
    return `url(#${id})`;
  };
  // daylight white unless a real color has been chosen
  const colorOf = id => {
    const s = S(id), rgb = s.rgb_color;
    if (s.picked) return s.picked;
    return rgb && Math.max(...rgb) - Math.min(...rgb) > 90 ? '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('') : null;
  };
  return () => {
    const day = outsideNow().light;
    sunlit?.setAttribute('opacity', (day * 0.9).toFixed(3));
    dusk?.setAttribute('opacity', ((1 - day) * 0.68).toFixed(3));
    for (const l of lamps) {
      const d = devices.find(x => x.id === l.id);
      const on = CONFIG.kitchenLights.includes(l.entity) ? S(l.entity).state === 'on' : d && deviceLight(d).on();
      const level = (S(l.entity).brightness ?? 255) / 255;
      const lo = CONFIG.glowMin ?? 0.35;
      l.node.setAttribute('opacity', on ? Math.min(1, (CONFIG.glowStrength ?? 1) * (lo + (1 - lo) * level) * (1 - 0.45 * day)).toFixed(3) : 0);
      const color = on && colorOf(l.entity);
      if (color) l.node.setAttribute('filter', tint(color)); else l.node.removeAttribute('filter');
    }
    for (const w of windows) w.node.setAttribute('opacity', (openness(w.id) * day * 0.55).toFixed(3));
    for (const o of out) {
      const ids = o.d.entities.filter(e => e.startsWith('light.') && !e.includes('_segment_') && snap.states[e]), lit = ids.filter(e => S(e).state === 'on');
      const level = lit.length ? (S(lit[0]).brightness ?? 255) / 255 : 0, lo = CONFIG.glowMin ?? 0.35, col = (lit[0] && colorOf(lit[0])) || '#ffe2b0';
      o.stops.forEach(t => t.setAttribute('stop-color', col));
      if (o.line) { o.line.setAttribute('stroke', col); o.line.setAttribute('opacity', lit.length ? Math.min(1, (CONFIG.glowStrength ?? 1) * (lo + (1 - lo) * level) * (0.35 + 0.65 * (1 - day))).toFixed(3) : 0); continue; }
      o.node.setAttribute('opacity', lit.length ? Math.min(1, (CONFIG.glowStrength ?? 1) * (lo + (1 - lo) * level) * (CONFIG.view3d.outsideGroundStrength ?? 0.35) * (0.35 + 0.65 * (1 - day))).toFixed(3) : 0);
    }
  };
}
// shades drawn on their windows: the longer the bar, the further down
function drawShades(g, devices) {
  for (const w of glows.windows) {
    const shut = 1 - openness(w.id), mid = (w.a + w.b) / 2, half = (w.b - w.a) / 2;
    const p = t => w.axis === 'x' ? [t, w.at] : [w.at, t];
    const line = (from, to, cls) => { const [x1, y1] = p(from), [x2, y2] = p(to); return svg('line', {x1, y1, x2, y2, class: cls}, g); };
    line(w.a, w.b, 'window');
    if (shut > 0.02) line(mid - half * shut, mid + half * shut, 'shade');
    const hit = line(w.a, w.b, 'windowhit');
    svg('title', {}, hit).textContent = `${S(w.id).friendly_name || 'Shade'}: ${Math.round((1 - shut) * 100)}% open`;
    const d = devices.find(x => x.entities.includes(w.id));
    if (d) hit.onclick = e => { e.stopPropagation(); deviceCard(d, e.clientX, e.clientY); };
  }
}

// ---------------- one lights button per room ----------------
// An individual light only shows its glow. The room gets one 💡 button (Edit moves it) that opens every light in it.
// A device can override this on the placement page: show: true always shows its button, show: false never does.
const isFixture = d => d.kind === 'light' && !fanLight(d);
const fixtureShown = d => d.show === true || (d.show == null && !!layout.showAll);
// Is a device's button on the map? Sensors are left off unless asked for; single lights show only when Show Every Light Button is on
const OFF_KINDS = ['sensor', 'motion', 'leak', 'door'];
// A hidden leak, motion or door sensor pops up on the map while it is active (door open), unless that device is set to Hide. Appliance doors stay quiet
// A sensor that flips on and off all the time stays shown for CONFIG.motionHoldSec after it last fired, so its button does not blink.
const heldUntil = {};
let heldTimer = 0;
// motion is not drawn on the maps at all: it shows in the side column under Open or Active (activeNow), for the same hold time
const alerting = d => d.kind !== 'motion' && activeNow(d);
const activeNow = d => {
  if (d.show === false || !['motion', 'leak', 'door'].includes(d.kind) || /dishwasher|washer|dryer/i.test(d.name)) return false;
  const now = Date.now(), hold = (CONFIG.motionHoldSec ?? 20) * 1000;
  if (d.entities.some(e => e.startsWith('binary_sensor.') && S(e).state === 'on')) { heldUntil[d.id] = now + hold; return true; }
  if (!(heldUntil[d.id] > now)) return false;
  clearTimeout(heldTimer); heldTimer = setTimeout(() => changed(), heldUntil[d.id] - now + 50);       // look again when the hold runs out
  return true;
};
const onMap = d => d.show === true || (d.show == null && (isFixture(d) ? !!layout.showAll : !OFF_KINDS.includes(d.kind) || alerting(d)));
const MARK_AT = {common: [950, 520], outside: [660, 1185]};
let zoneDraw = null;                                                                   // {z, key} while the owner clicks out the corners of a polygon area
let addLightButton = null, addZoneButton = null, tileItems = null, tileKey = '';                         // set by the view on screen when it can have light buttons added
// A view's light buttons: each opens some of the lights in it. the owner edits the list; until then every room has one for all its lights
// and the common area has one each for the living room, kitchen and dining area. cands: [{id, name}]
// The light buttons of one place (a room, the common area or the outside), built here for BOTH the plan and the 3D page so they can never differ:
// [{key, g, cands, title, members, tapped, at}]. pool: the devices that may be on a button; lit: the picture's lights (common area); inGroup: Set of grouped device ids.
function lightButtonList(key, devices, pool, lit, inGroup) {
  if (key === 'common') {                       // the common area's buttons are made of the lights in its picture
    const real = lit.filter(l => !isPartner(l)), cands = real.map(l => ({id: l.layer, name: l.name}));
    const deviceOf = id => { const l = real.find(x => x.layer === id); return l && devices.find(d => l.entities.some(e => d.entities.includes(e))); };
    return lightGroups(key, cands).map(g => {
      const members = g.lights.map(deviceOf).filter(Boolean), spots = members.filter(d => d.points.length).map(d => d.points[0]);
      const mid = spots.length ? [Math.round(spots.reduce((t, p) => t + p[0], 0) / spots.length), Math.round(spots.reduce((t, p) => t + p[1], 0) / spots.length)] : markAt(key);
      return {key, g, cands, title: g.name, members, tapped: tapOnly(g, g.lights, deviceOf), at: layout.houseAt?.[g.id] || mid};
    });
  }
  // every light and fan that can go on a button, also a light that is combined into a fan (a fan only counts while it has a light)
  const group = pool.filter(d => d.points.length && roomKeyOf(d) === key).filter(d => isFixture(d) || (d.kind === 'fan' && !filterFan(d) && lightItem(d, devices).light));
  const cands = group.map(d => ({id: d.id, name: lampName(d), def: !inGroup.has(d.id)}));
  const of = id => group.find(d => d.id === id || d.entities.includes(id)) || pickedLight(id, devices);
  const out = lightGroups(key, cands).map(g => ({key, g, cands, title: g.name, at: g.at || markAt(key), members: g.lights.map(of).filter(Boolean), tapped: tapOnly(g, g.lights, of)}));
  out.cands = cands;
  return out;
}
// A saved button can name a light that was split or renamed in the picture (the old "cans" is now can_nw, can_ne, can_sw, can_se).
// Such an id stands for every candidate that starts with its stem; an id that matches nothing is dropped. Both views share this.
function healIds(ids, cands) {
  const known = new Set(cands.map(c => c.id)), out = [];
  for (const id of ids) {
    if (known.has(id) || id.includes('.')) { if (!out.includes(id)) out.push(id); continue; }
    const stem = id.replace(/s$/, '') + '_';
    for (const c of cands) if (c.id.startsWith(stem) && !out.includes(c.id)) out.push(c.id);
  }
  return out;
}
function lightGroups(key, cands) {
  const saved = layout.lightGroups?.[key];
  if (saved) {
    if (cands.length) for (const g of saved) {
      const lights = healIds(g.lights, cands);
      if (lights.length) g.lights = lights;
      if (g.tap) { const tap = healIds(g.tap, cands).filter(id => g.lights.includes(id)); if (tap.length && tap.length < g.lights.length) g.tap = tap; else delete g.tap; }
    }
    return saved;
  }
  if (key === 'common') {
    const kind = c => /kitchen|cabinet/i.test(c.name) ? 'kitchen' : /dining/i.test(c.name) ? 'dining' : 'living';
    return [['living', 'Living Room Lights'], ['kitchen', 'Kitchen Lights'], ['dining', 'Dining Lights']]
      .map(([id, name]) => ({id, name, lights: cands.filter(c => kind(c) === id).map(c => c.id)})).filter(g => g.lights.length);
  }
  return [{id: 'all', name: roomTitle(key) + ' Lights', lights: cands.filter(c => c.def !== false).map(c => c.id)}];
}
const keepGroups = (key, cands) => (layout.lightGroups ||= {})[key] ||= JSON.parse(JSON.stringify(lightGroups(key, cands)));
// the lights a tap on a button switches: all of them, or the ones picked in its editor (g.tap)
function tapOnly(g, ids, find) {
  const picked = g.tap ? ids.filter(id => g.tap.includes(id)).map(find).filter(Boolean) : [];
  return picked.length ? picked : ids.map(find).filter(Boolean);
}
function addGroup(key, cands, at, after) {
  const group = {id: 'g' + Date.now().toString(36), name: 'New Lights', lights: [], at};
  keepGroups(key, cands).push(group);
  saveLayout(); after();
  return group;
}
// a device or light entity picked in the button editor that is not one of the room's own lights
const pickedLight = (id, devices) => {
  const d = devices.find(x => x.id === id) || devices.find(x => x.entities.includes(id));
  if (!d) return null;
  return d.kind === 'fan' ? {...d, lightEntity: id.includes('.') ? id : d.entities.find(e => e.startsWith('light.') && !e.includes('_segment_')) || d.lightEntity} : d;
};
function groupEditor(x, y, key, group, cands, after, allDevices = []) {
  const groups = keepGroups(key, cands), mine = groups.find(g => g.id === group.id) || group;
  card(x, y, 'Edit Light Button', (body, redraw) => {
    const name = el('input', {type: 'text', value: mine.name});
    name.onchange = () => { mine.name = name.value.trim() || mine.name; saveLayout(); after(); };
    body.append(el('label', {className: 'slide'}, el('span', {textContent: 'Name'}), name), el('span', {textContent: 'Lights It Controls, in This Order'}));
    const name_of = id => cands.find(c => c.id === id)?.name || (id.includes('.') ? S(id).friendly_name || id : nameOf(allDevices.find(d => d.id === id) || {name: id, kind: ''}));
    const move = (i, by) => () => { const l = [...mine.lights]; l.splice(Math.max(0, i + by), 0, ...l.splice(i, 1)); mine.lights = l; saveLayout(); after(); redraw(); };
    mine.lights.forEach((id, i) => body.append(row(button(name_of(id), () => { mine.lights = mine.lights.filter(x => x !== id); saveLayout(); after(); redraw(); }, true),
      button('▲', move(i, -1)), button('▼', move(i, 1)))));
    // what a tap switches, when tap and hold is on (a hold always opens every light of the button)
    if (mine.lights.length > 1) {
      const some = id => !mine.tap || mine.tap.includes(id);
      body.append(el('span', {textContent: 'A Tap Switches'}), row(button('All Lights', () => { delete mine.tap; saveLayout(); redraw(); }, !mine.tap),
        ...mine.lights.map(id => button(name_of(id), () => {
          const now = mine.tap || [...mine.lights], next = now.includes(id) ? now.filter(x => x !== id) : [...now, id];
          if (!next.length || next.length >= mine.lights.length) delete mine.tap; else mine.tap = next;
          saveLayout(); redraw();
        }, some(id)))));
    }
    body.append(el('span', {textContent: 'Add'}));
    // pick from this room's lights, or search every device and every light entity, as in Home Assistant
    const add = v => { if (!v || mine.lights.includes(v)) return; mine.lights = [...mine.lights, v]; saveLayout(); after(); redraw(); };
    for (const c of cands.filter(c => !mine.lights.includes(c.id))) body.append(button(c.name, () => add(c.id)));
    const taken = new Set(mine.lights);
    body.append(el('label', {className: 'pick'}, el('span', {textContent: 'Icon'}), iconPicker(mine.icon, v => { mine.icon = v || undefined; saveLayout(); after(); })));
    if (allDevices.length) body.append(el('span', {textContent: 'Add a Device'}),
      picker({items: deviceItems(allDevices.filter(d => !taken.has(d.id) && (d.kind === 'light' || d.kind === 'fan' || d.entities.some(e => e.startsWith('light.'))))), placeholder: 'Choose a device…', onpick: add}),
      el('span', {textContent: 'Add a Light Entity'}),
      picker({items: entityItems(['light']).filter(i => !taken.has(i.value)), placeholder: 'Choose an entity…', onpick: add}));
    body.append(careful('Delete This Button', () => { groups.splice(groups.indexOf(mine), 1); saveLayout(); closePop(); after(); }));
  });
}
const markAt = key => layout.marks?.[key] || MARK_AT[key] || (r => [r[2] - 38, r[3] - 38])(CONFIG.rooms.find(r => r.id === key).rects[0]);
const roomTitle = key => key === 'common' ? 'Common Area' : CONFIG.rooms.find(r => r.id === key)?.name || key;
// items: [{name, light}] where light has on(), setOn(), level(), setLevel(), color(), setColor(), colorLabel
// One entry of a light button: a light, a fan, or a ceiling fan with its light (the fan is controlled too)
// a fan with a light is listed as the light it is here: the button controls the light only
const lampName = d => fanLight(d) || membersOf(d).length ? nameOf(d).replace(/ Fan (&|and) Light/i, ' Light').replace(/ Fan Switch$/i, ' Light') : nameOf(d);
function lightItem(d, devices) {
  const parts = [d, ...membersOf(d).map(id => devices.find(o => o.id === id)).filter(Boolean)];
  const lamp = parts.find(p => p.kind === 'light' || fanLight(p)), fan = parts.find(p => p.kind === 'fan' && !filterFan(p) && fanEntityOf(p));
  const fanId = fan && fanEntityOf(fan), light = lamp ? deviceLight(lamp) : null;
  return {name: lampName(d), light, fan: light ? null : fan, fanId: light ? null : fanId, ids: light ? light.ids : fanId ? [fanId] : [], on: () => light ? light.on() : !!fanId && S(fanId).state === 'on',
    setOn: v => light ? light.setOn(v) : fanId && put(fanId, {state: v ? 'on' : 'off', ...(fanHasSpeeds(fanId, fan) ? {percentage: v ? 100 : 0} : {})})};
}
// items: [{name, light}] where light has on(), setOn(), level(), setLevel(), color(), setColor(), colorLabel; lightItem() ones may also carry a fan
function roomLightsCard(x, y, title, items) {
  card(x, y, title, (body, redraw) => {
    const all = v => { items.forEach(i => i.setOn ? i.setOn(v) : i.light.setOn(v)); redraw(); };
    body.append(row(button('All On', () => all(true)), button('All Off', () => all(false))));
    for (const {name, light, fan, fanId} of items) {
      if (light) {
        const on = light.on(), level = light.level();
        const line = el('div', {className: 'ctlrow lightline'}, button(name, () => { light.setOn(!on); redraw(); }, on));
        if (on && light.colorLabel) line.append(el('input', {type: 'color', value: light.color(), title: light.colorLabel, oninput: e => light.setColor(e.target.value)}));
        body.append(line);
        if (on && level != null) body.append(slider('', level, v => light.setLevel(v), 5, 100));
      } else body.append(el('b', {className: 'part', textContent: name}));
      if (fanId) fanControls(body, fanId, redraw, fan);
    }
  });
}

// ---------------- rooms seen from an angle, like the common area ----------------
// img/rooms/<room>/ holds the cut-away pictures; scene.json says where the camera is, so plan positions can be placed on them
const packs = {};
async function roomPack(id) {
  if (!(id in packs)) {
    packs[id] = null;
    if (CONFIG.rooms.some(r => r.id === id)) {
      try { const r = await fetch(`img/rooms/${id}/scene.json`); if (r.ok) packs[id] = {...await r.json(), dir: `img/rooms/${id}`}; } catch { /* not rendered yet */ }
    }
  }
  return packs[id];
}
function cameraOf(pack) {
  const {o, x, y, z} = pack.plane, [rw, rh] = pack.res;
  const a = x[0] * rw, b = y[0] * rw, c = x[1] * rh, d = y[1] * rh;
  const at = (px, py, pz = 0) => [(o[0] + px * x[0] + py * y[0] + pz * z[0]) * rw, (o[1] + px * x[1] + py * y[1] + pz * z[1]) * rh];
  const det = a * d - b * c;
  const back = (sx, sy, pz = 0) => {
    const u = sx - (o[0] + pz * z[0]) * rw, v = sy - (o[1] + pz * z[1]) * rh;
    return [(u * d - b * v) / det, (a * v - c * u) / det];
  };
  // a circle on the floor is an ellipse: wide by k, squashed to flat
  const t = a * a + b * b + c * c + d * d, big = (t + Math.sqrt(Math.max(0, t * t - 4 * det * det))) / 2;
  return {at, back, k: Math.sqrt(big), flat: Math.sqrt(Math.abs(det) ** 2 / big / big)};
}

// ---------------- the page ----------------
// the device tiles of a place: one button per device with its state; tap opens the card, hold flips it
function fillTiles(list, devices, here, roomId) {
  here = here.filter(d => !['door', 'motion', 'leak'].includes(d.kind));       // those are listed under Open or Active when they are

  const order = ['light', 'fan', 'cover', 'climate', 'tv', 'plug', 'purifier', 'speaker', 'vacuum', 'lock', 'door', 'motion', 'leak', 'camera', 'sensor'];
  const stateOf = d => {
    if (d.kind === 'light') return deviceLight(d).on() ? 'On' : 'Off';
    if (d.kind === 'smoker') return smokerLine();
    if (filterFan(d)) return filterState();
    if (goveeBase(d)) { const b = goveeBase(d); return S(`switch.${b}_power_switch`).state === 'on' ? `On · ${FILTER_MODES[S(`select.${b}_mode`).state] || S(`select.${b}_mode`).state}` : 'Off'; }
    const kit = [d, ...membersOf(d).map(id => devices.find(o => o.id === id)).filter(Boolean)];
    const lamp = d.kind === 'fan' && kit.find(p => p.kind === 'light' || fanLight(p));
    if (lamp) return `Light ${deviceLight(lamp).on() ? 'On' : 'Off'} · Fan ${S(fanEntityOf(d) || '').state === 'on' ? 'On' : 'Off'}`;
    const main = d.kind === 'fan' ? fanEntityOf(d) : d.entities.find(e => new RegExp(`^(${{fan: 'fan', cover: 'cover', climate: 'climate', plug: 'switch', purifier: 'switch', tv: 'media_player', speaker: 'media_player'}[d.kind] || 'binary_sensor'})\\.`).test(e));
    if (d.kind === 'climate' && main) return climateLine(main);
    return main && snap.states[main] ? reading(main) : '';
  };
  const natural = [...here].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  tileItems = () => natural.map(d => ({id: d.id, name: nameOf(d)}));
  tileKey = 'tiles:' + roomId;
  const fresh = el('div');
  fresh.append(...arranged(natural.map(d => ({id: d.id, d})), orderOf(tileKey)).map(x => x.d).map(d => {
    const state = stateOf(d);
    const tile = el('button', {className: 'tile' + (/On|^Open$/.test(state) ? ' on' : '')},
      iconEl(d.icon || (fanLight(d) ? ICONS.light : filterFan(d) ? '💨' : ICONS[d.kind] || '•'), undefined, /On|^Open$/.test(state)), el('span', {textContent: nameOf(d).replace(/ (Sensor|Bulb)$/, '')}), el('b', {textContent: state}));
    pressable(tile, e => deviceCard(d, e.clientX, e.clientY), quickToggle(d, devices));
    return tile;
  }));
  // only the tiles whose look changed are replaced (like Home Assistant's own cards), so nothing flashes and the list keeps its scroll place
  const now = [...list.children], next = [...fresh.children];
  if (now.length !== next.length) list.replaceChildren(...next);
  else next.forEach((n, i) => { if (now[i].outerHTML !== n.outerHTML) now[i].replaceWith(n); });
}
let sideTiles = null;        // {key, node}: the device tiles of the place on screen; the side column shows them under Devices
async function houseView(page, devices, roomId, go) {
  plans ??= Object.fromEntries(await Promise.all(['plan_house', 'plan_property'].map(async n => [n, await (await fetch(`img/${n}.json`)).json()])));
  glows ??= await fetch('img/house/layers.json').then(r => r.json()).catch(() => ({lights: [], windows: []}));   // a new install has no light renders yet
  const room = CONFIG.rooms.find(r => r.id === roomId) || CONFIG.rooms[0];
  const outside = room.id === 'outside', plan = outside ? plans.plan_property : plans.plan_house;
  const pack = await roomPack(roomId), cam = pack && cameraOf(pack);
  const tabs = el('div', {className: 'rooms'}, ...arranged(tabItems(), orderOf('tabs')).map(r => roomTab(r, () => r.link ? openLink(r.link, go) : go(r.id), !r.link && r.id === room.id)));
  const holder = el('div', {className: 'planbox'});
  const list = el('div', {className: 'tiles'});
  sideTiles = room.rects || outside ? {key: roomId, node: list} : null;
  page.replaceChildren(tabs, holder);

  const everyHere = () => devicesIn(devices, roomId);
  let here = everyHere().filter(d => !grouped().has(d.id));
  let view;
  if (pack) view = [0, 0, ...pack.res];
  else if (room.rects) {
    const pad = 35, all = room.rects;
    const x0 = Math.min(...all.map(r => r[0])) - pad, y0 = Math.min(...all.map(r => r[1])) - pad;
    view = [x0, y0, Math.max(...all.map(r => r[2])) + pad - x0, Math.max(...all.map(r => r[3])) + pad - y0];
  } else if (outside) view = [-60, 80, 2420, 1220];
  else view = [140, 205, 1110, 915];

  const baseView = view.slice(), root = svg('svg', {viewBox: view.join(' '), class: 'plan'});
  holder.append(root);
  let drawNow = () => {};
  // every picture (Whole House, Outside, each room) can be zoomed (wheel, + and - buttons) and dragged around; double tap the empty picture or tap Reset View to start over
  {
    root.classList.add('zoomable');
    const bar = el('div', {className: 'planzoom'}), apply = (v, soon) => { view = v; root.setAttribute('viewBox', v.join(' ')); bar.classList.toggle('zoomed', v[2] !== baseView[2]); reset.hidden = v[2] === baseView[2] && v[0] === baseView[0] && v[1] === baseView[1]; clearTimeout(apply.t); apply.t = setTimeout(() => drawNow(), soon ? 0 : 140); };
    const zoomAt = (f, cx, cy) => { const w = Math.min(baseView[2] * 1.4, Math.max(baseView[2] / 16, view[2] * f)), k = w / view[2]; apply([cx - (cx - view[0]) * k, cy - (cy - view[1]) * k, w, view[3] * k]); };
    const reset = button('Reset View', () => apply(baseView.slice(), true)); reset.classList.add('wide'); reset.hidden = true;
    const middle = () => [view[0] + view[2] / 2, view[1] + view[3] / 2];
    const step = Math.min(0.97, Math.max(0.5, CONFIG.planZoomStep ?? 0.85));      // Setup > General > Plan Zoom Step
    bar.append(button('+', () => zoomAt(step, ...middle())), button('−', () => zoomAt(1 / step, ...middle())), reset);
    holder.append(bar);
    const at = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(root.getScreenCTM().inverse());
    holder.addEventListener('wheel', e => { if (e.target.closest('.planzoom, button, input, select')) return; e.preventDefault(); const p = at(e); zoomAt(Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * (CONFIG.planWheelSpeed ?? 0.0015)), p.x, p.y); }, {passive: false});       // wheel up zooms in; on the holder so a Common Area picture over the plan cannot swallow it
    root.addEventListener('dblclick', e => { if (!e.target.closest('.mark, .tag, .zone, .chip, g[class]')) apply(baseView.slice(), true); });
    root.addEventListener('pointerdown', e => {            // drag the empty picture to move it (buttons and tags keep their own drag)
      if (e.button === 1) e.preventDefault();               // the middle button drags the picture, even over a button
      if (e.target.closest('.mark, .tag, .zone, .chip, .zonespot, [class*=spot]') && e.button !== 1 || e.button > 1) return;
      const box = holder.getBoundingClientRect(), unit = Math.max(view[2] / box.width, view[3] / box.height) || 1, from = [e.clientX, e.clientY, view[0], view[1]];
      const move = m => apply([from[2] - (m.clientX - from[0]) * unit, from[3] - (m.clientY - from[1]) * unit, view[2], view[3]]);
      addEventListener('pointermove', move); addEventListener('pointerup', () => removeEventListener('pointermove', move), {once: true});
    });
  }
  const relight = houseLighting(root, devices, outside, plan, pack);
  if (room.rects && !pack) {
    const hole = room.rects.map(([a, b, c, d]) => `M${a - 6},${b - 6}H${c + 6}V${d + 6}H${a - 6}Z`).join('');
    svg('path', {d: `M${plan.x0},${plan.y0}h${plan.w}v${plan.h}h${-plan.w}Z${hole}`, class: 'dim', 'fill-rule': 'evenodd'}, root);
  }
  let layer = svg('g', {}, root);
  const placed = [];
  // Every redraw is built off to the side first; if it comes out exactly as what is on screen, the screen is left alone (no blink, hover and taps stay put)
  const draw = drawNow = () => {
    if (!holder.isConnected) return;                        // the page was left (a late refresh must not draw into nothing)
    here = everyHere().filter(d => !grouped().has(d.id));
    const shownLayer = layer;
    layer = svg('g', {});
    const box = holder.getBoundingClientRect();
    const unit = Math.max(view[2] / box.width, view[3] / box.height) || 1;       // plan units per screen pixel
    relight();
    addLightButton = null; addZoneButton = null; tileItems = null;
    placed.length = 0;
    // buttons that would sit on top of each other are moved apart, so each one can still be tapped
    const nudge = (x, y, r) => {
      const free = (px, py) => placed.every(([ox, oy, or]) => Math.hypot(px - ox, py - oy) >= (r + or) * 0.95);
      let best = [x, y];
      for (let ring = 0; ring <= 6 && !free(...best); ring++) for (let k = 0; k < 8 * ring; k++) {
        const a = k / (8 * ring) * Math.PI * 2 + 0.5, p = [x + Math.cos(a) * ring * r * 1.05, y + Math.sin(a) * ring * r * 1.05];
        if (free(...p)) { best = p; break; }
      }
      placed.push([...best, r]);
      return best;
    };
    if (!outside && !pack) { drawDoors(layer, unit); drawAppliances(layer, unit, draw); drawShades(layer, devices); }
    if (room.id === 'house') {
      const hit = (a, b, c, d) => cam
        ? svg('polygon', {points: [[a, b], [c, b], [c, d], [a, d]].map(([x, y]) => cam.at(x, y, 0).join(',')).join(' '), class: 'hit'}, layer)
        : svg('rect', {x: a, y: b, width: c - a, height: d - b, class: 'hit'}, layer);
      for (const [a, b, c, d] of CONFIG.commonRects) hit(a, b, c, d).onclick = () => go('common');
      for (const r of CONFIG.rooms.filter(r => r.rects)) for (const [a, b, c, d] of r.rects) hit(a, b, c, d).onclick = () => go(r.id);
    }
    for (const d of here.filter(d => d.line && d.kind === 'light' && fixtureShown(d))) {
      const on = deviceLight(d).on();
      const line = svg(d.closed ? 'polygon' : 'polyline', {points: d.points.map(p => (cam ? cam.at(p[0], p[1], Math.min(d.z, 8.5)) : p).join(',')).join(' '), class: 'strip' + (on ? ' on' : '')}, layer);
      line.onclick = e => deviceCard(d, e.clientX, e.clientY);
    }
    // light buttons: the whole house has one per room, a room has the ones the owner set up
    const raw = m => new DOMPoint(m.clientX, m.clientY).matrixTransform(root.getScreenCTM().inverse());
    const small = document.body.classList.contains('phone'), mr = (room.id === 'house' ? (small ? 9 : 15) : small ? 13 : 19) * unit;
    const buttons = [];
    for (const key of room.id === 'house' ? [...CONFIG.rooms.filter(r => r.rects).map(r => r.id), 'common'] : [outside ? 'outside' : roomId]) {
      const made = lightButtonList(key, devices, everyHere(), lights, grouped());
      buttons.push(...made);
      if (key !== 'common' && room.id !== 'house') addLightButton = () => {
        const [cx, cy] = cam ? cam.back(pack.res[0] / 2, pack.res[1] / 2, 4) : markAt(key);
        addGroup(key, made.cands, [Math.round(cx), Math.round(cy)], draw);
      };
    }
    for (let i = buttons.length - 1; i >= 0; i--) if (!editing && !buttons[i].members.length) buttons.splice(i, 1);      // a button with nothing left to control hides
    buttons.forEach(b => { const [sx, sy] = cam ? cam.at(b.at[0], b.at[1], 4) : b.at; b.sx = sx; b.sy = sy; placed.push([sx, sy, mr]); });
    // tap areas: invisible spots over the picture that open or flip a device (outlined while editing)
    const zoneKey = outside ? 'outside' : room.id;
    for (const z of zoneList(zoneKey)) {
      const [zx, zy] = cam ? cam.at(z.at[0], z.at[1], 0) : z.at, zr = (z.size || 28) * unit;
      const g = svg('g', {class: 'zone'}, layer);
      parityNote('simple', parityZone(z, devices));
      if (z.shape === 'poly') {
        polyZone(g, z, {center: [zx, zy], unit, devices, redraw: draw, editor: (x, y) => zoneEditor(x, y, zoneKey, z, devices, draw),
          at: p => cam ? cam.at(p[0], p[1], 0) : p, back: s => (cam ? cam.back(s[0], s[1], 0) : s).map(Math.round),
          raw: m => raw(m)});
        continue;
      }
      svg('title', {}, g).textContent = z.name || 'Tap Area';
      const rect = z.shape === 'rect', zw = (z.w || 90) * unit, zh = (z.h || 50) * unit;
      if (rect) svg('rect', {x: zx - zw / 2, y: zy - zh / 2, width: zw, height: zh, rx: 4 * unit}, g);
      else svg('circle', {cx: zx, cy: zy, r: zr}, g);
      label(g, zx, zy + (rect ? Math.min(zh, zw) : zr) * 0.2, z.name || 'Tap Area', Math.max((rect ? Math.min(zh, zw) / 2 : zr) * 0.45, 9 * unit), 'zonetext');
      if (rect && editing) {                                   // drag the corner to stretch the rectangle (its middle stays put)
        const hs = 12 * unit, h = svg('rect', {x: zx + zw / 2 - hs / 2, y: zy + zh / 2 - hs / 2, width: hs, height: hs, class: 'zhandle'}, g);
        h.onpointerdown = e => {
          e.preventDefault(); e.stopPropagation();
          const move = m => { const p = raw(m); z.w = Math.max(16, Math.round(2 * Math.abs(p.x - zx) / unit)); z.h = Math.max(16, Math.round(2 * Math.abs(p.y - zy) / unit)); draw(); };
          addEventListener('pointermove', move);
          addEventListener('pointerup', () => { removeEventListener('pointermove', move); saveLayout(); }, {once: true});
        };
      }
      zonePress(g, z, devices);
      g.onpointerdown = e => {
        if (!editing || e.target.classList?.contains('zhandle')) return;
        e.preventDefault();
        const to = m => { const p = raw(m); return (cam ? cam.back(p.x, p.y, 0) : [p.x, p.y]).map(Math.round); };
        const move = m => { const p = raw(m); g.setAttribute('transform', `translate(${p.x - zx} ${p.y - zy})`); };
        const up = m => {
          removeEventListener('pointermove', move);
          if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 6) return zoneEditor(m.clientX, m.clientY, zoneKey, z, devices, draw);
          z.at = to(m); saveLayout(); draw();
        };
        addEventListener('pointermove', move);
        addEventListener('pointerup', up, {once: true});
      };
    }
    addZoneButton = () => addZone(zoneKey, cam ? cam.back(pack.res[0] / 2, pack.res[1] / 2, 0).map(Math.round) : [Math.round(view[0] + view[2] / 2), Math.round(view[1] + view[3] / 2)], draw);
    // every device with a place on the map shows, in the whole house too; buttons that collide are moved apart
    const shown = here.filter(d => !d.line && onMap(d) && (d.kind !== 'climate' || d.entities.some(e => e.startsWith('climate.'))));
    // fans show only their turning blades unless icons are asked for (always while editing, so they can be moved)
    const bare = d => d.kind === 'fan' && (filterFan(d) || fanEntityOf(d)) && !editing && !(d.fanIcon === 'show' || (d.fanIcon == null && layout.fanIcons));
    for (const d of shown.filter(d => (d.kind === 'fan' && fanEntityOf(d)) || filterFan(d))) d.points.forEach(([x, y], index) => {
      const shift = d.planOffset || [0, 0];                // Shift on Simple Plan moves the blades too
      drawFan(layer, d, x + shift[0], y + shift[1], cam, bare(d) ? {open: e => deviceCard(d, e.clientX, e.clientY), toggle: quickToggle(d, devices, true)} : null);
      if (bare(d)) parityNote('simple', parityDevice(d, index, devices, true));          // blades only: the blades are the button
    });
    for (const d of shown) d.points.forEach(([px, py], index) => {
      if (bare(d)) return;
      const off = d.planOffset || [0, 0], small = document.body.classList.contains('phone');
      const r = (room.id === 'house' ? (small ? 7.5 : 13) : small ? 12 : 17) * unit;
      // a camera is drawn at the same scale as the house on the plan pictures (times the Setup boost, never smaller than a button); on the room pictures it is button sized
      const camSize = d.kind === 'camera' && !d.hideIcon && typeof v3CamType === 'function' && v3CamType(d) && CONFIG.view3d.simpleCameraModels !== false
        ? Math.max(outside ? baseView[2] * 0.032 * (CONFIG.view3d.outsideCameraSize ?? 2) : cam ? r * 2 * 1.9 : 0.68 * (CONFIG.view3d.cameraScale ?? 1.5) * (CONFIG.view3d.simpleCameraSize ?? 4) / (CONFIG.view3d.feetPerPlanUnit || 1 / 20.7), outside ? 0 : r * 1.6) * ((outside ? CONFIG.view3d.cameras?.[d.id]?.outsideSize : CONFIG.view3d.cameras?.[d.id]?.planSize) || 1) * (v3CamType(d) === 'doorbell' ? 2.2 : 1) : 0;       // a doorbell is a small thing: drawn a little bigger so it can be found

      const [mx, my] = nudge(...(cam ? cam.at(px + off[0], py + off[1], Math.min(d.z || 0, 7)) : [px + off[0], py + off[1]]), camSize ? camSize * 0.3 : r);
      const parts = [d, ...membersOf(d).map(id => devices.find(o => o.id === id)).filter(Boolean)];
      const lit = parts.find(p => p.kind === 'light' || fanLight(p));      // a fan with a light: the button is the light, the blades are the fan
      const on = lit ? deviceLight(lit).on() : parts.flatMap(p => p.entities).some(e => S(e).state === 'on' && /^(light|fan|switch)\./.test(e));
      const ghost = d.hideIcon && !alerting(d);            // icon hidden: only the tap area is left (outlined while editing)
      const g = svg('g', {class: 'mark' + (on ? ' on' : '') + (alerting(d) ? ' alert' : '') + (ghost ? ' ghost' : '')}, layer);
      svg('title', {}, g).textContent = nameOf(d) + (alerting(d) ? ' (Active)' : '');
      const sprite = d.kind === 'camera' && !ghost && typeof v3CamSprite === 'function' ? v3CamSprite(d, [px, py], () => draw()) : null;       // a camera is drawn as the camera itself, turned the way it was aimed in 3D
      if (sprite) {
        g.classList.add('camsprite'); const w = camSize || r * 1.6;
        svg('circle', {cx: mx, cy: my, r, style: alerting(d) ? 'fill:#7a1f1f66;stroke:#ff6b6b' : 'fill:transparent;stroke:none'}, g);
        svg('image', {href: sprite, x: mx - w / 2, y: my - w / 2, width: w, height: w, 'pointer-events': 'none'}, g);
      } else {
      svg('circle', {cx: mx, cy: my, r: ghost ? r * (d.tapSize || 1.5) : r}, g);
      markIcon(g, mx, my, deviceIcon(d, devices), r, undefined, on);
      }
      if (d.kind === 'climate') { const ce = d.entities.find(e => e.startsWith('climate.')), t = ce && S(ce).current_temperature; if (t != null) svg('text', {x: mx, y: my + r + r * 0.95, class: 'readtag', style: `font-size:${(r * 0.95).toFixed(1)}px`}, g).textContent = round(t) + '°'; }       // the temperature it reads, under its button, on the plan and in 3D alike
      if (alerting(d) && !ghost) svg('text', {x: mx, y: my + r + 15, class: 'alerttag'}, g).textContent = ({motion: 'Motion', door: 'Open', leak: 'Leak'}[d.kind] || 'Active') + ' · ' + nameOf(d);       // says what it is
      parityNote('simple', parityDevice(d, index, devices));
      pressable(g, e => deviceCard(d, e.clientX, e.clientY), quickToggle(d, devices));
      g.onpointerdown = e => {                           // edit mode: drag to move
        if (!editing) return;
        e.preventDefault();
        const raw = m => new DOMPoint(m.clientX, m.clientY).matrixTransform(root.getScreenCTM().inverse());
        const to = m => { const p = raw(m); const q = cam ? cam.back(p.x, p.y, Math.min(d.z || 0, 7)) : [p.x, p.y]; return [Math.round(q[0] - off[0]), Math.round(q[1] - off[1])]; };      // the drag moves the shown spot, so the shift is taken back out
        const move = m => { const p = raw(m); g.setAttribute('transform', `translate(${p.x - mx} ${p.y - my})`); };
        const up = m => {
          removeEventListener('pointermove', move);
          if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 6) return editDevice(d, m.clientX, m.clientY, everyHere(), devices, draw);
          d.points[index] = to(m);
          savePoint(d.id, index, d.points[index]);
          draw();
        };
        addEventListener('pointermove', move);
        addEventListener('pointerup', up, {once: true});
      };
    });
    // the light buttons themselves, on top
    for (const b of buttons) {
      const {sx: mx, sy: my} = b;
      const on = b.members.some(d => lightItem(d, devices).on());
      const g = svg('g', {class: 'mark roomlights' + (on ? ' on' : '')}, layer);
      svg('title', {}, g).textContent = b.title;
      svg('circle', {cx: mx, cy: my, r: mr}, g);
      markIcon(g, mx, my, b.g?.icon || '💡', mr, undefined, on);
      parityNote('simple', parityLights(b, devices));
      pressable(g, e => roomLightsCard(e.clientX, e.clientY, b.title, b.members.map(d => lightItem(d, devices))), () => {
        const items = b.tapped.map(d => lightItem(d, devices)), lit = items.some(i => i.on());
        items.forEach(i => i.setOn(!lit));
      });
      g.onpointerdown = e => {
        if (!editing) return;
        e.preventDefault();
        const to = m => { const p = raw(m); return (cam ? cam.back(p.x, p.y, 4) : [p.x, p.y]).map(Math.round); };
        const move = m => { const p = raw(m); g.setAttribute('transform', `translate(${p.x - mx} ${p.y - my})`); };
        const up = m => {
          removeEventListener('pointermove', move);
          if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 6) return b.g && groupEditor(m.clientX, m.clientY, b.key, b.g, b.cands, draw, devices);
          const at = to(m);
          if (b.key === 'common') (layout.houseAt ||= {})[b.g.id] = at;       // the common area's own picture keeps its own position
          else { const mine = keepGroups(b.key, b.cands).find(x => x.id === b.g.id); if (mine) mine.at = at; if (b.g.id === 'all') (layout.marks ||= {})[b.key] = at; }
          saveLayout();
          draw();
        };
        addEventListener('pointermove', move);
        addEventListener('pointerup', up, {once: true});
      };
    }
    if (pack && (room.id === 'house' || room.id === 'laundry'))
      applianceTags(layer, unit, cam, room.id === 'laundry' ? ['Washer', 'Dryer'] : ['Dishwasher', 'Washer', 'Dryer'], room.id === 'house' ? 8.5 : 11.5, draw);
    if (room.rects || outside) tiles();
    if (shownLayer.isConnected && shownLayer.innerHTML === layer.innerHTML) layer = shownLayer;
    else if (shownLayer.isConnected) shownLayer.replaceWith(layer);
    else root.append(layer);
  };
  root.addEventListener('click', e => {                   // drawing a polygon area: every tap on the picture adds a corner
    if (!editing || !zoneDraw || zoneDraw.key !== (outside ? 'outside' : room.id)) return;
    e.stopPropagation(); e.preventDefault();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(root.getScreenCTM().inverse());
    zoneDraw.z.pts.push((cam ? cam.back(p.x, p.y, 0) : [p.x, p.y]).map(Math.round));
    saveLayout(); draw();
  }, true);
  const tiles = () => fillTiles(list, devices, here, roomId);
  // rain, snow and fog on every picture, kept off the rooms: a room picture keeps it out of that room, the whole-house picture out of the whole footprint,
  // and the top-down plans out of every room rectangle. Rectangles are projected through the picture's own camera when it has one.
  const dryRects = () => room.rects ? room.rects : outside ? null : [...(CONFIG.houseRects || []), ...CONFIG.commonRects, ...CONFIG.rooms.flatMap(r => r.rects || [])];
  weatherLayer(holder, (ctx, canvas) => {
    const m = root.getScreenCTM(), box = canvas.getBoundingClientRect(), rects = dryRects();
    if (!m || !rects) return;
    const k = canvas.width / (box.width || 1), pad = 6;
    const toCanvas = ([x, y]) => [(x * m.a + m.e - box.left) * k, (y * m.d + m.f - box.top) * k];
    const turn = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
    const half = list => { const h = []; for (const p of list) { while (h.length > 1 && turn(h.at(-2), h.at(-1), p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
    for (const [a, b, c, d] of rects) {
      const corners = [[a - pad, b - pad], [c + pad, b - pad], [c + pad, d + pad], [a - pad, d + pad]];
      const pts = cam ? [0, 8].flatMap(z => corners.map(([x, y]) => cam.at(x, y, z))) : corners;
      pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      const hull = cam ? [...half(pts), ...half([...pts].reverse())] : pts.length ? [pts[0], pts[1], pts[2], pts[3]] : [];
      const poly = cam ? hull : [[a - pad, b - pad], [c + pad, b - pad], [c + pad, d + pad], [a - pad, d + pad]];
      poly.forEach((q, n) => { const [X, Y] = toCanvas(q); n ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
      ctx.closePath();
    }
  }, {keep: CONFIG.rainOverHouse ?? 0});
  holder.append(el('span', {className: 'outsidenow', textContent: outsideText()}));
  draw();
  requestAnimationFrame(draw);                         // once more now that the tiles have taken their space
  return draw;
}


// ---------------- tap areas
// An area is an invisible spot over the picture tied to one device. A tap and a hold each do one thing:
// flip the device, open its card, or nothing. Kept in layout.zones[view] = [{id, name, at, size, device, tap, hold}].
const zoneList = key => layout.zones?.[key] || [];
const ZONE_ACTIONS = [['toggle', 'Switch It On or Off'], ['card', 'Open Its Card'], ['none', 'Do Nothing']];
function addZone(key, at, after) {
  ((layout.zones ||= {})[key] ||= []).push({id: 'z' + Date.now().toString(36), name: 'Tap Area', at, size: 28, device: '', tap: 'toggle', hold: 'card'});
  saveLayout(); after();
}
function zonePress(node, z, devices) {
  const run = (act, e) => {
    const d = devices.find(x => x.id === z.device);
    if (!d || act === 'none') return;
    const flip = act === 'toggle' ? quickToggle(d, devices) : null;       // a garage door has no quick switch, so it opens its card
    if (flip) flip(); else deviceCard(d, e.clientX, e.clientY);
  };
  let timer = null, held = false;
  const stop = () => clearTimeout(timer);
  node.addEventListener('pointerdown', e => {
    if (editing || !z.hold || z.hold === 'none') return;
    held = false; stop();
    const at = {clientX: e.clientX, clientY: e.clientY};
    timer = setTimeout(() => { held = true; run(z.hold, at); }, holdMs() || 500);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) node.addEventListener(ev, stop);
  node.addEventListener('contextmenu', e => { if (z.hold && z.hold !== 'none') e.preventDefault(); });
  node.onclick = e => {
    e.stopPropagation();
    if (editing) return;
    if (held) { held = false; return; }
    run(z.tap || 'toggle', e);
  };
}
function zoneEditor(x, y, key, z, devices, after) {
  card(x, y, z.name || 'Tap Area', (body, redraw) => {
    const done = () => { saveLayout(); after(); };
    const name = el('input', {value: z.name || '', maxLength: 40});
    name.onchange = () => { z.name = name.value.trim() || 'Tap Area'; done(); };
    const dev = picker({items: deviceItems(devices), value: z.device || '', placeholder: 'Choose a device…', onpick: v => { z.device = v; done(); }});
    const act = (label, k, dflt) => {
      const s = el('select', {}, ...ZONE_ACTIONS.map(([v, t]) => el('option', {value: v, textContent: t})));
      s.value = z[k] || dflt;
      s.onchange = () => { z[k] = s.value; done(); };
      return el('label', {className: 'pick'}, el('span', {textContent: label}), s);
    };
    const shape = el('select', {}, el('option', {value: 'circle', textContent: 'Circle'}), el('option', {value: 'rect', textContent: 'Rectangle'}), el('option', {value: 'poly', textContent: 'Polygon (Your Own Corners)'}));
    shape.value = z.shape || 'circle';
    shape.onchange = () => { z.shape = shape.value; done(); redraw(); };
    const slider = (key, dflt, min, max) => { const s = el('input', {type: 'range', min, max, value: z[key] || dflt}); s.oninput = () => { z[key] = +s.value; after(); }; s.onchange = () => saveLayout(); return s; };
    const sizes = z.shape === 'poly'
      ? [row(button('Draw New Corners', () => { z.pts = []; zoneDraw = {z, key}; saveLayout(); closePop(); after(); note?.('Tap the picture to place each corner, then Finish Drawing.'); })),
         el('small', {textContent: 'Drag a corner to move it, tap a small dot on an edge to add a corner, double-tap a corner to remove it.'})]
      : z.shape === 'rect'
      ? [el('label', {className: 'pick'}, el('span', {textContent: 'Width'}), slider('w', 90, 16, 400)), el('label', {className: 'pick'}, el('span', {textContent: 'Height'}), slider('h', 50, 16, 400))]
      : [el('label', {className: 'pick'}, el('span', {textContent: 'Size'}), slider('size', 28, 10, 140))];
    body.append(el('label', {className: 'pick'}, el('span', {textContent: 'Name'}), name), el('label', {className: 'pick'}, el('span', {textContent: 'Device'}), dev),
      act('Tap Does', 'tap', 'toggle'), act('Hold Does', 'hold', 'card'), el('label', {className: 'pick'}, el('span', {textContent: 'Shape'}), shape), ...sizes,
      el('small', {textContent: 'Drag the area to move it; a rectangle has a corner square to stretch it. A garage door has no on/off switch, so a tap on it opens its card with the Open and Close buttons.'}),
      row(button('Delete This Area', () => { layout.zones[key] = layout.zones[key].filter(o => o !== z); saveLayout(); closePop(); after(); })));
  });
}

// a polygon area: corners are kept in the view's own coordinates (plan units, or percent on the common area picture)
// o: center, unit, devices, redraw, editor(x, y), at(point) -> screen, back(screen) -> point, raw(event) -> {x, y}
function polyZone(g, z, o) {
  if (!z.pts || (!z.pts.length && !(zoneDraw && zoneDraw.z === z))) z.pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => o.back([o.center[0] + a * 45 * o.unit, o.center[1] + b * 30 * o.unit]));
  const scr = z.pts.map(o.at), n = scr.length;
  svg('title', {}, g).textContent = z.name || 'Tap Area';
  if (n >= 2) svg(n >= 3 ? 'polygon' : 'polyline', {points: scr.map(p => p.join(',')).join(' ')}, g);
  if (n >= 3) label(g, scr.reduce((t, p) => t + p[0], 0) / n, scr.reduce((t, p) => t + p[1], 0) / n, z.name || 'Tap Area', 12 * o.unit, 'zonetext');
  zonePress(g, z, o.devices);
  const hs = 8 * o.unit;
  if (editing) scr.forEach((p, i) => {
    const h = svg('circle', {cx: p[0], cy: p[1], r: hs, class: 'zpoint'}, g);
    h.onpointerdown = e => {
      e.preventDefault(); e.stopPropagation();
      const move = m => { z.pts[i] = o.back([o.raw(m).x, o.raw(m).y]); o.redraw(); };
      addEventListener('pointermove', move);
      addEventListener('pointerup', () => { removeEventListener('pointermove', move); saveLayout(); }, {once: true});
    };
    h.ondblclick = () => { if (z.pts.length > 3) { z.pts.splice(i, 1); saveLayout(); o.redraw(); } };
    if (n < 3) return;
    const q = scr[(i + 1) % n], m = svg('circle', {cx: (p[0] + q[0]) / 2, cy: (p[1] + q[1]) / 2, r: hs * 0.6, class: 'zmid'}, g);
    m.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); z.pts.splice(i + 1, 0, o.back([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2])); saveLayout(); o.redraw(); };
  });
  g.onpointerdown = e => {                                 // drag the whole area; a tap opens its editor
    if (!editing || /zpoint|zmid/.test(e.target.getAttribute('class') || '')) return;
    e.preventDefault();
    const s0 = o.raw(e), start = o.back([s0.x, s0.y]);
    const move = m => { const p = o.raw(m); g.setAttribute('transform', `translate(${p.x - s0.x} ${p.y - s0.y})`); };
    const up = m => {
      removeEventListener('pointermove', move);
      if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 6) return o.editor(m.clientX, m.clientY);
      const p = o.raw(m), end = o.back([p.x, p.y]);
      z.pts = z.pts.map(c => [c[0] + end[0] - start[0], c[1] + end[1] - start[1]]);
      saveLayout(); o.redraw();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up, {once: true});
  };
}
