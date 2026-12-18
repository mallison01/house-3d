// The live 3D house: your own house.glb (uploaded in Setup > Your House Model) that you can orbit, zoom and tilt, with a button per room.
// three.js is bundled in lib/three (MIT license), loaded only when this page is opened. The model is kept after the first visit.
let goPage = () => {};                                   // set by the screen: opens any page by id (the simple House picture is 'house')
const V3 = {lib: null, state: null};
const v3Slow = () => localStorage.getItem('house3d.slow') === '1';          // remembered per screen, so each tablet decides for itself
const v3Low = () => localStorage.getItem('house3d.low') === '1';
const v3Webgl = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };
const v3Words = k => CONFIG.view3d.words?.[k] ?? k;
const v3File = () => CONFIG.model?.house3d ? `${MEDIA_BASE()}${CONFIG.model.house3d}?v=${mediaStamp}` : '';

async function v3Load() {
  if (V3.lib) return V3.lib;
  const base = new URL('lib/three/', document.baseURI).href;
  const [THREE, {GLTFLoader}, {DRACOLoader}, {OrbitControls}] = await Promise.all([import(base + 'build/three.module.js'),
    import(base + 'jsm/loaders/GLTFLoader.js'), import(base + 'jsm/loaders/DRACOLoader.js'), import(base + 'jsm/controls/OrbitControls.js')]);
  return V3.lib = {THREE, GLTFLoader, DRACOLoader, OrbitControls, base};
}

async function view3dPage(page, devices = [], redrawSetter = null) {
  const wrap = el('div', {className: 'v3d'}), canvasHolder = el('div', {className: 'v3canvas'}), bar = el('div', {className: 'v3bar'}), note = el('div', {className: 'v3note'});
  wrap.append(canvasHolder, bar, note);
  page.replaceChildren(wrap);
  const simple = () => goPage('house');
  if (!v3File() || !v3Webgl()) { const m = v3File() ? 'noWebgl' : 'noModel'; note.append(el('h3', {textContent: v3Words(m)}), el('p', {textContent: v3Words(m + 'Help')}), button(v3Words('simpleView'), simple, true)); return; }
  if (CONFIG.view3d.autoFallback && v3Slow()) {          // this screen was too slow before: offer the simple picture first
    note.append(el('h3', {textContent: v3Words('slowTitle')}), el('p', {textContent: v3Words('slowHelp')}), el('div', {className: 'v3tools'}, button(v3Words('simpleView'), simple, true),
      button(v3Words('tryAnyway'), () => { localStorage.removeItem('house3d.slow'); view3dPage(page, devices); })));
    return;
  }
  note.textContent = v3Words('loading');
  let st = V3.state;
  try {
    const lib = await v3Load(), {THREE} = lib;
    if (!st || st.file !== v3File()) {
      if (st) { st.renderer.dispose(); st.controls.dispose(); }
      const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true});
      renderer.setPixelRatio(v3Low() ? 1 : Math.min(devicePixelRatio, navigator.maxTouchPoints > 0 ? (CONFIG.view3d.pixelRatioTouch ?? 1) : (CONFIG.view3d.pixelRatioMax ?? 1.5)));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.5, 2000);
      const sun = new THREE.DirectionalLight(0xfff2dc, CONFIG.view3d.sun); sun.position.set(-60, 120, 80);
      scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x403830, CONFIG.view3d.ambient), sun);
      const controls = new lib.OrbitControls(camera, renderer.domElement); controls.mouseButtons.MIDDLE = 2;       // the middle button drags the house around
      controls.enableDamping = true; controls.maxPolarAngle = Math.PI / 2 - 0.02;
      const loader = new lib.GLTFLoader();
      loader.setDRACOLoader(new lib.DRACOLoader().setDecoderPath(lib.base + 'jsm/libs/draco/gltf/'));
      const gltf = await loader.loadAsync(v3File(), e => { if (e.total) note.textContent = `${v3Words('loading')} ${Math.round(e.loaded / e.total * 100)}%`; });
      scene.add(gltf.scene);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      st = V3.state = {file: v3File(), renderer, scene, camera, controls, model: gltf.scene, box, roof: gltf.scene.getObjectByName('ROOF'), want: true};
      st.sun = sun; st.hemi = scene.children.find(c => c.isHemisphereLight);
      const tick = () => { st.raf = requestAnimationFrame(tick); if (!st.canvas?.isConnected) return; const now = performance.now(), dt = Math.min(0.05, (now - (st.fanThen || now)) / 1000); st.fanThen = now; if (st.spinning || st.fans.some(f => f.shown)) { for (const f of st.fans) { const target = f.on ? fanRate(f.fanId ? (S(f.fanId).percentage ?? 100) : 100, /exhaust|bath/i.test(f.id)) : 0; f.shown += (target - f.shown) * Math.min(1, dt * 1.5); if (!target && f.shown < 0.05) f.shown = 0; f.group.rotation.y -= f.shown * dt; } st.want = true; }
        if (st.anim?.()) st.want = true;
        st.walkTick?.();
        if ((st.walk ? 0 : controls.update()) || st.want || st.bench) { st.preRender?.(); renderer.render(scene, camera); st.want = false; st.place?.(); } };
      controls.addEventListener('change', () => st.want = true);
      controls.addEventListener('start', () => v3Hand(st, THREE, true));
      controls.addEventListener('end', () => v3Hand(st, THREE, false));
      tick();
    }
    st.canvas = st.renderer.domElement;
    canvasHolder.replaceChildren(st.canvas);
    note.remove();
    const size = () => { const w = canvasHolder.clientWidth, h = canvasHolder.clientHeight; if (!w) return; st.renderer.setSize(w, h); st.camera.aspect = w / h; st.camera.updateProjectionMatrix(); st.want = true; };
    new ResizeObserver(size).observe(canvasHolder); size();
    v3Lights(st, THREE, devices, wrap);
    redrawSetter?.(Object.assign(() => st.rebuild?.(), {watch: () => st.refresh?.()}));       // a state change only refreshes; a layout change rebuilds
    if (CONFIG.view3d.autoFallback && !st.benched) v3Bench(st, wrap, simple);
    v3Bar(bar, st, THREE);
    if (!st.placed) { v3Go(st, THREE, '', false); st.placed = true; }
  } catch (e) { console.error(e); note.replaceChildren(el('h3', {textContent: v3Words('failed')}), el('p', {textContent: String(e.message || e)})); }
}

// where the camera looks from: a saved view per room, else the whole house from above and in front
// A view is framed for a wide screen. On a narrow one (a phone held upright) the same distance cuts off the sides, so the camera backs away in step with how much narrower the screen is.
function v3Narrow(st, spot, designAspect) {
  const k = Math.min(3, Math.max(1, (designAspect || CONFIG.view3d.designAspect || 1.2) / (st.camera.aspect || 1)));
  if (k > 1) spot.pos = spot.target.clone().add(spot.pos.clone().sub(spot.target).multiplyScalar(k));
  return spot;
}
function v3Spot(st, THREE, id) {
  const saved = CONFIG.view3d.views?.[id];
  if (saved) return v3Narrow(st, {pos: new THREE.Vector3(...saved.pos), target: new THREE.Vector3(...saved.target), roof: saved.roof}, saved.aspect);
  const rects = id === 'common' ? CONFIG.commonRects : CONFIG.rooms.find(r => r.id === id)?.rects;           // a room with no saved view is framed from its rectangles on the plan
  if (rects?.length) {
    const k = CONFIG.view3d.feetPerPlanUnit, x0 = Math.min(...rects.map(q => q[0])) * k, y0 = Math.min(...rects.map(q => q[1])) * k, x1 = Math.max(...rects.map(q => q[2])) * k, y1 = Math.max(...rects.map(q => q[3])) * k;
    const cx = (x0 + x1) / 2, cz = (y0 + y1) / 2, dist = Math.max((x1 - x0) / 1.2, (y1 - y0) / 0.85) * 1.5 + 8, tilt = 68 * Math.PI / 180;
    return v3Narrow(st, {pos: new THREE.Vector3(cx, 1 + dist * Math.sin(tilt), cz + dist * Math.cos(tilt)), target: new THREE.Vector3(cx, 1, cz), roof: false});
  }
  const c = st.box.getCenter(new THREE.Vector3()), s = st.box.getSize(new THREE.Vector3()), reach = Math.max(s.x, s.z);
  return v3Narrow(st, {pos: c.clone().add(new THREE.Vector3(0, reach * 0.5, reach * 0.62)), target: c, roof: true});
}
function v3Go(st, THREE, id, glide = true) {
  st.walk?.stop();
  const to = v3Spot(st, THREE, id);
  st.view = id; v3Mark(st); changed(); st.refresh?.();                         // the side column follows the place
  if (st.roof && to.roof !== undefined && CONFIG.view3d.viewsSetRoof) { st.roof.visible = to.roof; st.onRoof?.(); }       // only when Setup says views also set the roof; by default a view button only moves the camera
  const from = {pos: st.camera.position.clone(), target: st.controls.target.clone()}, t0 = performance.now(), ms = glide ? CONFIG.view3d.glideMs : 0;
  const step = now => {
    const k = ms ? Math.min(1, (now - t0) / ms) : 1, e = k * k * (3 - 2 * k);
    st.camera.position.lerpVectors(from.pos, to.pos, e); st.controls.target.lerpVectors(from.target, to.target, e); st.controls.update(); st.want = true;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
// every place the camera can go: the whole house, the common area and each room
const v3Spots = () => [['', v3Words('wholeHouse')], ['common', CONFIG.nav.find(n => n[0] === 'common')?.[1] || 'Common Area'], ...CONFIG.rooms.filter(r => r.id !== 'house' && r.name !== v3Words('wholeHouse')).map(r => [r.id, r.name])];
// the camera was moved by hand (pan, zoom, orbit): no view button is lit any more, and after a quiet moment the page backs out to the primary view
function v3Hand(st, THREE, down) {
  clearTimeout(st.backTimer);
  if (down) { st.view = null; v3Mark(st); return; }
  const cfg = CONFIG.view3d;
  if (!cfg.returnToPrimary || editing) return;
  st.backTimer = setTimeout(() => { if (st.canvas?.isConnected && !editing) v3Go(st, THREE, cfg.primaryView || ''); }, Math.max(1, cfg.returnDelaySec) * 1000);
}
const v3PanelAt = {};
function v3Bar(bar, st, THREE) {
  const spots = v3Spots();
  const chips = spots.map(([id, name]) => { const b = button(name, () => v3Go(st, THREE, id)); b.dataset.view = id; return b; });
  st.chips = chips; v3Mark(st);
  const roofButton = button('', () => { st.roof.visible = !st.roof.visible; st.onRoof(); });
  st.onRoof = () => { roofButton.textContent = st.roof.visible ? v3Words('hideRoof') : v3Words('showRoof'); st.want = true; };
  st.onRoof();
  const walkButton = button('', () => v3Walk(st, THREE));
  st.onWalk = () => { walkButton.textContent = st.walk ? (CONFIG.view3d.words?.exitWalk ?? 'Leave Walk Through') : (CONFIG.view3d.words?.walk ?? 'Walk Through'); };
  st.onWalk();
  const hiddenButton = button('', () => { st.showHidden = !st.showHidden; st.onHidden(); st.place?.(); });
  st.onHidden = () => { hiddenButton.textContent = st.showHidden ? 'Hide Hidden Fixtures' : 'Show Hidden Fixtures'; hiddenButton.classList.toggle('on', !!st.showHidden); };
  const undoButton = button('Undo', () => undoEdit()); undoButton.hidden = !editing; st.undoButton = undoButton;
  // a tap area placed in the middle of the screen, on whatever surface is there (a garage door, a window shade, the 3D printer); tap it in Edit to choose its device
  const tapAreaButton = button('Add Tap Area', () => {
    const k = CONFIG.view3d.feetPerPlanUnit, p = st.occ3?.pointAt(0, 0, 0.3) || st.controls.target, plan = [Math.round(p.x / k), Math.round(p.z / k)], where = roomAtPlan('house', plan), key = where === 'common' ? 'outside' : where;
    ((layout.zones ||= {})[key] ||= []).push({id: 'z' + Date.now().toString(36), name: 'Tap Area', at: plan, z: Math.round(p.y * 10) / 10, size: 28, device: '', tap: 'toggle', hold: 'card'});
    saveLayout(); st.rebuild(); note?.('Tap area added. Tap it to choose what it controls, drag it onto the spot.');
  });
  const cornersButton = button('Draw Tap Area Corners', () => {
    if (st.drawZone) {                                                     // second press: make the area from the corners clicked so far
      const pts = st.drawZone.pts; st.drawZone.off(); st.drawZone = null;
      if (pts.length >= 3) {
        const k = CONFIG.view3d.feetPerPlanUnit, c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length], [0, 0, 0]), plan = [Math.round(c[0] / k), Math.round(c[2] / k)], where = roomAtPlan('house', plan), key = where === 'common' ? 'outside' : where;
        ((layout.zones ||= {})[key] ||= []).push({id: 'z' + Date.now().toString(36), name: 'Tap Area', shape: 'poly3d', pts3: pts.map(p => p.map(v => +v.toFixed(2))), at: plan, z: +c[1].toFixed(1), size: 28, device: '', tap: 'toggle', hold: 'card'});
        saveLayout(); note?.('Tap area made. Tap it in Edit to choose its device.');
      } else note?.('A tap area needs at least three corners.');
      st.rebuild(); cornersButton.textContent = 'Draw Tap Area Corners'; cornersButton.classList.remove('on'); return;
    }
    const THREEL = V3.lib.THREE, pts = [], dots = [], line = new THREEL.Line(new THREEL.BufferGeometry(), new THREEL.LineBasicMaterial({color: 0xff922b, depthTest: false}));
    line.renderOrder = 999; st.group.add(line);
    const onClick = e => {
      if (e.button) return;
      const r = st.canvas.getBoundingClientRect(), p = st.occ3?.pointAt((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, 0.05); if (!p) return;
      e.stopPropagation(); pts.push([p.x, p.y, p.z]);
      const dot = new THREEL.Mesh(new THREEL.SphereGeometry(0.18, 10, 10), new THREEL.MeshBasicMaterial({color: 0xff922b, depthTest: false})); dot.position.set(p.x, p.y, p.z); dot.renderOrder = 999; st.group.add(dot); dots.push(dot);
      line.geometry.setFromPoints([...pts, pts[0]].map(q => new THREEL.Vector3(...q))); st.want = true; note?.(`${pts.length} corner${pts.length > 1 ? 's' : ''}. Click the next corner, or press the button again to finish.`);
    };
    st.canvas.addEventListener('click', onClick, true);
    st.drawZone = {pts, off: () => { st.canvas.removeEventListener('click', onClick, true); line.removeFromParent(); dots.forEach(d => d.removeFromParent()); st.want = true; }};
    cornersButton.textContent = 'Finish Tap Area'; cornersButton.classList.add('on'); note?.('Click each corner of the area on the surface (a door, a shade, a printer).');
  });
  cornersButton.hidden = !editing; st.cornersButton = cornersButton;
  tapAreaButton.hidden = !editing; st.tapAreaButton = tapAreaButton;
  st.hiddenButton = hiddenButton; hiddenButton.hidden = !editing; st.onHidden();
  const tools = [
    walkButton,
    ...(viewer().admin ? [hiddenButton, undoButton, tapAreaButton, cornersButton] : []),
    ...(st.roof ? [roofButton] : []),
    ...(viewer().admin ? [button(v3Words('saveView'), () => {
      const name = prompt(v3Words('saveViewAsk'), spots[0][1]);
      const hit = spots.find(s => s[1].toLowerCase() === (name || '').trim().toLowerCase());
      if (!hit) return;
      setConfigIn('view3d', 'views', {...(CONFIG.view3d.views || {}), [hit[0]]: {pos: st.camera.position.toArray().map(n => +n.toFixed(2)), target: st.controls.target.toArray().map(n => +n.toFixed(2)), roof: st.roof ? st.roof.visible : true, aspect: +st.camera.aspect.toFixed(2)}});
    })] : []),
  ];
  bar.replaceChildren(el('div', {className: 'v3rooms'}, ...chips), el('div', {className: 'v3tools'}, ...tools, button(v3Words('simpleView'), () => goPage('house'))));
}

// ---------------- the house on the screen: everything the simple view has, placed in 3D ----------------
// st.group holds what is drawn in the model (ceiling fans, light on the floors); st.layer holds the real buttons (the same ones as on the plan):
// device dots, light buttons, tap areas, shades. Positions are plan units: model position = (x, height, y) / 20.7.
function v3Lights(st, THREE, devices, wrap) {
  const cfg = new Proxy({}, {get: (_, key) => CONFIG.view3d[key]}), k = CONFIG.view3d.feetPerPlanUnit;
  st.group?.removeFromParent();
  const group = st.group = new THREE.Group();
  st.scene.add(group);
  const wanted = d => d.points?.length && cfg.kinds[d.kind] !== false;
  // ceiling fans, drawn for real flat on the ceiling so they turn correctly as you move around
  st.fans = devices.filter(d => wanted(d) && d.kind === 'fan').flatMap(d => d.points.map(([x, y]) => {
    const fan = new THREE.Group(), exhaust = /exhaust|bath/i.test(d.name + d.id), r = exhaust ? 0.45 : 2.1;
    const wood = new THREE.MeshStandardMaterial({color: exhaust ? 0xcfd3da : 0x7a5a3a, roughness: 0.6});
    fan.add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.13, r * 0.13, 0.35, 16), new THREE.MeshStandardMaterial({color: 0x2a2d33, roughness: 0.4})));
    const n = exhaust ? 6 : 5;
    for (let i = 0; i < n; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(r * 0.88, 0.03, r * 0.22), wood), arm = new THREE.Group();
      blade.position.x = r * 0.58; blade.rotation.x = 0.16; arm.add(blade); arm.rotation.y = i * Math.PI * 2 / n; fan.add(arm);
    }
    fan.position.set(x * k, (d.z ?? 7.5) - 0.4, y * k); group.add(fan);
    const before = (st.fanKeep ||= {})[d.id]; if (before) fan.rotation.y = before.group.rotation.y;       // a rebuild carries on from where the blades were
    const entry = {id: d.id, entities: d.entities, fanId: fanEntityOf(d), group: fan, on: false, shown: before?.shown || 0}; st.fanKeep[d.id] = entry; return entry;
  }));
  v3Floors(st, THREE, devices, group);
  st.devices = devices;
  v3Items(st, THREE, devices, wrap);
  if (st.refresh) watchers.splice(watchers.indexOf(st.refresh), 1);
  const refresh = st.refresh = () => {
    if (!st.canvas?.isConnected) return;
    for (const f of st.fans) f.on = v3Active({kind: 'fan', entities: f.entities, fanId: f.fanId});
    st.spinning = st.fans.some(f => f.on);
    const night = 1 - outsideNow().light;                            // 0 by day, 1 at night
    st.hemi.intensity = cfg.ambient * (1 - night * (1 - cfg.nightAmbient)); st.sun.intensity = cfg.sun * (1 - night * 0.9);
    v3FloorLight(st, THREE, devices, night);
    st.paint?.();
    st.want = true;
  };
  watchers.push(refresh); refresh();
}

// light on the floor: each lit light brightens its own room's floor, and only that room (never over a wall into the next)
function v3Floors(st, THREE, devices, group) {
  const cfg = CONFIG.view3d, k = cfg.feetPerPlanUnit, floorRay = new THREE.Raycaster(), house = st.model.getObjectByName('HOUSE') || st.model;
  st.floors = [];
  const rooms = [...CONFIG.rooms.filter(r => r.rects).map(r => [r.id, r.rects]), ['common', CONFIG.commonRects]];
  for (const [key, rects] of rooms) {
    const uniforms = {uPos: {value: Array.from({length: 24}, () => new THREE.Vector3())}, uCol: {value: Array.from({length: 24}, () => new THREE.Vector3())}, uN: {value: 0}, uReach: {value: cfg.lightReach}, uMax: {value: cfg.floorGlowMax ?? 0.7}};
    const material = new THREE.ShaderMaterial({uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2,
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: 'varying vec3 w; uniform vec3 uPos[24]; uniform vec3 uCol[24]; uniform int uN; uniform float uReach; uniform float uMax; void main(){ vec3 c = vec3(0.0); for (int i = 0; i < 24; i++) { if (i >= uN) break; float d = distance(w.xz, uPos[i].xz) / uReach; float f = max(0.0, 1.0 - d); c += uCol[i] * f * f * uPos[i].y; } c = uMax * (1.0 - exp(-c / uMax)); gl_FragColor = vec4(c, 1.0); }'});
    const meshes = rects.map(([a, b, c, d]) => {
      const w = (c - a) * k, h = (d - b) * k, cx = (a + c) / 2 * k, cz = (b + d) / 2 * k;
      floorRay.set(new THREE.Vector3(cx, 3, cz), new THREE.Vector3(0, -1, 0));
      const hit = floorRay.intersectObject(house, true)[0], y = (hit ? hit.point.y : 0) + 0.06;       // the real floor height under that room
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); m.rotation.x = -Math.PI / 2; m.position.set(cx, y, cz); m.renderOrder = 2; group.add(m); return m;
    });
    st.floors.push({key, uniforms, meshes});
  }
}
function v3FloorLight(st, THREE, devices, night) {
  const cfg = CONFIG.view3d, k = cfg.feetPerPlanUnit, byRoom = {}, halos = [];
  for (const d of devices) {
    if (!d.points?.length || cfg.kinds[d.kind] === false || d.lightEntity === 'none') continue;
    const ids = d.entities.filter(e => e.startsWith('light.') && !e.includes('_segment_') && snap.states[e]);       // a WLED segment stays "on" while its strip is switched off at the main light, so it never counts
    if (!ids.length || !ids.some(e => S(e).state === 'on')) continue;
    const level = (ids.map(e => S(e).brightness).find(v => v != null) ?? 255) / 255, lo = CONFIG.glowMin ?? 0.35, bright = (CONFIG.glowStrength ?? 1) * (lo + (1 - lo) * level), colorful = ids.find(canColor);
    const color = new THREE.Color(colorful && S(colorful).picked ? S(colorful).picked : '#ffe2b0');
    for (const [x, y] of d.points) (byRoom[roomKeyOf(d)] ||= []).push({x: x * k, z: y * k, s: bright, color});
    // a light below the ceiling (a cabinet strip, a lamp) also glows where it is, since the floor is too far to show it
    const outdoors = roomKeyOf(d) === 'outside';
    if (outdoors && st.view && st.view !== 'outside') { /* a room's own view shows no outside lights; the Outside view and the whole house (which is what you get after turning the picture) do */ }
    else if (outdoors) {                                              // an outside light glows where it is and lights the ground under it; a string of lights (eaves, trim) glows all along its path, like the cabinet strips
      const path = d.points.length > 1 ? [...d.points, ...(d.closed ? [d.points[0]] : [])] : d.points, spacing = cfg.stringSpacingFt ?? 1.5, pts = [];
      for (let n = 0; n < path.length; n++) {
        const a = path[n], b = path[n + 1];
        if (!b) { pts.push(a); break; }
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) * k, steps = Math.max(1, Math.round(len / spacing));
        for (let t = 0; t < steps; t++) pts.push([a[0] + (b[0] - a[0]) * t / steps, a[1] + (b[1] - a[1]) * t / steps]);
      }
      const many = pts.length > d.points.length;
      pts.forEach(([x, y], i) => {
        halos.push({key: d.id + 'o' + i, out: true, x: x * k, y: d.z ?? 8, z: y * k, s: bright * (many ? 0.8 : 1), color, size: many ? (cfg.stringGlowSizeFt ?? 1.8) : (cfg.outsideHaloSize ?? 2.5)});
        if (!many || i % 2 === 0) halos.push({key: d.id + 'o' + i + 'g', out: true, x: x * k, y: 0.15, z: y * k, s: bright * (cfg.outsideGroundStrength ?? 0.35), color, size: (many ? (cfg.stringGlowSizeFt ?? 1.8) : (cfg.outsideHaloSize ?? 2.5)) * 1.6});
      });
    }
    else if ((d.z ?? 8) <= (cfg.haloMaxHeight ?? 6)) d.points.forEach(([x, y], i) => halos.push({key: d.id + i, x: x * k, y: d.z ?? 4, z: y * k, s: bright, color}));
  }
  st.halos ||= new Map();
  const size = cfg.haloSize ?? 5, seen = new Set();
  for (const h of halos) {
    seen.add(h.key);
    let sprite = st.halos.get(h.key);
    if (!sprite) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.3, 'rgba(255,255,255,.45)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
      sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending}));       // hidden by walls, so a light never glows through one
      sprite.renderOrder = 3; st.scene.add(sprite); st.halos.set(h.key, sprite);
    }
    sprite.position.set(h.x, h.y, h.z); sprite.scale.set(h.size ?? size, h.size ?? size, 1);
    sprite.material.color.copy(h.color); sprite.material.opacity = Math.min(1, (cfg.haloStrength ?? 0.8) * h.s * (h.out ? (cfg.outsideDayGlow ?? 0.7) + (1 - (cfg.outsideDayGlow ?? 0.7)) * night : 0.35 + 0.65 * night)); sprite.visible = true;
  }
  for (const [key, sprite] of st.halos) if (!seen.has(key)) sprite.visible = false;
  for (const f of st.floors) {
    const list = (byRoom[f.key] || []).slice(0, 24);
    f.uniforms.uN.value = list.length; f.uniforms.uReach.value = cfg.lightReach; f.uniforms.uMax.value = cfg.floorGlowMax ?? 0.7;
    list.forEach((l, i) => { f.uniforms.uPos.value[i].set(l.x, l.s * cfg.lightStrength * (0.55 + 0.9 * night), l.z); f.uniforms.uCol.value[i].set(l.color.r, l.color.g, l.color.b); });
  }
}

// the buttons over the model: same ones, same taps and holds, same editing as the plan
function v3Items(st, THREE, devices, wrap) {
  const cfg = new Proxy({}, {get: (_, key) => CONFIG.view3d[key]}), k = CONFIG.view3d.feetPerPlanUnit, cam = cameraOf(info);       // live: a setting changed in the edit card (Snap to Surfaces, Nudge Step) takes effect at once, not after a rebuild
  st.layer?.remove();
  const layer = st.layer = el('div', {className: 'v3pins'});
  wrap.append(layer);
  st.items = [];
  parityClear('v3');
  const commonPlan = pc => cam.back(pc[0] / 100 * info.res[0], pc[1] / 100 * info.res[1], 0).map(Math.round);       // the common picture keeps percents; everything else plan units
  const raycaster = new THREE.Raycaster(), occ = v3Occlusion(st, THREE);
  const queue = fn => V3.q = (V3.q || Promise.resolve()).then(fn).catch(() => {});             // saves go one after another so they never collide
  const panel = st.panel = (st.panel?.remove(), el('div', {className: 'v3edit', hidden: true}));
  wrap.append(panel);
  // the 3D position panel for the button being edited: height, nudge, snap
  // height, nudge and snap for the button being edited; a device's own edit card carries them (st.positionControls), other buttons get the small panel
  const positionBody = (first, again) => {
    const id = first.drag.id, cur = () => st.items.find(i => i.drag?.id === id) || first;
    const n = cfg.nudgeFt ?? 0.5, planOf = () => [Math.round(cur().at.x / k), Math.round(cur().at.z / k)];
    const height = el('input', {type: 'number', step: '0.1', value: first.at.y.toFixed(1)});
    const moveTo = (plan, z) => { const it = cur(); it.at.set(plan[0] * k, z, plan[1] * k); it.drag.save(plan, z); height.value = z.toFixed(1); st.place(); };
    height.onchange = () => { const z = parseFloat(height.value); if (!isNaN(z)) moveTo(planOf(), Math.round(z * 10) / 10); };
    const nudge = (dx, dy, dz) => () => { const p = planOf(); moveTo([p[0] + Math.round(dx / k), p[1] + Math.round(dy / k)], Math.round((cur().at.y + dz) * 10) / 10); };
    return [field('Height (feet)', height),
      el('div', {className: 'nudge'}, button('Higher', nudge(0, 0, n)), button('North', nudge(0, -n, 0)), button('Lower', nudge(0, 0, -n)), button('West', nudge(-n, 0, 0)), button('South', nudge(0, n, 0)), button('East', nudge(n, 0, 0))),
      field('Snap to Surfaces', choice([[true, 'On'], [false, 'Off']], cfg.snap !== false, v => { setConfigIn('view3d', 'snap', v); again(); }))];
  };
  st.positionControls = () => {
    const it = st.items.find(i => i.drag?.id === st.selId);
    return editing && it ? el('div', {className: 'v3aim v3pos'}, el('h5', {textContent: 'Position in 3D'}), ...positionBody(it, () => pop?.redraw())) : null;
  };
  const drawPanel = st.drawPanel = item => {
    if (!panel.isConnected) wrap.append(panel);
    const own = item && cardTail && pop?.box.isConnected;             // when the button's own edit card is open, it carries these controls: one menu, not two
    panel.hidden = !editing || !item || !!own;
    v3Gizmo(st, !editing || !item ? null : item);
    if (!item) cardTail = null;
    if (panel.hidden) return;
    const title = el('b', {textContent: item.node.title || 'Button', title: 'Drag to move this panel'});
    dragByHandle(title, panel, v3PanelAt);
    if (v3PanelAt.left != null) { panel.style.left = v3PanelAt.left + 'px'; panel.style.top = v3PanelAt.top + 'px'; panel.style.right = 'auto'; }
    panel.replaceChildren(title, ...positionBody(item, () => drawPanel(item)),
      ...[v3CamControls(item.drag, () => drawPanel(item))].filter(Boolean),
      button('Done', () => { st.selId = ''; drawPanel(null); v3AimHandle(st); }));
  };
  const add = (node, key, at, drag) => {
    layer.append(node);
    const item = {node, key, at, drag};
    st.items.push(item);
    if (!drag) return item;
    node.addEventListener('pointerdown', e => {                               // editing: drag to move (snapping to what is under the pointer), tap to edit (the plan's own behavior)
      if (!editing || e.button) return;                                     // only the main button moves or edits; right and middle buttons belong to the camera
      if (st.gizmoHit?.(e)) return void st.gizmoDown(e);                   // a move arrow drawn over this button wins: it was grabbed, not the button
      e.preventDefault(); e.stopPropagation();
      const from = [e.clientX, e.clientY]; let moved = false;
      const spot = m => {
        const r = st.canvas.getBoundingClientRect(), nx = (m.clientX - r.left) / r.width * 2 - 1, ny = -((m.clientY - r.top) / r.height) * 2 + 1;
        if (cfg.snap !== false) { const p = occ.pointAt(nx, ny, cfg.snapOffsetFt ?? 0.3); if (p && !(at.y > 2 && p.y < 0.6)) return {plan: [Math.round(p.x / k), Math.round(p.z / k)], z: Math.round(p.y * 10) / 10}; }
        const hit = new THREE.Vector3();
        raycaster.setFromCamera(new THREE.Vector2(nx, ny), st.camera);
        return raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -at.y), hit) ? {plan: [Math.round(hit.x / k), Math.round(hit.z / k)], z: null} : null;       // no surface: slide at the current height
      };
      const move = m => { if (Math.hypot(m.clientX - from[0], m.clientY - from[1]) > 6) { moved = true; const s = spot(m); if (s) { at.set(s.plan[0] * k, s.z ?? at.y, s.plan[1] * k); st.place(); } } };
      const up = m => {
        removeEventListener('pointermove', move);
        if (!moved) { st.selId = drag.id; closePop(true); cardTail = () => st.positionControls(); const opened = drag.edit(m); drawPanel(item); v3AimHandle(st); return opened; }
        const s = spot(m); if (s) drag.save(s.plan, s.z);
        st.selId = drag.id; st.rebuild();
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up, {once: true});
    });
    return item;
  };
  const dotSize = scale => 30 * scale + 'px';
  const grp = new Set(Object.values(layout.groups || {}).flat());
  const members = d => [d, ...membersOf(d).map(id => devices.find(o => o.id === id)).filter(Boolean)];
  const bare = d => d.kind === 'fan' && (filterFan(d) || fanEntityOf(d)) && !editing && !(d.fanIcon === 'show' || (d.fanIcon == null && layout.fanIcons));
  const paints = [];
  // devices: the plan's own rule for which show, with its icons, ghost tap areas, alert color and tap/hold
  for (const d of devices) {
    if (!d.points?.length || cfg.kinds[d.kind] === false) continue;
    const special = d.line || grp.has(d.id);                // part of a strip or a combined device: no button of its own, but placeable (Show Hidden Fixtures)
    if (special && d.kind !== 'light' && d.kind !== 'fan') continue;
    const shown = onMap(d) && (d.kind !== 'climate' || d.entities.some(e => e.startsWith('climate.')));
    const extra = (special || !shown) && (d.kind === 'light' || d.kind === 'fan');      // a light with no button of its own: built too, but only on screen while Show Hidden Fixtures is on, so it can be placed
    if (!shown && !extra) continue;                         // the plan's own rule: a shade or door button only shows when it is set to show
    const key = roomKeyOf(d) || 'outside', fanBlades = (d.kind === 'fan' && fanEntityOf(d)) || filterFan(d);
    d.points.forEach(([x, y], index) => {
      const lit = members(d).find(p => p.kind === 'light' || fanLight(p)), ghost = (d.hideIcon || v3CamType(d)) && !alerting(d);       // a camera drawn as a model keeps an invisible button over it
      const dot = el('button', {className: 'spot keep devspot' + (v3CamType(d) ? ' camghost' : ''), title: nameOf(d)});
      const at = new THREE.Vector3(x * k, (d.z || 0) > 0 ? d.z : 3, y * k);
      if (bare(d) && fanBlades) { dot.classList.add('ghost'); dot.style.setProperty('--dot', dotSize(1.7)); pressable(dot, e => deviceCard(d, e.clientX, e.clientY), quickToggle(d, devices, true)); at.y = (d.z ?? 7.5) - 0.4; }
      else {
        if (ghost) dot.style.setProperty('--dot', dotSize(d.tapSize || (v3CamType(d) ? 1 : 1.5)));
        pressable(dot, e => deviceCard(d, e.clientX, e.clientY), quickToggle(d, devices));
        paints.push(() => {
          const on = lit ? deviceLight(lit).on() : members(d).flatMap(p => p.entities).some(e => S(e).state === 'on' && /^(light|fan|switch)\./.test(e));
          fillIcon(dot, deviceIcon(d, devices), '•', on);
          dot.classList.toggle('on', on); dot.classList.toggle('alert', !!alerting(d)); dot.classList.toggle('ghost', !!ghost);
          if (d.kind === 'climate') { const ce = d.entities.find(e => e.startsWith('climate.')), t = ce && S(ce).current_temperature; if (t != null) dot.dataset.read = round(t) + '°'; else delete dot.dataset.read; }
        });
      }
      if (!extra) parityNote('v3', parityDevice(d, index, devices, bare(d) && fanBlades));
      const made = add(dot, key, at, {id: `D:${d.id}:${index}`, edit: m => editDevice(d, m.clientX, m.clientY, devices, devices, st.rebuild), save: (p, z) => {
        d.points[index] = p; if (z != null) d.z = z;
        queue(async () => { await savePoint(d.id, index, p); if (z != null) await savePatch([d.id], {z}); });
      }});
      if (extra) { made.hiddenFixture = true; dot.classList.add('hiddenfix'); }
    });
  }
  // light buttons: the lights the plan's buttons control, with its own card and tap
  const roomKeys = [...CONFIG.rooms.filter(r => r.rects).map(r => r.id), 'common', 'outside'];
  for (const key of roomKeys) {
    const list = lightButtonList(key, devices, devices, lights, grp);          // the plan's own builder, so the buttons are the same ones
    for (const b of list) {
      if (!editing && !b.members.length) continue;
      const dot = el('button', {className: 'spot lightsmark', title: b.title});
      pressable(dot, e => roomLightsCard(e.clientX, e.clientY, b.title, b.members.map(d => lightItem(d, devices))), () => { const items = b.tapped.map(d => lightItem(d, devices)), on = items.some(i => i.on()); items.forEach(i => i.setOn(!on)); });
      parityNote('v3', parityLights(b, devices));
      paints.push(() => { fillIcon(dot, b.g?.icon || '💡'); dot.classList.toggle('on', b.members.some(d => lightItem(d, devices).on())); });
      add(dot, key, new THREE.Vector3(b.at[0] * k, b.g?.z ?? 6.5, b.at[1] * k), {id: `L:${b.key}:${b.g?.id}`, edit: m => b.g && groupEditor(m.clientX, m.clientY, b.key, b.g, b.cands, st.rebuild, devices), save: (at, z) => {
        const mine = keepGroups(b.key, b.cands).find(x => x.id === b.g.id);
        if (b.key === 'common') (layout.houseAt ||= {})[b.g.id] = at;
        else { if (mine) mine.at = at; if (b.g.id === 'all') (layout.marks ||= {})[b.key] = at; }
        if (mine && z != null) mine.z = z;
        saveLayout();
      }});
    }
  }
  // tap areas: invisible spots that open or flip a device (outlined while editing)
  for (const [key, zones] of Object.entries(layout.zones || {})) for (const z of zones) {
    if (!z.at) continue;
    const plan = key === 'common' ? commonPlan(z.at) : z.at, node = el('button', {className: 'spot keep zonespot ghost', title: z.name || 'Tap Area'});
    node.style.setProperty('--dot', dotSize(Math.max(1.3, Math.min(3, (z.size || 28) / 22))));
    if (z.shape !== 'poly3d') { zonePress(node, z, devices); parityNote('v3', parityZone(z, devices)); }
    add(node, roomAtPlan(key, plan), new THREE.Vector3(plan[0] * k, z.z ?? 3, plan[1] * k), {id: `Z:${z.id}`, edit: m => zoneEditor(m.clientX, m.clientY, key, z, devices, st.rebuild), save: (p, height) => {
      if (z.shape === 'poly3d') { const dx = (p[0] - z.at[0]) * k, dz = (p[1] - z.at[1]) * k, dy = height != null ? height - (z.z ?? 0) : 0; z.pts3 = z.pts3.map(([x, y, w]) => [+(x + dx).toFixed(2), +(y + dy).toFixed(2), +(w + dz).toFixed(2)]); }
      z.at = key === 'common' ? cam.at(p[0], p[1], 0).map((v, i) => Math.round(v / info.res[i] * 1000) / 10) : p; if (height != null) z.z = height; saveLayout();
    }});
    if (z.shape === 'poly3d') st.items[st.items.length - 1].editOnly = true;
  }
  v3Props(st, THREE, {add, paints, devices, k, occ, raycaster});
  v3PolyZones(st, THREE, {devices, k, occ, raycaster});
  st.paint = () => paints.forEach(f => f());
  st.rebuild = () => { st.group?.removeFromParent(); st.fans.forEach(() => {}); v3Lights(st, THREE, devices, wrap); };
  // which items show: every button that can really be seen. The model is drawn as depth (occlude3d.js), so a button behind a wall, a floor or a piece of
  // furniture is hidden, in every view and with the roof on or off. Setup > 3D House can also limit a room view to that room's buttons (off by default).
  const eye = new THREE.Vector3();
  st.place = () => {
    if (!editing && st.showHidden) { st.showHidden = false; st.onHidden?.(); }
    if (editing && !st.wasEditing && cfg.showHiddenOnEdit !== false) { st.showHidden = true; st.onHidden?.(); }       // opening Edit shows the hidden fixtures at once; the button still hides them
    st.wasEditing = !!editing;
    st.hiddenButton && (st.hiddenButton.hidden = !editing); st.undoButton && (st.undoButton.hidden = !editing); st.tapAreaButton && (st.tapAreaButton.hidden = !editing); st.cornersButton && (st.cornersButton.hidden = !editing);
    const w = st.canvas.clientWidth, h = st.canvas.clientHeight, v = new THREE.Vector3(), view = st.view ?? '', solid = cfg.hideBehind !== false && occ.update();
    for (const it of st.items) {
      let here = !cfg.onlyRoom || view === '' || it.key === view;
      if (it.drag?.id?.startsWith('L:outside:') && view !== 'outside') here = false;      // the outside lights button belongs to the Outside view only
      if (it.hiddenFixture && !(st.showHidden && editing)) here = false;
      if (it.editOnly && !editing) here = false;        // hidden fixtures only appear while editing, with the toggle on
      v.copy(it.at).project(st.camera);
      let show = here && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      let behind = false;
      if (show && solid) behind = occ.hidden(v.x, v.y, -eye.copy(it.at).applyMatrix4(st.camera.matrixWorldInverse).z);
      if (behind) show = !!(st.showHidden && editing);              // while editing, Show Hidden Fixtures keeps the buttons behind walls on screen (dashed) so they can be placed
      it.node.classList.toggle('behind', behind && show);
      it.node.style.display = show ? '' : 'none';
      if (show) { it.node.style.left = (v.x + 1) / 2 * w + 'px'; it.node.style.top = (1 - v.y) / 2 * h + 'px'; }
    }
  };
  st.paint(); st.place();
  drawPanel(st.items.find(i => i.drag?.id === st.selId));          // the position panel stays on the button being edited
  st.occ3 = occ;
}
// Setup > 3D House
function view3dEditor(redraw) {
  const cfg = () => CONFIG.view3d, set = (key, value) => setConfigIn('view3d', key, value);        // the page draws everything again each time it opens
  const num = (label, key, min, max, hint) => field(label, textBox(String(cfg()[key]), v => { const n = parseFloat(v); if (n >= min && n <= max) set(key, n); }, 'number'), hint);
  const WORDS = [['wholeHouse', 'Whole House Button'], ['hideRoof', 'Hide Roof Button'], ['showRoof', 'Show Roof Button'], ['walk', 'Walk Through Button'], ['exitWalk', 'Leave Walk Through Button'], ['saveView', 'Save View Button'], ['saveViewAsk', 'Save View Question'],
    ['simpleView', 'Simple View Button'], ['tryAnyway', 'Try 3D Anyway Button'], ['keep3d', 'Keep 3D Button'], ['slowTitle', 'Slow Screen Title'], ['slowHelp', 'Slow Screen Message'], ['slowNotice', 'Slow Notice'], ['noWebgl', 'No 3D Title'], ['noWebglHelp', 'No 3D Message'], ['loading', 'Loading Message'], ['failed', 'Could Not Open Title'], ['noModel', 'No Model Title'], ['noModelHelp', 'No Model Message']];
  const views = Object.keys(cfg().views || {});
  return [
    el('small', {textContent: 'The 3D House page shows your uploaded model (Your House Model) with every light device glowing where it is on the plan, at its height, in its real color and brightness.'}),
    field('Fall Back to the Simple View', choice([[false, 'Off'], [true, 'On']], cfg().autoFallback, v => set('autoFallback', v)), 'When on, a screen that cannot keep up first lowers the 3D quality, then offers the simple picture of the house (remembered separately on each screen).'),
    num('Slowest Smooth Speed', 'minFps', 1, 60, 'Frames per second below which a screen counts as too slow for 3D.'),
    field('This Screen', button('Check Speed Again', () => { localStorage.removeItem('house3d.slow'); localStorage.removeItem('house3d.low'); if (V3.state) V3.state.benched = false; note?.('Speed check cleared. Open the 3D House page to test again.'); }), 'Forgets this screen\'s speed result.'),
    el('h4', {textContent: 'Devices Shown in 3D'}),
    el('small', {textContent: 'Devices appear as the same dots as on the plan, with the same icons, tap and hold. A device the plan hides (Edit > Show on the plan) stays hidden here too; this list can hide whole kinds on top of that.'}),
    ...Object.keys(cfg().kinds).map(kind => field(kind[0].toUpperCase() + kind.slice(1), choice([[false, 'Hide'], [true, 'Show']], cfg().kinds[kind] !== false, v => { set('kinds', {...cfg().kinds, [kind]: v}); redraw(); }))),
    el('h4', {textContent: 'Lighting'}),
    num('Daylight Strength', 'ambient', 0, 5, 'Overall brightness of the house by day.'),
    num('Sun Strength', 'sun', 0, 6, 'Strength of the sunlight.'),
    num('Night Brightness', 'nightAmbient', 0, 1, 'How much of the daylight strength is left at night (0 = black).'),
    num('Light Reach', 'lightReach', 2, 40, 'How far a lit light brightens the floor around it, in feet. Light stays inside its own room.'),
    num('Glow Halo Maximum Height (feet)', 'haloMaxHeight', 0, 20, 'Lights mounted this low or lower (cabinet strips, lamps) glow where they hang as well as on the floor. Ceiling lights only light the floor.', 6),
    num('Glow Halo Strength', 'haloStrength', 0, 3, 'How bright the glow around a low light is.'),
    num('Glow Halo Size (feet)', 'haloSize', 0.5, 20, 'How wide the glow around a low light is.', 3),
    num('Outside Light Glow Size (feet)', 'outsideHaloSize', 1, 30, 'How wide the glow around an outside light (eaves, porch, sconce) is. The glow on the ground is larger.', 3),
    num('String Light Glow Size (feet)', 'stringGlowSizeFt', 0.5, 10, 'How wide the glow of each bulb along a string of outside lights is.', 3),
    num('String Light Spacing (feet)', 'stringSpacingFt', 0.5, 6, 'Distance between the glow points along a string of outside lights.', 3),
    num('Outside Glow By Day', 'outsideDayGlow', 0, 1, 'How much of its night brightness an outside light glow keeps in the daytime (1 is the same all day).', 3),
    num('Outside Ground Glow', 'outsideGroundStrength', 0, 2, 'How bright the glow on the ground under an outside light is, compared with the light itself.', 3),
    num('Brightest Floor Glow', 'floorGlowMax', 0.1, 3, 'Where several lights overlap (the kitchen cans) their glow adds up; it eases off toward this ceiling instead of blowing out to white. Raise Light Strength to brighten a dim room like the dining room.'),
    num('Light Strength', 'lightStrength', 0, 5, 'How strongly lit lights brighten the floor.'),
    field('Hide Buttons Behind Walls', choice([[false, 'Off'], [true, 'On']], cfg().hideBehind !== false, v => set('hideBehind', v)), 'A button behind a wall, a floor or a piece of furniture is hidden, in every view, with the roof on or off. Buttons show wherever they can really be seen, for example through a doorway.'),
    num('Wall Allowance', 'occludeSlackFt', 0, 10, 'Feet a button may sit inside or beside a surface before it counts as hidden. Raise it if buttons on walls or ceilings disappear.'),
    num('Wall Test Interval', 'occludeEveryMs', 0, 2000, 'Milliseconds between hidden-button checks while you move the camera. Higher is smoother on a slow screen.'),
    num('Sharpness on Touch Screens', 'pixelRatioTouch', 0.5, 3, 'Drawing detail on tablets and phones (1 is fastest, 2 is sharpest). Reload the page after changing it.'),
    num('Sharpness on Computers', 'pixelRatioMax', 0.5, 3, 'The most drawing detail used on a computer screen. Reload the page after changing it.'),
    num('Wall Test Detail', 'occludeScale', 0.05, 1, 'Size of the hidden-button test picture as a fraction of the screen. Lower is faster, higher is more exact.'),
    field('Devices Shown', choice([[true, 'Only This Room'], [false, 'Everywhere']], cfg().onlyRoom === true, v => set('onlyRoom', v)), 'Everywhere shows every button that can be seen. Only This Room limits a room view to that room\'s buttons.'),
    field('Snap to Surfaces', choice([[false, 'Off'], [true, 'On']], cfg().snap !== false, v => set('snap', v)), 'While you drag a button in Edit, it sticks to the wall, floor, ceiling or fixture under your finger and remembers that height.'),
    num('Distance From Surface', 'snapOffsetFt', 0, 3, 'Feet a snapped button floats in front of the surface so it can be tapped.'),
    field('Show Hidden Fixtures When Editing', choice([[false, 'Off'], [true, 'On']], cfg().showHiddenOnEdit !== false, v => set('showHiddenOnEdit', v)), 'On: opening Edit shows every hidden light fixture in 3D right away. Off: use the Show Hidden Fixtures button.'),
    num('Nudge Step', 'nudgeFt', 0.05, 10, 'Feet each arrow in the position panel moves a button.'),
    field('Views Also Set the Roof', choice([[false, 'No'], [true, 'Yes']], cfg().viewsSetRoof !== false, v => set('viewsSetRoof', v)), 'Yes: a room view turns the roof off so you can see in, and the whole house view turns it on. No: a view button only moves the camera.'),
    field('Primary View', choice(v3Spots(), cfg().primaryView || '', v => set('primaryView', v)), 'The view the page backs out to when the map has been moved by hand. The whole house by default.'),
    field('Back Out to the Primary View', choice([[false, 'Off'], [true, 'On']], cfg().returnToPrimary !== false, v => set('returnToPrimary', v)), 'When you pan, zoom or turn the map, it returns to the primary view after the delay below.'),
    num('Back Out After', 'returnDelaySec', 1, 600, 'Seconds the map stays put after the last touch before it returns to the primary view.'),
    num('Camera Glide Time', 'glideMs', 0, 5000, 'Milliseconds the camera takes to move to a room.'),
    num('Wide Screen Shape for Views', 'designAspect', 1, 3, 'Width divided by height of the screen the views were set up on (the default 1.2 backs the camera away about 2.4 times on an upright phone; a higher number backs it away more). On a narrower screen, such as a phone held upright, the camera backs away so the sides are not cut off. Views saved from now on remember their own screen shape.'),
    num('Plan Units to Feet', 'feetPerPlanUnit', 0.001, 1, 'Feet per pixel of the plan picture (1 divided by pixels per foot; 20.7 pixels per foot is 0.0483).'),
    el('h4', {textContent: 'Saved Room Views'}),
    ...(views.length ? views.map(id => el('div', {className: 'sitem'}, el('span', {className: 'grow', textContent: id ? (CONFIG.rooms.find(r => r.id === id)?.name || id) : cfg().words.wholeHouse}),
      button('Forget', () => { const v = {...cfg().views}; delete v[id]; set('views', v); redraw(); }))) : [el('small', {textContent: 'None yet. Open the 3D House page, move the camera and tap Save This View.'})]),
    el('h4', {textContent: 'Words'}),
    ...WORDS.map(([k, l]) => field(l, textBox(cfg().words?.[k] ?? '', v => set('words', {...cfg().words, [k]: v.trim() || undefined})))),
  ];
}

// Is this screen fast enough? Draw continuously for a moment and count frames. Too slow: first lower the quality (sharpness, real lights), then, if it is still slow, say so and offer the simple picture.
function v3Bench(st, wrap, simple) {
  st.benched = true;
  const measure = ms => new Promise(done => {
    let frames = 0; const t0 = performance.now(); st.bench = true;
    const count = () => { frames++; if (performance.now() - t0 < ms) requestAnimationFrame(count); else { st.bench = false; done(frames * 1000 / (performance.now() - t0)); } };
    requestAnimationFrame(count);
  });
  (async () => {
    await new Promise(r => setTimeout(r, 1500));                    // let the model settle first
    if (document.visibilityState !== 'visible' || !st.canvas?.isConnected) return void (st.benched = false);
    let fps = await measure(2500);
    if (fps >= CONFIG.view3d.minFps) return;
    localStorage.setItem('house3d.low', '1'); st.renderer.setPixelRatio(1); st.refresh?.(); st.want = true;
    st.renderer.setSize(st.canvas.parentElement.clientWidth, st.canvas.parentElement.clientHeight);
    fps = await measure(2500);
    if (fps >= CONFIG.view3d.minFps) return;
    localStorage.setItem('house3d.slow', '1');
    if (!st.canvas?.isConnected) return;
    const banner = el('div', {className: 'v3banner'}, el('span', {textContent: v3Words('slowNotice')}), button(v3Words('simpleView'), simple, true),
      button(v3Words('keep3d'), () => { localStorage.removeItem('house3d.slow'); banner.remove(); }));
    wrap.append(banner);
  })();
}

// is this device doing something right now: running, open, detecting, playing, heating or cooling
function v3Active(m) {
  const own = m.kind === 'fan' ? [m.fanId].filter(Boolean) : m.entities;     // a fan turns only when the fan runs, not when its light is on
  return own.some(id => {
    const s = snap.states[id]; if (!s) return false;
    if (s.hvac_action) return ['heating', 'cooling', 'fan'].includes(s.hvac_action);
    if (m.kind === 'cover') return s.state === 'open' || (s.current_position ?? 0) > 0;
    return ['on', 'open', 'playing', 'detected', 'home', 'running', 'heat', 'cool'].includes(s.state);
  });
}

// the button of the view you are in is lit, so you can see where you are
const v3Mark = st => st.chips?.forEach(c => c.classList.toggle('on', st.view != null && c.dataset.view === st.view));


// which room a spot on the plan belongs to (the nearest room rectangle), for tap areas kept on the whole-house plan
function roomAtPlan(key, p) {
  if (key !== 'house') return key;
  let best = 'outside', far = 40;
  for (const [id, rects] of [...CONFIG.rooms.filter(r => r.rects).map(r => [r.id, r.rects]), ['common', CONFIG.commonRects]])
    for (const [a, b, c, d] of rects) { const dist = Math.hypot(Math.max(a - p[0], 0, p[0] - c), Math.max(b - p[1], 0, p[1] - d)); if (dist < far) { far = dist; best = id; } }
  return best;
}

cardAvoid = () => {
  const st = V3.state, it = editing && st?.selId && st.items.find(i => i.drag?.id === st.selId);
  if (!it || it.node.style.display === 'none') return null;
  const r = it.node.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2];
};
popKeep = e => !!V3.state?.gizmoHit?.(e);
popClosed = () => { const st = V3.state; if (!st) return; st.selId = null; st.gizmoOff?.(); st.gizmoOff = null; st.aimOff?.(); st.aimOff = null; st.drawPanel?.(null); st.want = true; };

// Tap areas drawn on a 3D surface (a garage door, a window shade, the printer): each is a flat patch made of the corners that were clicked.
// While editing it shows as an orange patch; otherwise it is invisible and a click (or a long press) on it runs the same tap and hold as any tap area.
function v3PolyZones(st, THREE, {devices, k}) {
  st.polyOff?.(); const patches = [], cvs = st.canvas;
  const group = new THREE.Group(); st.group.add(group);
  for (const [key, zones] of Object.entries(layout.zones || {})) for (const z of zones) {
    if (z.shape !== 'poly3d' || !z.pts3?.length || z.pts3.length < 3) continue;
    const v = z.pts3.map(p => new THREE.Vector3(...p)), pos = [];
    for (let i = 1; i < v.length - 1; i++) pos.push(...v[0].toArray(), ...v[i].toArray(), ...v[i + 1].toArray());
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const mat = new THREE.MeshBasicMaterial({color: 0xff922b, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthTest: false, visible: !!editing}), mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 500; group.add(mesh);
    const node = el('button'); zonePress(node, z, devices);
    patches.push({z, mesh, node});
  }
  const hit = e => {
    if (editing || !patches.length) return null;
    const r = cvs.getBoundingClientRect(), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), st.camera);
    const hits = ray.intersectObjects(patches.map(p => p.mesh), false); if (!hits.length) return null;
    const walls = []; (st.model.getObjectByName('HOUSE') || st.model).traverse(m => { if (m.isMesh && ![].concat(m.material).some(x => x.transparent || x.opacity < 0.95)) walls.push(m); });
    const wall = ray.intersectObjects(walls, false)[0];
    if (wall && wall.distance < hits[0].distance - 0.15) return null;                      // something solid is in front of it
    return patches.find(p => p.mesh === hits[0].object);
  };
  let down = null;
  const onDown = e => { if (e.button) return; const p = hit(e); down = p ? {p, x: e.clientX, y: e.clientY} : null; if (p) p.node.dispatchEvent(new PointerEvent('pointerdown', {clientX: e.clientX, clientY: e.clientY})); };
  const onUp = e => { if (!down) return; const d = down; down = null; d.p.node.dispatchEvent(new PointerEvent('pointerup', {})); if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) d.p.node.dispatchEvent(new MouseEvent('click', {clientX: e.clientX, clientY: e.clientY})); };
  cvs.addEventListener('pointerdown', onDown); cvs.addEventListener('pointerup', onUp);
  st.polyOff = () => { cvs.removeEventListener('pointerdown', onDown); cvs.removeEventListener('pointerup', onUp); group.removeFromParent(); };
  st.polyPatches = patches;
}
