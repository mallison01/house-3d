// The living room wall tablet screen. It rests on the common area; the bar at the bottom reaches everything else.
// Loaded by preview.html when its address ends in ?tablet.  Mockup: nothing here talks to Home Assistant.
const PAGES = {climate: climatePage, media: mediaPage, map: mapPage, weather: weatherPage, calendar: calendarPage, energy: energyPage, view3d: view3dPage, setup: setupPage};

async function tablet(devices) {
  allDevices = devices;
  const stage = $('#stage');
  const main = el('div', {id: 'main'}), page = el('div', {id: 'page'}), nav = el('nav'), side = el('div', {id: 'side'});
  stage.before(main);
  {                                                          // the Common Area picture zooms and drags like every other plan: wheel, + and -, middle button or empty picture to drag
    const wrap = $('#wrap'); let z = 1, tx = 0, ty = 0;
    const apply = () => { const r = stage.getBoundingClientRect(), w = wrap.offsetWidth * z, h = wrap.offsetHeight * z, cx = (r.width - wrap.offsetWidth) / 2, cy = (r.height - wrap.offsetHeight) / 2;
      const lim = (v, size, room, c) => { if (z === 1) return 0; const hi = Math.max(-c, room - size - c), lo = Math.min(-c, room - size - c); return Math.min(hi, Math.max(lo, v)); };
      tx = lim(tx, w, r.width, cx); ty = lim(ty, h, r.height, cy);
      wrap.style.transformOrigin = '0 0'; wrap.style.transform = z === 1 && !tx && !ty ? '' : `translate(${tx}px, ${ty}px) scale(${z})`; };
    const zoomAt = (f, cx, cy) => { const nz = Math.min(8, Math.max(1, z * f)), k = nz / z, r = wrap.getBoundingClientRect(), L = r.left - tx, T = r.top - ty; tx = cx - L - (cx - L - tx) * k; ty = cy - T - (cy - T - ty) * k; z = nz; if (z === 1) { tx = 0; ty = 0; } apply(); };
    stage.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * (CONFIG.planWheelSpeed ?? 0.0015)), e.clientX, e.clientY); }, {passive: false});
    stage.addEventListener('pointerdown', e => {
      if (e.button === 1) e.preventDefault();
      if (e.button > 1 || (e.button === 0 && (z === 1 || e.target.closest('button, .spot, .tag, input, select')))) return;
      const from = [e.clientX, e.clientY, tx, ty], move = m => { tx = from[2] + m.clientX - from[0]; ty = from[3] + m.clientY - from[1]; apply(); };
      addEventListener('pointermove', move); addEventListener('pointerup', () => removeEventListener('pointermove', move), {once: true});
    });
    stage.addEventListener('dblclick', e => { if (!e.target.closest('button, .spot, .tag')) { z = 1; tx = ty = 0; apply(); } });
    const bar = el('div', {className: 'planzoom'}, button('+', () => { const r = stage.getBoundingClientRect(); zoomAt(1 / 0.85, r.left + r.width / 2, r.top + r.height / 2); }), button('−', () => { const r = stage.getBoundingClientRect(); zoomAt(0.85, r.left + r.width / 2, r.top + r.height / 2); }));
    stage.append(bar); stage.style.position ||= 'relative'; window.commonZoomReset = () => { z = 1; tx = ty = 0; apply(); };
  }
  const ctabs = el('div', {id: 'ctabs', className: 'rooms'});
  const summary = summaryBar(devices);
  main.append(ctabs, stage, page, summary.node, nav);
  watchers.push(summary.update, refreshTabTemps);
  document.body.append(side);
  // the side column floats over the picture and folds away, so the house can have the whole screen
  const sideToggle = el('button', {id: 'sidetoggle', title: 'Show or Hide the Side Panel', 'aria-label': 'Show or Hide the Side Panel'});
  const sideShown = () => { const hide = localStorage.getItem('h3d.sidehidden') === '1'; document.body.classList.toggle('sidehidden', hide); sideToggle.textContent = hide ? '◀' : '▶'; };
  sideToggle.onclick = () => { localStorage.setItem('h3d.sidehidden', document.body.classList.contains('sidehidden') ? '0' : '1'); sideShown(); requestAnimationFrame(() => { fit?.(); redrawPlan?.(); }); };
  document.body.append(sideToggle);
  sideShown();

  // ---------------- switching screens ----------------
  let current = 'common', redrawPlan = null;
  const sideBody = el('div', {id: 'sidebody'});
  let blocks = null, sections = [], panel = null;
  const navItems = () => [...CONFIG.nav.filter(([id]) => id !== 'setup' || viewer().admin).map(([id, name, icon]) => ({id, name, icon: itemIcon('nav', id, icon)})), ...customItems('nav')];      // Setup is for the admin page only
  const homeView = () => arranged(navItems(), orderOf('nav')).find(n => !n.link)?.id || 'house';     // the first one is the home screen
  // the side column of whatever is on screen: clock and people stay on top, the rest is arranged in Edit
  const drawSide = () => {
    if (!blocks) return;
    // the 3D house follows the place the camera is on, exactly like the simple view follows its room buttons
    const sideKey = current === 'view3d' ? (V3.state?.view || 'house') : current;
    const isRoom = CONFIG.rooms.some(r => r.id === sideKey);
    if (!isRoom && sideKey !== 'common') return;
    const keep = {body: sideBody.scrollTop, tiles: sideBody.querySelector('.devsec .tiles')?.scrollTop || 0};      // read before the Devices list is moved into its new section
    sections = [...(isRoom ? roomSections(sideKey, devices) : Object.entries(blocks).map(([id, node]) => ({id, name: SIDE_NAMES[id], node, edit: commonMeta[id]}))),
      ...addedSections(sideKey, devices), ...(isRoom ? [] : [...roomSections('common', devices).filter(s => ['status', 'motion'].includes(s.id)), commonDevices()])];
    // keep what is on screen steady while the figures refresh: a section that looks the same as before is left alone (no flicker, scroll places stay, camera pictures do not reload)
    const sig = n => (n.outerHTML || '').replace(/ src="[^"]*"/g, '');
    const nodes = arranged(sections, sideOf(sideKey)).map(s => s.node);
    const same = drawnSide === sideKey;
    const now = [...sideBody.children];
    nodes.forEach((n, i) => {
      const was = same ? now[i] : null;
      if (was && was !== n && !n.classList.contains('devsec') && sig(was) === sig(n)) { was._keep = true; nodes[i] = was; }
    });
    if (nodes.length !== now.length || nodes.some((n, i) => n !== now[i])) {
      for (const n of now) if (!nodes.includes(n)) n.remove();
      nodes.forEach((n, i) => { if (sideBody.children[i] !== n) sideBody.insertBefore(n, sideBody.children[i] || null); });
    }
    if (same) { sideBody.scrollTop = keep.body; const t = sideBody.querySelector('.devsec .tiles'); if (t) t.scrollTop = keep.tiles; }
    drawnSide = sideKey;
    // one rule everywhere: the Devices list takes the room that is left (at least its minimum) and scrolls on its own; when the sections above it already fill the column, the whole column scrolls instead
    const above = [...sideBody.children].filter(c => !c.classList.contains('devsec')), gap = parseFloat(getComputedStyle(sideBody).rowGap) || 8;
    const need = above.reduce((a, c) => a + c.offsetHeight + gap, 0) + 300;
    sideBody.classList.toggle('flow', sideBody.querySelector('.devsec') ? need > sideBody.clientHeight : false);
  };
  let drawnSide = null;
  // the Common Area's devices as tiles, like the Devices section of a room
  let commonList = null, commonSection = null;
  const commonDevices = () => {
    if (!commonList) { commonList = el('div', {className: 'tiles'}); commonSection = box('rs devsec', el('h4', {textContent: 'Devices'}), commonList); }
    fillTiles(commonList, devices, devicesIn(devices, 'common').filter(d => d.kind !== 'light' && roomKeyOf(d) === 'common'), 'common');
    return {id: 'tiles', name: 'Devices', node: commonSection};
  };
  const go = goPage = async id => {
    if (id === 'setup' && !viewer().admin) id = homeView();           // Setup is only on the House 3D Admin page
    closePop();
    current = id;
    const room = CONFIG.rooms.some(r => r.id === id);
    document.body.dataset.page = id;
    // the 3D house is laid out like the room pictures: room buttons across the top and the side column on the right (not on a phone)
    document.body.dataset.page = id;
    document.body.dataset.view = id === 'common' ? 'common' : room || (id === 'view3d' && !document.body.classList.contains('phone')) ? 'rooms' : 'full';
    drawNav();
    redrawPlan = null;
    addLightButton = null; addZoneButton = null; tileItems = null;
    ctabs.replaceChildren(...(id === 'common' ? arranged(tabItems(), orderOf('tabs')).map(r => roomTab(r, () => r.link ? openLink(r.link, go) : go(r.id), r.id === 'common')) : []));
    page.replaceChildren();
    if (id === 'common') { pull(); fit(); addLightButton = () => addGroup('common', groupCands, [50, 50], drawGroupMarks); addZoneButton = () => addZone('common', [50, 50], drawZoneSpots); }
    else if (room) redrawPlan = await houseView(page, devices, id, go);
    else try {
      if (snap.loading && ['energy', 'weather', 'climate', 'smoker'].includes(id)) { page.replaceChildren(el('div', {className: 'panel'}, el('h3', {textContent: 'Loading the Figures…'}))); await snap.loading; if (current !== id) return; page.replaceChildren(); }
      PAGES[id](page, devices, fn => { redrawPlan = fn; }); } catch (e) { console.error(e); page.replaceChildren(el('div', {className: 'panel'}, el('h3', {textContent: 'Not Available Yet'}), el('p', {textContent: 'This page needs data Home Assistant has not given it yet (' + (e.message || e) + ').'}))); }
    // the Live Sky button sits in the corner of the common area picture and at the top left of every plan picture
    if (id === 'common') $('#corner')?.prepend(sun); else if (room) page.querySelector('.planbox')?.append(sun);
    drawnSide = null;
    drawSide();
    side.scrollTop = 0;
    document.body.scrollTop = 0;
    if (panel) panel.refresh();
  };
  let editButton = null;
  const drawNav = () => {
    const lit = CONFIG.rooms.some(r => r.id === current) ? 'house' : current;
    nav.replaceChildren(...arranged(navItems(), orderOf('nav')).map(n =>
      el('button', {onclick: () => n.link ? openLink(n.link, go) : go(n.id), className: !n.link && n.id === lit ? 'on' : ''}, iconEl(n.icon), el('span', {textContent: n.name}))));
    if (editButton) nav.append(editButton);
  };
  let quiet;
  const rest = () => { clearTimeout(quiet); if (!CONFIG.restAfterSec || editing || document.body.classList.contains('phone')) return; quiet = setTimeout(() => { document.querySelector('.back')?.remove(); go(homeView()); }, CONFIG.restAfterSec * 1000); };
  addEventListener('pointerdown', rest, true);

  // ---------------- the common area picture and the snapshot stay in step ----------------
  const colorId = l => l.entities.find(canColor);
  // The picture only ever shows what Home Assistant says. A change made in it (a scene, a light's card) is turned into a request
  // for Home Assistant and the picture is put back to the snapshot; it moves again when Home Assistant answers.
  const commit = () => {
    const ask = [];
    for (const l of lights) for (const id of l.entities) if (id.startsWith('light.') && snap.states[id]) {
      const s = S(id), want = l.on ? 'on' : 'off', level = round(l.level * 2.55), patch = {};
      if (s.state !== want) patch.state = want;
      if (l.on && canDim(id) && Math.abs((s.brightness ?? 255) - level) > 1) patch.brightness = level;
      if (l.on && canColor(id) && l.color && s.picked !== l.color) patch.picked = l.color;
      if (Object.keys(patch).length) ask.push({id, patch: l.on ? {state: 'on', ...patch} : patch});
    }
    for (const s of shades) if (snap.states[s.id] && (S(s.id).current_position ?? (S(s.id).state === 'closed' ? 0 : 100)) !== s.position)
      ask.push({id: s.id, patch: {state: s.position ? 'open' : 'closed', current_position: s.position}});
    pull();
    if (ask.length) send(ask);
  };
  const pull = () => {                                 // snapshot -> picture
    for (const l of lights) {
      const ids = l.entities.filter(id => snap.states[id] && id.startsWith('light.'));
      if (!ids.length) continue;
      l.on = ids.some(id => S(id).state === 'on');
      const bright = ids.map(id => S(id).brightness).find(v => v != null);
      if (bright) l.level = round(bright / 2.55);
      if (colorId(l)) l.color = S(colorId(l)).picked || DAYLIGHT;
    }
    for (const s of shades) if (snap.states[s.id]) s.position = S(s.id).current_position ?? (S(s.id).state === 'closed' ? 0 : 100);
    kick();
  };
  pull();
  watchers.push(pull);                                 // the picture follows the snapshot

  // the same card for a light in the picture as everywhere else
  const roomLight = l => {
    const all = () => withPartner(l);
    const tinted = all().find(colorId);
    const dims = all().flatMap(m => m.entities).some(canDim);
    const done = commit;
    return {
      name: l.name,
      on: () => all().every(m => m.on),
      setOn: v => { all().forEach(m => m.on = v); done(); },
      level: () => dims ? l.level : null,
      setLevel: v => { all().forEach(m => { m.level = v; m.on = true; }); done(); },
      colorLabel: tinted ? (l.layer === 'kitchen_cans' ? 'Cabinet Color' : 'Color') : null,
      color: () => tinted.color,
      setColor: v => { tinted.color = v; tinted.on = true; done(); },
    };
  };
  const openLight = (l, x, y) => {
    const light = roomLight(l);
    if (!light.on()) light.setOn(true);
    card(x, y, light.name, (body, redraw) => lightControls(body, light, redraw));
  };
  for (const l of lights) l.spots.forEach((dot, i) => { pressable(dot, e => openLight(l, e.clientX, e.clientY), () => { const li = roomLight(l); li.setOn(!li.on()); }); movable(dot, `${l.layer}:${i}`); });
  // one lights button for the room; the single-light dots only show when asked for
  const everyLight = lights.filter(l => !isPartner(l));
  for (const l of lights) if (devices.find(d => d.entities.includes(l.entities[0]))?.show === true) l.spots.forEach(dot => dot.classList.add('keep'));
  const groupCands = everyLight.map(l => ({id: l.layer, name: l.name}));
  const drawGroupMarks = () => {
    for (const k of [...PARITY.common.keys()]) if (k.startsWith('L:')) PARITY.common.delete(k);
    document.querySelectorAll('.lightsmark').forEach(n => n.remove());
    for (const g of lightGroups('common', groupCands)) {
      const members = g.lights.map(id => lights.find(l => l.layer === id)).filter(Boolean);
      const spots = members.flatMap(l => l.spots).filter(dot => dot.style.left);
      const dot = el('button', {className: 'spot lightsmark', title: g.name});
      fillIcon(dot, g.icon || '💡');
      const ofLayers = list => parityDevices(list.flatMap(withPartner).flatMap(l => l.entities.filter(e => e.startsWith('light.'))), devices), tapped = tapOnly(g, g.lights, id => lights.find(l => l.layer === id));
      parityNote('common', {kind: 'lights', key: `L:common:${g.id}`, title: g.name, icon: parityIcon(g.icon || '💡'), tap: ofLayers(tapped), hold: ofLayers(members)});
      const at = g.at || (spots.length ? [spots.reduce((a, s) => a + parseFloat(s.style.left), 0) / spots.length, spots.reduce((a, s) => a + parseFloat(s.style.top), 0) / spots.length] : [50, 50]);
      dot.style.left = at[0] + '%'; dot.style.top = at[1] + '%';
      dot.members = members;
      $('#wrap').append(dot);
      movable(dot, 'group:' + g.id);
      let down = null;
      dot.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
      dot.addEventListener('pointerup', e => { if (editing && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) groupEditor(e.clientX, e.clientY, 'common', g, groupCands, drawGroupMarks, devices); });
      pressable(dot, e => roomLightsCard(e.clientX, e.clientY, g.name, members.map(l => ({name: l.name, light: roomLight(l)}))), () => { const tapped = tapOnly(g, g.lights, id => lights.find(l => l.layer === id)), lit = tapped.some(l => roomLight(l).on()); tapped.forEach(l => roomLight(l).setOn(!lit)); });
    }
    markState();
  };
  // plugs, speakers, cameras, doors, sensors and shades in the common area, placed from their spot on the map
  const commonView = cameraOf(info), COMMON_KINDS = ['plug', 'speaker', 'camera', 'door', 'motion', 'sensor', 'leak', 'purifier', 'vacuum', 'lock', 'cover'];
  let marked = '';
  const drawDeviceMarks = () => {
    const now = devices.filter(onMap).map(d => d.id).join();      // only redraw when a sensor pops up or clears
    if (now === marked && document.querySelector('.devspot')) return;
    marked = now;
    document.querySelectorAll('.devspot').forEach(n => n.remove());
    const taken = [], radius = 52;
    for (const d of devices.filter(d => d.points.length && !d.line && onMap(d) && COMMON_KINDS.includes(d.kind) && roomKeyOf(d) === 'common')) d.points.forEach((p, i) => {
      let [x, y] = commonView.at(p[0], p[1], Math.min(d.z || 0, 7));
      for (let ring = 1; ring <= 6 && taken.some(([a, b]) => Math.hypot(x - a, y - b) < radius * 1.8); ring++) {
        const a = ring * 2.4, nx = x + Math.cos(a) * radius * 0.6 * ring, ny = y + Math.sin(a) * radius * 0.6 * ring;
        if (!taken.some(([ox, oy]) => Math.hypot(nx - ox, ny - oy) < radius * 1.8)) { x = nx; y = ny; break; }
      }
      taken.push([x, y]);
      const ghost = d.hideIcon && !alerting(d);
      const dot = el('button', {className: 'spot keep devspot' + (alerting(d) ? ' alert' : '') + (ghost ? ' ghost' : ''), title: nameOf(d)});
      parityNote('common', parityDevice(d, i, devices));
      fillIcon(dot, deviceIcon(d, devices), '•', deviceIsOn(d, [d, ...membersOf(d).map(id => devices.find(o => o.id === id)).filter(Boolean)]));
      const sprite = d.kind === 'camera' && !ghost && typeof v3CamSprite === 'function' ? v3CamSprite(d, p, () => { marked = ''; drawDeviceMarks(); }) : null;
      if (sprite) { dot.classList.add('camspr'); const sz = (CONFIG.view3d.cameras?.[d.id]?.planSize || 1) * 190, im = el('img', {src: sprite}); im.style.width = im.style.height = sz + '%'; im.style.margin = -(sz - 100) / 2 + '%'; dot.replaceChildren(im); }
      dot.style.left = x / info.res[0] * 100 + '%'; dot.style.top = y / info.res[1] * 100 + '%';
      if (ghost) dot.style.setProperty('--dot', layout.dot * (d.tapSize || 1.5) + 'px');
      pressable(dot, e => deviceCard(d, e.clientX, e.clientY), quickToggle(d, devices));
      $('#wrap').append(dot);
      movable(dot, `dev:${d.id}:${i}`);
    });
  };
  drawDeviceMarks();
  watchers.push(drawDeviceMarks);
  // tap areas on the common area picture (positions kept in layout.dots like every other draggable spot)
  const drawZoneSpots = () => {
    document.querySelectorAll('.zonespot, .zonesvg').forEach(n => n.remove());
    const wrap = $('#wrap');
    if (!wrap._zd) {                                         // drawing a polygon: every tap on the picture adds a corner
      wrap._zd = true;
      wrap.addEventListener('click', e => {
        if (!editing || !zoneDraw || zoneDraw.key !== 'common') return;
        e.stopPropagation(); e.preventDefault();
        const b = wrap.getBoundingClientRect();
        zoneDraw.z.pts.push([Math.round((e.clientX - b.left) / b.width * 1000) / 10, Math.round((e.clientY - b.top) / b.height * 1000) / 10]);
        saveLayout(); drawZoneSpots();
      }, true);
    }
    for (const z of zoneList('common')) {
      parityNote('common', parityZone(z, devices));
      if (z.shape === 'poly') {                              // an angled area: its own overlay, one unit per pixel
        const b = wrap.getBoundingClientRect(), W = b.width, H = b.height;
        const sv = svg('svg', {class: 'zonesvg', viewBox: `0 0 ${W} ${H}`}, wrap), g = svg('g', {class: 'zone'}, sv);
        polyZone(g, z, {center: [(z.at[0] / 100) * W, (z.at[1] / 100) * H], unit: 1, devices, redraw: drawZoneSpots, editor: (x, y) => zoneEditor(x, y, 'common', z, devices, drawZoneSpots),
          at: p => [p[0] / 100 * W, p[1] / 100 * H], back: s => [Math.round(s[0] / W * 1000) / 10, Math.round(s[1] / H * 1000) / 10],
          raw: m => new DOMPoint(m.clientX, m.clientY).matrixTransform(sv.getScreenCTM().inverse())});
        continue;
      }
      const spot = el('button', {className: 'zonespot', textContent: z.name || 'Tap Area', title: z.name || 'Tap Area'});
      spot.style.left = z.at[0] + '%'; spot.style.top = z.at[1] + '%';
      const rect = z.shape === 'rect';
      spot.style.width = (rect ? z.w || 90 : (z.size || 28) * 2) + 'px'; spot.style.height = (rect ? z.h || 50 : (z.size || 28) * 2) + 'px';
      if (rect) spot.style.borderRadius = '4px';
      if (rect && editing) {                                   // corner square: drag to stretch, the middle stays put
        const h = el('span', {className: 'zhandle'});
        h.addEventListener('pointerdown', e => {
          e.preventDefault(); e.stopPropagation();
          const c = spot.getBoundingClientRect(), mx = c.left + c.width / 2, my = c.top + c.height / 2;
          const move = m => { z.w = Math.max(16, Math.round(2 * Math.abs(m.clientX - mx))); z.h = Math.max(16, Math.round(2 * Math.abs(m.clientY - my))); spot.style.width = z.w + 'px'; spot.style.height = z.h + 'px'; };
          addEventListener('pointermove', move);
          addEventListener('pointerup', () => { removeEventListener('pointermove', move); saveLayout(); }, {once: true});
        });
        spot.append(h);
      }
      zonePress(spot, z, devices);
      $('#wrap').append(spot);
      let down = null;
      spot.addEventListener('pointerdown', e => { if (e.target.classList.contains('zhandle')) return; down = [e.clientX, e.clientY]; if (!editing) return; e.preventDefault(); spot.setPointerCapture?.(e.pointerId);
        const box = spot.parentElement.getBoundingClientRect();
        const move = m => { z.at = [Math.round((m.clientX - box.left) / box.width * 1000) / 10, Math.round((m.clientY - box.top) / box.height * 1000) / 10]; spot.style.left = z.at[0] + '%'; spot.style.top = z.at[1] + '%'; };
        spot.addEventListener('pointermove', move);
        spot.addEventListener('pointerup', m => { spot.removeEventListener('pointermove', move); if (Math.hypot(m.clientX - down[0], m.clientY - down[1]) < 6) zoneEditor(m.clientX, m.clientY, 'common', z, devices, drawZoneSpots); else saveLayout(); }, {once: true});
      });
    }
  };
  drawZoneSpots();
  const markState = () => {
    document.querySelectorAll('.lightsmark').forEach(n => n.classList.toggle('on', (n.members || []).some(l => l.on)));
    document.body.classList.toggle('fixtures', !!layout.showAll);
  };
  watchers.push(markState); drawGroupMarks();
  // a strip that rides along with the Kitchen Lights dot (Setup > Kitchen Lights) has no dot of its own
  for (const l of lights.filter(isPartner)) l.spots.forEach(dot => dot.style.display = 'none');

  // tapping a window opens that shade's card
  canvas.onclick = e => {
    if (editing) return;
    const r = canvas.getBoundingClientRect(), u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
    const w = shades.find(s => {
      const a = [s.tr[0] - s.tl[0], s.tr[1] - s.tl[1]], b = [s.bl[0] - s.tl[0], s.bl[1] - s.tl[1]], d = [u - s.tl[0], v - s.tl[1]];
      const det = a[0] * b[1] - a[1] * b[0], p = (d[0] * b[1] - d[1] * b[0]) / det, q = (a[0] * d[1] - a[1] * d[0]) / det;
      return p >= -0.2 && p <= 1.2 && q >= -0.1 && q <= 1.1;
    });
    if (!w) return;
    const moved = () => {                              // show it in the picture
      for (const s of shades) if (snap.states[s.id]) s.position = S(s.id).current_position ?? (S(s.id).state === 'closed' ? 0 : 100);
      kick();
    };
    card(e.clientX, e.clientY, w.name + ' Shade', (body, redraw) => coverControls(body, w.id, redraw, moved));
  };

  // ---------------- side column ----------------
  const time = el('b'), date = el('span');
  const tick = () => {
    const now = new Date();
    time.textContent = timeText(now);
    date.textContent = dateText(now);
  };
  tick(); setInterval(tick, CONFIG.time.seconds ? 1000 : 5000);
  const people = el('div', {className: 'who'}, ...watchedPeople().map(p => el('button', {className: isHome(p) ? 'home' : '', onclick: () => go('map')},
    el('b', {textContent: p.name}), el('span', {textContent: whereText(p), title: whereText(p)}))));

  const weather = el('button', {className: 'card weather', onclick: () => go('weather')});
  const sky = S(CONFIG.weatherEntity).state;
  weather.innerHTML = `<div class="now"><span class="icon">${SKY[sky] || ''}</span><b>${show(gw('outdoor_temperature'))}</b>
      <span>${skyName(sky)}<br>Feels ${show(gw('feels_like_temperature'))} · ${show(gw('humidity'))}</span></div>
    <div class="days">${snap.forecast.daily.slice(0, 5).map(d => `<span>${weekday(d.datetime)}<i>${SKY[d.condition] || ''}</i><b>${round(d.temperature)}°</b><em>${d.templow == null ? '' : round(d.templow) + '°'}</em></span>`).join('')}</div>`;

  // Thermostat, appliances and camera cards: the built-in lines can be hidden and devices added to them from Edit (layout.cards.common)
  const commonMeta = {};                               // what Edit needs to list for each card
  const lineButton = d => el('button', {className: 'card line', onclick: e => deviceCard(d, e.clientX, e.clientY)}, iconName(d), el('b', {textContent: deviceState(d)}));
  const hvac = el('div', {className: 'hvacbox'});
  const chores = el('div', {className: 'chores'});
  const smoking = el('button', {className: 'card line', onclick: smokerCard});
  const status = () => {
    const main = el('button', {className: 'card line', onclick: e => card(e.clientX, e.clientY, CONFIG.thermostat.name, (body, redraw) => climateControls(body, CONFIG.thermostat.entity, redraw))},
      el('span', {textContent: '🌡️ Thermostat'}), el('b', {textContent: climateLine(CONFIG.thermostat.entity)}));
    const heat = cardParts('common', 'hvac', [{key: 'thermostat', name: CONFIG.thermostat.name, node: main}], devices, lineButton, d => d.kind === 'climate');
    commonMeta.hvac = heat.edit;
    hvac.replaceChildren(...heat.all);
    smoking.replaceChildren(el('span', {textContent: '🍖 Smoker'}), el('b', {textContent: smokerLine()}));
    smoking.hidden = !smokerOn();
    const row3 = a => { const s = applianceState(a); return {key: a.name, name: a.name, node: el('div', {className: s.kind, title: s.cooler ? a.name : `Door ${s.open ? 'open' : 'closed'}`}, el('span', {textContent: a.name}), el('b', {textContent: s.text}), el('em', {textContent: s.cooler ? '' : s.open ? 'door open' : 'door shut'}))}; };
    const wash = cardParts('common', 'chores', CONFIG.appliances.map(row3), devices,
      d => el('div', {className: 'idle'}, el('span', {textContent: nameOf(d)}), el('b', {textContent: deviceState(d)}), el('em', {textContent: ''})));
    commonMeta.chores = wash.edit;
    chores.replaceChildren(...wash.all);
    drawCam();
  };

  let camera = 0, camSig = '', camItems = [];
  const picture = el('img', {alt: 'Camera'});
  const camTabs = el('div', {className: 'row3'}), camBlock = el('div', {className: 'card cam'}, picture, camTabs);
  const view = i => { camera = i; picture.dataset.cam = camItems[i].cam; picture.src = camUrl(camItems[i].cam); [...camTabs.children].forEach((t, k) => t.classList.toggle('on', k === i)); };
  picture.onclick = () => sheet(camItems[camera].name, ...liveCamera(camItems[camera].cam, camItems[camera].name));
  const drawCam = () => {
    const parts = cardParts('common', 'cam', CONFIG.cameras.map(([id, name]) => ({key: id, name, node: {id, name, cam: id, src: camUrl(id)}})), devices,
      d => { const cam = d.entities.find(e => e.startsWith('camera.')).slice(7); return {id: d.id, name: d.name, cam, src: camUrl(cam)}; }, d => d.kind === 'camera');
    commonMeta.cam = parts.edit;
    camItems = [...parts.all];
    const sig = camItems.map(c => c.id).join() + editing;
    camBlock.hidden = !camItems.length;
    if (sig === camSig || !camItems.length) return;                   // only rebuilt when the list changes, so the picture does not reload
    camSig = sig;
    const drop = c => () => {                                          // ✕ while editing: hide a built-in camera, remove an added one
      const cfg = cardCfg('common', 'cam');
      setCard('common', 'cam', CONFIG.cameras.some(([id]) => id === c.id) ? {...cfg, hide: [...cfg.hide, c.id]} : {...cfg, add: cfg.add.filter(x => x !== c.id)});
      changed(); document.getElementById('editpanel')?.refresh?.();
    };
    camTabs.replaceChildren(...camItems.flatMap((c, i) => [button(c.name, () => view(i)), ...(editing ? [button('✕', drop(c), false, 'xline')] : [])]));
    view(Math.min(camera, camItems.length - 1));
  };
  status();
  const redrawQuiet = () => redrawPlan?.watch ? redrawPlan.watch() : redrawPlan?.();       // the 3D house follows changes without being rebuilt
  watchers.push(status, redrawQuiet, () => drawSide());

  // one live button for the shades: shows how many are open and opens a card with every group
  function shadesButton() {
    const all = () => shadeGroups().at(-1)[1], position = i => S(i).current_position ?? (S(i).state === 'closed' ? 0 : 100);
    const label = () => { const ids = all().filter(i => snap.states[i]), open = ids.filter(i => position(i) > 0).length; return ids.length ? `🪟 Shades · ${open === 0 ? 'All Closed' : open === ids.length ? 'All Open' : open + ' of ' + ids.length + ' Open'}` : '🪟 Shades'; };
    const b = el('button', {className: 'big shades', textContent: label(), onclick: e => card(e.clientX, e.clientY, 'Shades', (body, redraw) => {
      for (const [name, ids] of shadeGroups()) {
        const set = p => { ids.forEach(i => put(i, {state: p ? 'open' : 'closed', current_position: p})); };
        const avg = Math.round(ids.reduce((a, i) => a + position(i), 0) / ids.length);
        body.append(el('b', {textContent: name}), row(button('Open', () => { set(100); redraw(); }, avg === 100), button('Closed', () => { set(0); redraw(); }, avg === 0)), slider('Position', avg, set, 0));
      }
    })});
    watchers.push(() => { b.textContent = label(); });
    return b;
  }
  const press = name => { [...document.querySelectorAll('aside button')].find(b => b.textContent === name).click(); commit(); };
  const scene = (text, name = text) => el('button', {className: 'big', textContent: text, onclick: () => press(name)});
  blocks = {
    weather, hvac, chores, smoker: smoking,
    cam: camBlock,
    scenes: shadesButton(),
  };
  side.append(el('div', {className: 'clockline'}, time, date), people, sideBody);

  // edit mode
  const stop = () => { editing = false; panel?.remove(); panel = null; document.body.classList.remove('editing'); redrawPlan?.(); changed(); rest(); };
  if (viewer().admin) editButton = el('button', {onclick: async () => {       // editing is for Home Assistant administrators
    if (editing) return stop();
    if (document.body.dataset.view === 'full' && current !== 'view3d') await go('common');       // the 3D page is edited where it is
    editing = true; clearTimeout(quiet); closePop();
    document.body.classList.add('editing');
    panel = editPanel({devices, done: stop, skyChanged: () => { daylight(); outdoorText(); redrawPlan?.(); },
      view: () => current, sections: () => sections, navItems,
      sideChanged: () => { status(); drawSide(); }, navChanged: () => drawNav(), tabsChanged: () => go(current)});
    document.body.append(panel);
    redrawPlan?.(); changed();
  }}, el('i', {textContent: '✏️'}), el('span', {textContent: 'Edit'}));

  // ---------------- top corner of the picture ----------------
  let skyMode = 'auto';
  const sun = el('button', {className: 'big'});
  const daylight = () => {
    sun.textContent = skyMode === 'day' ? '☀️ Day' : skyMode === 'night' ? '🌙 Night' : '🌤️ Live Sky';
    skyOverride = skyMode === 'auto' ? null : skyMode;
    day = outsideNow().light;
    kick();
  };
  sun.onclick = () => { skyMode = {auto: 'day', day: 'night', night: 'auto'}[skyMode]; daylight(); redrawQuiet(); V3.state?.refresh?.(); };
  daylight();
  setInterval(() => { daylight(); redrawQuiet(); }, 60000);
  const outdoors = el('span', {className: 'outsidenow'});
  const outdoorText = () => outdoors.textContent = outsideText();
  outdoorText();
  watchers.push(daylight, outdoorText);
  // rain, snow and lightning around the house in the picture
  weatherLayer($('#wrap'), (ctx, canvas) => {
    const k = canvas.width / info.res[0];
    for (const [a, b, c, d] of CONFIG.commonRects) {
      const pts = [0, 8].flatMap(z => [[a, b], [c, b], [c, d], [a, d]].map(([x, y]) => screen(x, y, z)));
      pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      const turn = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
      const half = list => { const h = []; for (const p of list) { while (h.length > 1 && turn(h.at(-2), h.at(-1), p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
      const hull = [...half(pts), ...half([...pts].reverse())];
      hull.forEach(([x, y], i) => i ? ctx.lineTo(x * k, y * k) : ctx.moveTo(x * k, y * k));
      ctx.closePath();
    }
  });
  stage.append(el('div', {id: 'corner'}, sun, alertBell(), outdoors));
  startAlerts();

  await go(homeView());
  rest();
}
