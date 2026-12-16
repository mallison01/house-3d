// Extra objects in the 3D house: UniFi camera models in place of the camera buttons, vehicles (a truck in the driveway) and a lit Christmas tree.
// The models are in dashboard/models (credits in the About page and models/CREDITS.md); the cameras are built here from Ubiquiti's published sizes.
// Everything is set in Setup > 3D Objects. A camera keeps its button (invisible but tappable, same tap and hold as on the plan); a vehicle or tree is just placed.
const V3P = {
  models: {
    tree: {label: 'Christmas Tree', file: 'tree.glb', kind: 'tree'},
  },
  cams: [['bullet', 'Bullet'], ['dome', 'Dome'], ['instant', 'Instant'], ['doorbell', 'Doorbell']],
  cache: {},
};
const FT_PER_M = 3.28084, MM = 0.00328084;
const v3CamTilt = d => CONFIG.view3d.cameras?.[d.id]?.tilt ?? (v3CamType(d) === 'doorbell' ? 0 : 15);       // a doorbell hangs straight, the rest look down a little
const v3CamType = d => d.kind === 'camera' && CONFIG.view3d.cameraModels !== false ? (CONFIG.view3d.cameras?.[d.id]?.model || CONFIG.view3d.cameraModel || 'bullet') : null;

// one camera, facing +X, sized in feet at real size (the page scales it up so it can be seen from across the house)
function v3CamMesh(THREE, type) {
  const white = new THREE.MeshStandardMaterial({color: 0xf1f2f4, roughness: 0.45}), black = new THREE.MeshStandardMaterial({color: 0x14161a, roughness: 0.25, metalness: 0.3});
  const g = new THREE.Group(), cyl = (r, len, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 24), mat); m.rotation.z = Math.PI / 2; return m; };
  const lensMat = new THREE.MeshStandardMaterial({color: 0x1d2b40, roughness: 0.05, metalness: 0.7});
  if (type === 'dome') {                                  // G5 Dome: a smooth white half-ball 105 mm across, the lens in a dark ring low on the front of it; origin is the ceiling (or wall), it hangs down, lens toward +X
    const R = 52.5 * MM, shell = new THREE.Mesh(new THREE.SphereGeometry(R, 56, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), white); shell.scale.y = 0.8;
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 3 * MM, 56), white); lip.position.y = -1.5 * MM;
    const phi = 52 * Math.PI / 180, py = -R * 0.8 * Math.sin(phi), px = R * Math.cos(phi), n = new THREE.Vector3(Math.cos(phi) / R, -Math.sin(phi) / (R * 0.8), 0).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(19 * MM, 19 * MM, 3 * MM, 40), black), glass = new THREE.Mesh(new THREE.CylinderGeometry(13 * MM, 13 * MM, 3.6 * MM, 40), new THREE.MeshStandardMaterial({color: 0x2d5a96, roughness: 0.05, metalness: 0.6, emissive: 0x0a1c36}));
    for (const m of [ring, glass]) { m.quaternion.copy(q); m.position.set(px, py, 0).addScaledVector(n, 0.5 * MM); }
    g.add(shell, lip, ring, glass); g.userData.facesDown = true; return g;
  }
  if (type === 'instant' || type === 'doorbell') {                               // G4/G5 Instant: a tall white egg-shaped body with a black glass front and a big round lens; no mount of its own, the back sits on the wall. Origin is the back, it points along +X
    const round = (w, h, r, depth, bevel) => { const sh = new THREE.Shape(), x = -w / 2, y = -h / 2;
      sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r); sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h); sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r); sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y);
      const geo = new THREE.ExtrudeGeometry(sh, {depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 6, curveSegments: 16}); geo.translate(0, 0, -depth / 2); geo.rotateY(Math.PI / 2); return geo; };
    if (type === 'doorbell') {                          // G4 Doorbell: a slim white body about 46 x 130 mm, black glass with the lens on top, a round lit button below. Origin is the back, it points along +X
      const shell = new THREE.Mesh(round(40 * MM, 124 * MM, 17 * MM, 18 * MM, 3 * MM), white); shell.position.x = 10 * MM;
      const front = new THREE.Mesh(round(34 * MM, 78 * MM, 13 * MM, 1 * MM, 0.8 * MM), black); front.position.set(23.2 * MM, 20 * MM, 0);
      const bezel = cyl(9.5 * MM, 1.6 * MM, new THREE.MeshStandardMaterial({color: 0x2b2f37, roughness: 0.3, metalness: 0.4})); bezel.position.set(24.3 * MM, 40 * MM, 0);
      const lens = cyl(6.5 * MM, 2 * MM, new THREE.MeshStandardMaterial({color: 0x2d5a96, roughness: 0.05, metalness: 0.6, emissive: 0x0a1c36})); lens.position.set(25 * MM, 40 * MM, 0);
      const pad = cyl(11 * MM, 1.4 * MM, new THREE.MeshStandardMaterial({color: 0x23262d, roughness: 0.4})); pad.position.set(23.2 * MM, -42 * MM, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(11 * MM, 1.1 * MM, 8, 40), new THREE.MeshStandardMaterial({color: 0x2f7bff, emissive: 0x1d56d8, emissiveIntensity: 1.2})); ring.rotation.y = Math.PI / 2; ring.position.set(24 * MM, -42 * MM, 0);
      g.add(shell, front, bezel, lens, pad, ring); return g;
    }
    const body = new THREE.Mesh(round(52 * MM, 78 * MM, 24 * MM, 32 * MM, 5 * MM), white); body.position.x = 21 * MM;       // 62 x 88 mm, 42 mm deep
    const panel = new THREE.Mesh(round(40 * MM, 50 * MM, 18 * MM, 1 * MM, 0.8 * MM), black); panel.position.set(42.2 * MM, 11 * MM, 0);
    const bezel = cyl(16.5 * MM, 1.6 * MM, new THREE.MeshStandardMaterial({color: 0x2b2f37, roughness: 0.3, metalness: 0.4})); bezel.position.set(43.4 * MM, 11 * MM, 0);
    const lens = cyl(11 * MM, 2 * MM, new THREE.MeshStandardMaterial({color: 0x2d5a96, roughness: 0.05, metalness: 0.6, emissive: 0x0a1c36})); lens.position.set(44.2 * MM, 11 * MM, 0);
    const led = new THREE.Mesh(new THREE.CapsuleGeometry(1.6 * MM, 12 * MM, 4, 8), black); led.position.set(42.5 * MM, -27 * MM, 0);
    const logo = cyl(3 * MM, 0.6 * MM, new THREE.MeshStandardMaterial({color: 0xc9ccd2, roughness: 0.5})); logo.position.set(42.2 * MM, -13 * MM, 0);
    g.add(body, panel, bezel, lens, led, logo); return g;
  }
  // G5 Bullet: 75.5 mm across. Origin is the back of the wall plate, the camera points along +X: plate, short neck and ball joint, rounded body, black bezel with glass, and a half-round sun hood on top
  const glass = lensMat, R = 37.75 * MM;
  const plate = cyl(36 * MM, 7 * MM, white); plate.position.x = 3.5 * MM;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(22 * MM, 33 * MM, 24 * MM, 32), white); collar.rotation.z = Math.PI / 2; collar.position.x = 19 * MM;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(21 * MM, 24, 16), white); ball.position.x = 42 * MM;
  const body = cyl(R, 118 * MM, white); body.position.x = 108 * MM;
  const tail = new THREE.Mesh(new THREE.SphereGeometry(R, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), white); tail.rotation.z = Math.PI / 2; tail.position.x = 49 * MM;
  const bezel = cyl(R - 1.5 * MM, 5 * MM, black); bezel.position.x = 169.5 * MM;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R - 7 * MM, 1.3 * MM, 8, 48), new THREE.MeshStandardMaterial({color: 0x2f7bff, emissive: 0x1d56d8, emissiveIntensity: 1.2})); ring.rotation.y = Math.PI / 2; ring.position.x = 172.2 * MM;
  const lens = new THREE.Mesh(new THREE.SphereGeometry(21 * MM, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass); lens.rotation.z = -Math.PI / 2; lens.position.x = 171 * MM; lens.scale.set(0.35, 1, 1);
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(R + 4 * MM, R + 4 * MM, 100 * MM, 32, 1, true, 0, Math.PI), new THREE.MeshStandardMaterial({color: 0xf1f2f4, roughness: 0.45, side: THREE.DoubleSide}));
  hood.rotation.z = Math.PI / 2; hood.position.x = 125 * MM;
  g.add(plate, collar, ball, tail, body, bezel, ring, lens, hood); return g;
}

function v3PropFile(lib, file) {
  return V3P.cache[file] ||= (async () => { const loader = new lib.GLTFLoader(); loader.setDRACOLoader(new lib.DRACOLoader().setDecoderPath(lib.base + 'jsm/libs/draco/gltf/'));
    return (await loader.loadAsync(new URL('models/' + file, document.baseURI).href)).scene; })();
}
// facing when none is set: a camera indoors looks into its room, one outdoors looks away from the house (degrees, 0 = East, 90 = South)
function v3CamYaw(d, p) {
  const set = CONFIG.view3d.cameras?.[d.id]; if (set?.yaw != null) return set.yaw;
  const mid = rects => { const a = rects.map(r => r[0]), b = rects.map(r => r[1]), c = rects.map(r => r[2]), e = rects.map(r => r[3]); return [(Math.min(...a) + Math.max(...c)) / 2, (Math.min(...b) + Math.max(...e)) / 2]; };
  const all = [...CONFIG.rooms.filter(r => r.rects).flatMap(r => r.rects), ...(CONFIG.commonRects || [])], inside = r => (r.rects || []).some(([a, b, c, e]) => p[0] >= a && p[0] <= c && p[1] >= b && p[1] <= e), room = [...CONFIG.rooms.filter(r => r.rects), {id: 'common', rects: CONFIG.commonRects || []}].find(inside)?.id || 'outside';
  if (!all.length) return 0;
  const rects = room === 'outside' ? null : room === 'common' ? CONFIG.commonRects : CONFIG.rooms.find(r => r.id === room)?.rects;
  const c = mid(rects?.length ? rects : all), sign = rects?.length ? 1 : -1;
  return (Math.round(Math.atan2(sign * (c[1] - p[1]), sign * (c[0] - p[0])) * 36 / Math.PI) * 5 + 360) % 360;
}
// Edit mode: the camera being edited gets a round handle out in front of it. Drag it onto whatever the camera should look at; it points the camera there (facing and tilt)
function v3AimHandle(st) {
  st.aimOff?.(); st.aimOff = null;
  const {THREE, add, devices, k, group, meshes, occ, raycaster} = st.aimCtx || {}; if (!THREE) return;
  const m = editing && /^D:(.+):(\d+)$/.exec(st.selId || ''), d = m && devices.find(x => x.id === m[1]), index = m ? +m[2] : 0, pt = d?.points?.[index];
  if (!d || !pt || !v3CamType(d) || !meshes[`${d.id}:${index}`]) return;
  const cfg = CONFIG.view3d, set = cfg.cameras?.[d.id] || {}, base = new THREE.Vector3(pt[0] * k, (d.z || 0) > 0 ? d.z : 3, pt[1] * k), mesh = meshes[`${d.id}:${index}`];
  const down = !!mesh.children.length && mesh.userData.facesDown, LEN = 3;
  const tip = (yaw, tilt) => { const a = yaw * Math.PI / 180, t = (down ? 0 : tilt) * Math.PI / 180; return base.clone().add(new THREE.Vector3(Math.cos(a) * Math.cos(t), -Math.sin(t), Math.sin(a) * Math.cos(t)).multiplyScalar(LEN)); };
  let yaw = v3CamYaw(d, pt), tilt = v3CamTilt(d);
  const at = tip(yaw, tilt), line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([base, at]), new THREE.LineBasicMaterial({color: 0x3ddc84}));
  group.add(line);
  st.aimOff = () => { line.removeFromParent(); for (const n of [node, grip]) { n.remove(); const i = st.items.findIndex(x => x.node === n); if (i >= 0) st.items.splice(i, 1); } };
  const node = el('button', {className: 'spot keep zonespot aimspot', title: 'Drag to Aim the Camera', textContent: '◎'});
  node.style.setProperty('--dot', '1.3');
  add(node, roomAtPlan('house', pt), at, null);
  node.addEventListener('pointerdown', e => {
    if (e.button) return; e.preventDefault(); e.stopPropagation(); let moved = false;
    const move = ev => {
      const r = st.canvas.getBoundingClientRect(), nx = (ev.clientX - r.left) / r.width * 2 - 1, ny = -((ev.clientY - r.top) / r.height) * 2 + 1;
      let target = null, surface = occ.pointAt(nx, ny, 0);
      if (surface) target = new THREE.Vector3(surface.x, surface.y, surface.z);
      else { raycaster.setFromCamera(new THREE.Vector2(nx, ny), st.camera); const hit = new THREE.Vector3(); if (raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -base.y), hit)) target = hit; }
      if (!target) return;
      const dx = target.x - base.x, dz = target.z - base.z, run = Math.hypot(dx, dz); if (run < 0.2) return;
      moved = true; yaw = (Math.round(Math.atan2(dz, dx) * 180 / Math.PI) + 360) % 360;
      if (surface) tilt = Math.max(-90, Math.min(90, Math.round(Math.atan2(base.y - target.y, run) * 180 / Math.PI)));
      mesh.rotation.y = -yaw * Math.PI / 180; if (!down) mesh.rotation.z = -tilt * Math.PI / 180;
      at.copy(tip(yaw, tilt)); line.geometry.setFromPoints([base, at]); st.place(); st.want = true;
    };
    const up = () => { removeEventListener('pointermove', move); if (moved) { setConfigIn('view3d', 'cameras', {...(cfg.cameras || {}), [d.id]: {...set, yaw, tilt}}); st.rebuild(); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up, {once: true});
  });
  // a second handle off to the side sets the size: drag it away from the camera to make it bigger, toward it to make it smaller
  const unit = 1.2 * (cfg.cameraScale ?? 1.5), side = new THREE.Vector3(-Math.sin(yaw * Math.PI / 180), 0, Math.cos(yaw * Math.PI / 180));
  let size = set.size || 1;
  const grip = el('button', {className: 'spot keep zonespot sizespot', title: 'Drag to Resize the Camera', textContent: '⤢'}), gat = base.clone().addScaledVector(side, unit * size);
  grip.style.setProperty('--dot', '1.3');
  add(grip, roomAtPlan('house', pt), gat, null);
  grip.addEventListener('pointerdown', e => {
    if (e.button) return; e.preventDefault(); e.stopPropagation(); let moved = false;
    const move = ev => {
      const r = st.canvas.getBoundingClientRect(), hit = new THREE.Vector3();
      raycaster.setFromCamera(new THREE.Vector2((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), st.camera);
      if (!raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -base.y), hit)) return;
      moved = true; size = Math.min(8, Math.max(0.2, Math.round(Math.hypot(hit.x - base.x, hit.z - base.z) / unit * 100) / 100));
      mesh.scale.setScalar((cfg.cameraScale ?? 1.5) * size); gat.copy(base).addScaledVector(side, unit * size); st.place(); st.want = true;
    };
    const up = () => { removeEventListener('pointermove', move); if (moved) { setConfigIn('view3d', 'cameras', {...(cfg.cameras || {}), [d.id]: {...set, size}}); st.rebuild(); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up, {once: true});
  });
}
// Edit mode: the selected button gets three arrows like a CAD move tool (red East-West, green Up-Down, blue North-South). Drag an arrow to slide it along just that line
function v3Gizmo(st, item) {
  st.gizmoOff?.(); st.gizmoOff = null; st.preRender = null; st.gizmoHit = st.gizmoDown = null;
  const lib = V3.lib; if (!editing || !item?.drag || !lib || !st.scene) return;
  const T = lib.THREE, k = CONFIG.view3d.feetPerPlanUnit, root = new T.Group(), picks = [], ray = new T.Raycaster(), cvs = st.canvas;
  root.renderOrder = 1000; st.scene.add(root);
  for (const [axis, color, dir] of [['x', 0xff5a5a, [1, 0, 0]], ['y', 0x55e07f, [0, 1, 0]], ['z', 0x5aa8ff, [0, 0, 1]]]) {
    const a = new T.Vector3(...dir), mat = new T.MeshBasicMaterial({color, depthTest: false, transparent: true, opacity: 0.95}), g = new T.Group();
    const shaft = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 0.8, 8), mat), tip = new T.Mesh(new T.ConeGeometry(0.1, 0.25, 12), mat);
    shaft.position.y = 0.4; tip.position.y = 0.925;
    const fat = new T.Mesh(new T.CylinderGeometry(0.16, 0.16, 1.1, 6), new T.MeshBasicMaterial({visible: false})); fat.position.y = 0.55; fat.userData.axis = a;
    g.add(shaft, tip, fat); g.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), a);
    for (const m of [shaft, tip]) m.renderOrder = 1000;
    root.add(g); picks.push(fat);
  }
  st.preRender = () => { root.position.copy(item.at); root.scale.setScalar(Math.max(0.2, st.camera.position.distanceTo(item.at) * (CONFIG.view3d.gizmoSize ?? 0.09))); root.updateMatrixWorld(true); };
  st.preRender();
  const aim = e => { const r = cvs.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), st.camera); return ray.ray; };
  const along = (r, p0, a) => { const b = a.dot(r.direction), w = p0.clone().sub(r.origin), den = 1 - b * b; return den < 1e-4 ? null : (b * r.direction.dot(w) - a.dot(w)) / den; };
  const hover = e => { if (!e.buttons) cvs.style.cursor = ray.intersectObjects(picks, false).length || (aim(e), ray.intersectObjects(picks, false).length) ? 'grab' : ''; };
  const down = e => {
    if (e.button) return;
    aim(e); const hit = ray.intersectObjects(picks, false)[0]; if (!hit) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const a = hit.object.userData.axis.clone(), p0 = item.at.clone(), t0 = along(aim(e), p0, a); if (t0 == null) return;
    const meshes = st.aimCtx?.meshes, key = (/^D:(.+:\d+)$/.exec(item.drag.id) || [])[1], mesh = meshes && key && meshes[key], mesh0 = mesh?.position.clone(); let moved = false;
    const move = ev => {
      const t = along(aim(ev), p0, a); if (t == null) return; moved = true;
      item.at.copy(p0).addScaledVector(a, t - t0); if (a.y) item.at.y = Math.max(0, item.at.y);
      if (mesh) mesh.position.copy(mesh0).add(item.at.clone().sub(p0));
      st.place(); st.want = true;
    };
    const up = () => {
      removeEventListener('pointermove', move); cvs.style.cursor = '';
      if (!moved) return;
      item.drag.save([Math.round(item.at.x / k), Math.round(item.at.z / k)], a.y ? Math.round(item.at.y * 10) / 10 : null);
      st.selId = item.drag.id; st.rebuild();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up, {once: true});
  };
  // a press on empty picture (not a drag of the camera) puts the arrows away, like clicking off a selection anywhere else
  let from = null;
  const press = e => { from = e.button ? null : [e.clientX, e.clientY]; };
  const release = e => { const f = from; from = null; if (f && Math.hypot(e.clientX - f[0], e.clientY - f[1]) < 6) { st.selId = ''; closePop(); st.drawPanel?.(null); v3AimHandle(st); } };
  st.gizmoHit = e => { aim(e); return ray.intersectObjects(picks, false).length > 0; }; st.gizmoDown = down;
  cvs.addEventListener('pointerdown', down, true); cvs.addEventListener('pointerdown', press); cvs.addEventListener('pointerup', release); cvs.addEventListener('pointermove', hover);
  st.gizmoOff = () => { root.removeFromParent(); cvs.removeEventListener('pointerdown', down, true); cvs.removeEventListener('pointerdown', press); cvs.removeEventListener('pointerup', release); cvs.removeEventListener('pointermove', hover); cvs.style.cursor = ''; st.preRender = null; st.gizmoHit = st.gizmoDown = null; st.want = true; };
}
// the nearest wall (or, for a ceiling dome, the ceiling) to a camera: where its back plate should sit and which way it then faces
function v3MountSpot(st, d, index) {
  const THREE = V3.lib?.THREE, k = CONFIG.view3d.feetPerPlanUnit, pt = d.points[index]; if (!THREE) return null;
  const base = new THREE.Vector3(pt[0] * k, (d.z || 0) > 0 ? d.z : 3, pt[1] * k), reach = CONFIG.view3d.cameraMountReachFt ?? 6;
  const targets = []; (st.model.getObjectByName('HOUSE') || st.model).traverse(m => { if (m.isMesh && ![].concat(m.material).some(x => x.transparent || x.opacity < 0.95)) targets.push(m); });
  const ray = new THREE.Raycaster(), cast = (from, dir) => { ray.set(from, dir.clone().normalize()); ray.far = reach; const h = ray.intersectObjects(targets, false)[0]; if (!h) return null; const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (n.dot(ray.ray.direction) > 0) n.negate(); return {p: h.point, n, dist: h.distance}; };
  if (v3CamType(d) === 'dome') {                                  // the ceiling is the underside of the roof model (or a ceiling in the house): the nearest surface above that faces down
    const up = new THREE.Vector3(0, 1, 0), all = [];
    st.model.traverse(m => { if (m.isMesh && ![].concat(m.material).some(x => x.transparent || x.opacity < 0.95)) all.push(m); });
    ray.set(base.clone().setY(base.y - 0.5), up); ray.far = reach + 0.5;
    const hit = ray.intersectObjects(all, false).find(h => h.face.normal.clone().transformDirection(h.object.matrixWorld).y < -0.7);
    return hit && {plan: pt, z: +hit.point.y.toFixed(2), dist: hit.distance - 0.5};
  }
  let best = null;
  for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, h = cast(base, new THREE.Vector3(Math.cos(a), 0, Math.sin(a))); if (h && Math.abs(h.n.y) < 0.5 && (!best || h.dist < best.dist)) best = h; }
  if (!best) return null;
  const n = new THREE.Vector3(best.n.x, 0, best.n.z).normalize(), h2 = cast(base, n.clone().negate()) || best;       // a straight ray into the wall finds the true face
  // a corner: a second wall at an angle close by. The camera goes into the corner and looks out along the diagonal
  let corner = null; const near = CONFIG.view3d.cameraCornerFt ?? 2.5;
  for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, h = cast(base, new THREE.Vector3(Math.cos(a), 0, Math.sin(a))); if (!h || Math.abs(h.n.y) >= 0.5 || h.dist > near + 1) continue;
    const m = new THREE.Vector3(h.n.x, 0, h.n.z).normalize(); if (m.dot(n) > 0.3) continue;
    const h3 = cast(base, m.clone().negate()); if (h3 && h3.dist <= near && (!corner || h3.dist < corner.d)) corner = {m, d: h3.dist}; }
  if (corner) {
    const spot = base.clone().addScaledVector(n, -h2.dist).addScaledVector(corner.m, -corner.d), diag = n.clone().add(corner.m).normalize();
    return {plan: [Math.round(spot.x / k), Math.round(spot.z / k)], z: base.y, yaw: (Math.round(Math.atan2(diag.z, diag.x) * 36 / Math.PI) * 5 + 360) % 360, dist: best.dist};
  }
  // a wall made of layers (framing, sheathing, siding) has an outer face further out than the first surface met: walk outward through layers closer than the reach
  let face = h2.p.clone(), layers = 0; const gap = CONFIG.view3d.cameraLayerFt ?? 0.6;
  while (layers++ < 6) { const next = cast(face.clone().addScaledVector(n, 0.03), n); if (!next || next.dist > gap || Math.abs(next.n.y) >= 0.5) break; face = next.p.clone(); }
  return {plan: [Math.round(face.x / k), Math.round(face.z / k)], z: pt && base.y, yaw: (Math.round(Math.atan2(n.z, n.x) * 36 / Math.PI) * 5 + 360) % 360, dist: best.dist};
}
// aim buttons for the camera being edited in 3D (shown in the edit panel); null for anything that is not a camera model
function v3CamControls(drag, refresh) {
  const id = drag?.id, m = /^D:(.+):(\d+)$/.exec(id || ''), d = m && (allDevices || []).find(x => x.id === m[1]);
  if (!d || !v3CamType(d)) return null;
  const set = CONFIG.view3d.cameras?.[d.id] || {}, plan = d.points[+m[2]];
  const upd = patch => { setConfigIn('view3d', 'cameras', {...(CONFIG.view3d.cameras || {}), [d.id]: {...set, yaw: v3CamYaw(d, plan), ...patch}}); V3.state?.rebuild(); refresh(); };
  const yaw = v3CamYaw(d, plan), tilt = v3CamTilt(d), turn = n => () => upd({yaw: ((Math.round(yaw) + n) % 360 + 360) % 360});
  const grow = (key, f) => () => { const cur = set[key] || 1; upd({[key]: Math.min(8, Math.max(0.2, +(cur * f).toFixed(2)))}); };
  const sizeRow = (key, label) => [el('h5', {textContent: `${label}: ${set[key] || 1}x`}), el('div', {className: 'nudge'}, button('Smaller', grow(key, 1 / 1.25)), button('Bigger', grow(key, 1.25)), button('Reset', () => upd({[key]: undefined})))];
  const note = el('small'), dome = v3CamType(d) === 'dome';
  const mount = () => {
    if (!V3.state) { note.textContent = 'Open the 3D House page once, then come back to mount this camera.'; return; }
    const spot = v3MountSpot(V3.state, d, +m[2]);
    if (!spot) { note.textContent = `Nothing within ${CONFIG.view3d.cameraMountReachFt ?? 6} feet to mount on.`; return; }
    drag.save(spot.plan, spot.z);
    if (spot.yaw != null) setConfigIn('view3d', 'cameras', {...(CONFIG.view3d.cameras || {}), [d.id]: {...set, yaw: spot.yaw}});
    V3.state.rebuild(); refresh();
  };
  return el('div', {className: 'v3aim'},
    el('h5', {textContent: 'Mounting'}), button(dome ? 'Mount on Ceiling' : 'Mount on Nearest Wall', mount), note,
    el('h5', {textContent: 'Camera Type'}), el('div', {className: 'schoice'}, ...[['', 'Default'], ...V3P.cams].map(([v, n]) => button(n, () => upd({model: v || undefined}), (set.model || '') === v))),
    el('h5', {textContent: `Aim: facing ${Math.round(yaw)}°, tilted down ${tilt}°`}),
    el('div', {className: 'nudge'}, button('Turn Left', turn(-15)), button('Turn Right', turn(15)), button('Tilt Up', () => upd({tilt: Math.max(-90, tilt - 5)})), button('Tilt Down', () => upd({tilt: Math.min(90, tilt + 5)}))),
    ...sizeRow('size', 'Size in 3D'), ...sizeRow('planSize', 'Size on Simple Plan'), ...sizeRow('outsideSize', 'Size on Outside Picture'));
}
// a small picture of the camera for the simple plan: the same model as the 3D view, turned the way it is aimed, drawn once and kept (in 15 degree steps)
V3P.sprites = {}; V3P.waiting = new Set();
function v3CamSprite(d, p, redraw) {
  const type = v3CamType(d); if (!type || CONFIG.view3d.simpleCameraModels === false) return null;
  const yaw = (Math.round(v3CamYaw(d, p) / 15) * 15) % 360, tilt = type === 'dome' ? 0 : Math.round(v3CamTilt(d) / 5) * 5, key = `${type}:${yaw}:${tilt}`, hit = V3P.sprites[key];
  if (typeof hit === 'string') return hit;
  if (redraw) V3P.waiting.add(redraw);
  if (hit !== undefined) return null;
  V3P.sprites[key] = null;
  v3Load().then(lib => {
    const T = lib.THREE, r = V3P.shot ||= new T.WebGLRenderer({alpha: true, antialias: true, preserveDrawingBuffer: true});
    r.setSize(128, 128); r.setClearColor(0x000000, 0);
    const scene = new T.Scene(), wrap = new T.Group(), mesh = v3CamMesh(T, type);
    mesh.rotation.order = 'YZX'; mesh.rotation.y = -yaw * Math.PI / 180; if (!mesh.userData.facesDown) mesh.rotation.z = -tilt * Math.PI / 180;
    wrap.add(mesh); scene.add(wrap); wrap.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(wrap), c = box.getCenter(new T.Vector3()); mesh.position.sub(c);
    scene.add(new T.AmbientLight(0xffffff, 1.7)); const sun = new T.DirectionalLight(0xffffff, 2.4); sun.position.set(-1, 2, 1.5); scene.add(sun);
    const h = 0.34, cam = new T.OrthographicCamera(-h, h, h, -h, 0.01, 50), el = (mesh.userData.facesDown ? -40 : 50) * Math.PI / 180;      // from the south and above (a ceiling dome from below, where its lens is)
    cam.position.set(0, Math.sin(el) * 5, Math.cos(el) * 5); cam.lookAt(0, 0, 0); cam.up.set(0, 1, 0);
    r.render(scene, cam); V3P.sprites[key] = r.domElement.toDataURL('image/png');
    clearTimeout(V3P.flush); V3P.flush = setTimeout(() => { const all = [...V3P.waiting]; V3P.waiting.clear(); all.forEach(f => f()); }, 60);
  }).catch(e => { console.error('camera picture', e); V3P.sprites[key] = ''; });
  return null;
}
const v3Present = (entity, when) => when !== 'entity' || !entity || ['on', 'home', 'open', 'detected', 'true'].includes(S(entity).state);

// called at the end of v3Items: draws the camera models and the placed objects, and gives the placed ones a handle while editing
function v3Props(st, THREE, {add, paints, devices, k, occ, raycaster}) {
  const cfg = CONFIG.view3d, group = new THREE.Group();
  st.group.add(group);                                    // inside the model group, so the hidden-button test never sees these
  const flat = new THREE.Vector3();
  // cameras
  const meshes = {};
  for (const d of devices) {
    const type = v3CamType(d);
    if (!type || !d.points?.length || !onMap(d)) continue;
    const set = cfg.cameras?.[d.id] || {};
    d.points.forEach(([x, y], index) => {
      const mesh = v3CamMesh(THREE, type), size = (cfg.cameraScale ?? 1.5) * (set.size || 1);
      mesh.scale.setScalar(size); mesh.position.set(x * k, (d.z || 0) > 0 ? d.z : 3, y * k);
      if (type !== 'dome') { const out = v3Unbury(st, THREE, mesh.position); if (out) mesh.position.copy(out); }      // a camera that was placed inside a wall is shown on the wall's outer face, where it can be seen
      mesh.rotation.order = 'YZX'; mesh.rotation.y = -v3CamYaw(d, [x, y]) * Math.PI / 180;
      if (!mesh.userData.facesDown) mesh.rotation.z = -v3CamTilt(d) * Math.PI / 180;
      group.add(mesh); meshes[`${d.id}:${index}`] = mesh;
    });
  }
  st.aimCtx = {THREE, add, devices, k, group, meshes, occ, raycaster}; v3AimHandle(st);
  // vehicles and the tree
  const props = cfg.props || [], lib = V3.lib;
  const save = next => setConfigIn('view3d', 'props', next);
  for (const p of props) {
    const def = V3P.models[p.model]; if (!def) continue;
    const glow = [];
    const holder = new THREE.Group(), at = new THREE.Vector3(p.x * k, p.z || 0, p.y * k);
    holder.userData.prop = true; holder.position.copy(at); holder.rotation.y = -(p.yaw || 0) * Math.PI / 180; group.add(holder);
    v3PropFile(lib, def.file).then(src => {
      const m = src.clone(true), s = FT_PER_M * (p.size || 1);
      m.traverse(o => { if (o.isMesh && ['lights', 'star'].includes(o.material?.name)) { o.material = o.material.clone(); if (def.kind === 'tree') glow.push(o.material); } });
      m.scale.setScalar(s); holder.add(m); st.want = true;
    }).catch(e => console.error('3D object', p.model, e));
    const light = def.kind === 'tree' ? new THREE.PointLight(0xffc27a, 0, 16, 2) : null;
    if (light) { light.position.set(0, 3.5, 0); holder.add(light); }
    paints.push(() => {
      holder.visible = v3Present(p.entity, p.when);
      if (def.kind !== 'tree') return;
      const on = !p.lights || S(p.lights).state === 'on', picked = p.lights && S(p.lights).picked;
      const color = new THREE.Color(picked || '#ffb860');
      for (const m of glow) { m.emissive?.copy(color); m.emissiveIntensity = on ? (cfg.propGlow ?? 3) : 0; }
      if (light) { light.color.copy(color); light.intensity = on ? (cfg.propLight ?? 6) * (0.4 + 0.6 * (1 - outsideNow().light)) : 0; }
      st.anim = cfg.twinkle && on ? () => { const t = performance.now() / 700; for (const m of glow) m.emissiveIntensity = (cfg.propGlow ?? 3) * (0.75 + 0.25 * Math.sin(t + (m.id % 7))); return true; } : null;
    });
    // a handle to drag while editing (snaps like every other button); a tree with a light switch also gets a tap
    const top = (p.model === 'tree' ? 3 : 2) + (p.z || 0);
    if (editing || (def.kind === 'tree' && p.lights)) {
      const node = el('button', {className: 'spot keep zonespot ghost', title: p.name || def.label});
      node.style.setProperty('--dot', '2.2');
      if (def.kind === 'tree' && p.lights) pressable(node, () => {}, () => put(p.lights, {state: S(p.lights).state === 'on' ? 'off' : 'on'}));
      add(node, roomAtPlan('house', [p.x, p.y]), new THREE.Vector3(p.x * k, top, p.y * k), {id: `P:${p.id}`, edit: () => {}, save: (plan, z) => {
        save(props.map(q => q.id === p.id ? {...q, x: plan[0], y: plan[1], z: z == null ? q.z : Math.max(0, +(z - (top - (p.z || 0))).toFixed(1))} : q));
      }});
    }
  }
  st.propsGroup = group;
}

// Setup > 3D Objects
function props3dEditor(redraw) {
  const cfg = () => CONFIG.view3d, set = (key, value) => setConfigIn('view3d', key, value);
  const num = (label, key, min, max, hint, dflt) => field(label, textBox(String(cfg()[key] ?? dflt), v => { const n = parseFloat(v); if (n >= min && n <= max) set(key, n); }, 'number'), hint);
  const props = () => cfg().props || [], savep = next => { set('props', next); };
  const edit = (id, patch, again) => { savep(props().map(p => p.id === id ? {...p, ...patch} : p)); if (again) redraw(); };
  const cams = (allDevices || []).filter(d => d.kind === 'camera' && d.points?.length);
  const camSet = (id, patch) => set('cameras', {...(cfg().cameras || {}), [id]: {...(cfg().cameras?.[id] || {}), ...patch}});
  const where = () => { const st = V3.state; if (!st) return null; const t = st.controls.target, k = cfg().feetPerPlanUnit; return [Math.round(t.x / k), Math.round(t.z / k)]; };
  return [
    el('small', {textContent: 'Camera models, vehicles and a Christmas tree for the 3D House page. They only show in 3D; the simple plan keeps its own icons.'}),
    el('h4', {textContent: 'Cameras'}),
    field('Show Camera Models', choice([[false, 'Off (Icons)'], [true, 'On']], cfg().cameraModels !== false, v => { set('cameraModels', v); redraw(); }), 'On draws a UniFi camera where each camera button is. Tap and hold still work on the camera.'),
    field('Default Camera Model', choice(V3P.cams.map(([v, n]) => [v, n]), cfg().cameraModel || 'bullet', v => { set('cameraModel', v); redraw(); }), 'Bullet is the G5 Bullet, Dome the G5 Dome, Instant the G5 Instant.'),
    num('Wall Mount Reach (feet)', 'cameraMountReachFt', 1, 30, 'How far Mount on Nearest Wall looks for a wall or ceiling.', 6),
    el('h4', {textContent: 'Walk Through (First Person)'}),
    num('Eye Height (feet)', 'walkEyeFt', 3, 8, 'How high the camera is when you walk through the house.', 5.5),
    num('Walking Speed (feet per second)', 'walkSpeedFt', 1, 20, 'Hold Shift to run at twice this.', 4),
    num('Body Width (feet)', 'walkRadiusFt', 0.3, 3, 'How close you can get to a wall or piece of furniture.', 1),
    num('Step Height (feet)', 'walkStepFt', 0.2, 3, 'The tallest step you can walk up (door thresholds, a stair).', 0.75),
    field('Ceiling Color', textBox(String(cfg().ceilingColor || '#ebeae5'), v => { if (/^#[0-9a-f]{6}$/i.test(v.trim())) set('ceilingColor', v.trim()); }), 'Hex color painted on the ceilings while you walk through the house.'),
    num('Walking View Angle (degrees)', 'walkFov', 40, 110, 'How wide the walking view is.', 70),
    num('Move Arrows Size', 'gizmoSize', 0.03, 0.3, 'How big the red, green and blue move arrows look in 3D Edit (fraction of the distance to the camera).', 0.09),
    num('Corner Mount Distance (feet)', 'cameraCornerFt', 0.5, 8, 'A camera this close to a second wall is mounted in the corner, looking out along the diagonal.', 2.5),
    field('Mount Every Camera on a Wall', button('Mount All Cameras', async () => {
      const st = V3.state; if (!st) { alert('Open the 3D House page first, then come back here.'); return; }
      const next = {...(cfg().cameras || {})}; let n = 0;
      for (const d of cams) for (let i = 0; i < d.points.length; i++) { const sp = v3MountSpot(st, d, i); if (!sp) continue; d.points[i] = sp.plan; await savePoint(d.id, i, sp.plan); if (sp.z != null && sp.z !== d.z && v3CamType(d) === 'dome') { d.z = sp.z; await savePatch([d.id], {z: sp.z}); } if (sp.yaw != null) next[d.id] = {...(next[d.id] || {}), yaw: sp.yaw}; n++; }
      set('cameras', next); st.rebuild(); alert(`${n} camera${n === 1 ? '' : 's'} mounted.`);
    }), 'Moves each camera onto the nearest wall (or ceiling for a dome) and turns it to face out from it. Every camera on both views moves with it. Fine-tune one camera afterward in 3D Edit.'),
    num('Camera Size', 'cameraScale', 0.5, 30, 'Times real size. Real cameras are only inches wide, so 1.5 shows them from across the house.', 1.5),
    field('Draw Cameras as Models on the Simple Plan', choice([[false, 'Off (Icons)'], [true, 'On']], cfg().simpleCameraModels !== false, v => set('simpleCameraModels', v)), 'On draws the same camera on the simple plan, turned the way you aimed it in 3D.'),
    num('Outside Camera Look-Out Distance (plan units)', 'exteriorCameraMargin', 5, 200, 'A camera also shows on the Outside picture when it is outside the rooms, or when this far in front of it (the way it faces) is outside the rooms.', 30),
    num('Outside Picture Camera Size', 'outsideCameraSize', 0.2, 10, 'How big the cameras are on the Outside picture of the simple plan, on its own. Each camera can also be sized in 3D Edit.', 2),
    num('Simple Plan Shift Step (plan units)', 'planShiftStep', 1, 100, 'How far each Left, Up, Right or Down tap in an icon\'s edit card moves it on the simple pictures (the real position and the 3D view do not change).', 10),
    num('Simple Plan Camera Boost', 'simpleCameraSize', 1, 12, 'Cameras on the Whole House and Outside pictures are drawn to the same scale as the house, times this so they are easy to see. A camera is never smaller than a button. Room pictures use button-sized cameras.', 4),
    ...cams.map(d => { const s = cfg().cameras?.[d.id] || {};
      return el('div', {className: 'sitem v3camrow'}, el('b', {textContent: nameOf(d)}),
        choice([['', 'Default'], ...V3P.cams], s.model || '', v => { camSet(d.id, {model: v || undefined}); redraw(); }),
        field('Facing (degrees, 0 = East, 90 = South)', textBox(String(s.yaw ?? v3CamYaw(d, d.points[0])), v => camSet(d.id, {yaw: parseFloat(v) || 0}), 'number')),
        field('Tilt Down (degrees)', textBox(String(s.tilt ?? (s.model === 'doorbell' ? 0 : 15)), v => camSet(d.id, {tilt: parseFloat(v) || 0}), 'number')),
        field('Size in 3D (times the default)', textBox(String(s.size ?? 1), v => { const n = parseFloat(v); if (n >= 0.2 && n <= 8) camSet(d.id, {size: n}); }, 'number')),
        field('Size on Outside Picture (times the default)', textBox(String(s.outsideSize ?? 1), v => { const n = parseFloat(v); if (n >= 0.2 && n <= 8) camSet(d.id, {outsideSize: n}); }, 'number')),
        field('Size on Simple Plan (times the default)', textBox(String(s.planSize ?? 1), v => { const n = parseFloat(v); if (n >= 0.2 && n <= 8) camSet(d.id, {planSize: n}); }, 'number'))); }),
    el('h4', {textContent: 'Vehicles and Tree'}),
    el('small', {textContent: 'Place a truck in the driveway or the tree in the living room. Drag the object\'s handle in Edit mode on the 3D page, or type its spot here. Facing: 0 = East, 90 = South, 180 = West, 270 = North.'}),
    ...props().map(p => {
      const def = V3P.models[p.model] || {label: p.model}, tree = def.kind === 'tree', n = (label, key, hint) => field(label, textBox(String(p[key] ?? (key === 'size' ? 1 : 0)), v => edit(p.id, {[key]: parseFloat(v) || 0}), 'number'), hint);
      return el('div', {className: 'sitem v3proprow'}, el('b', {textContent: p.name || def.label}),
        field('Name', textBox(p.name || '', v => edit(p.id, {name: v.trim()}))),
        field('Model', choice(Object.entries(V3P.models).map(([v, m]) => [v, m.label]), p.model, v => edit(p.id, {model: v}, true))),
        n('Across the House (plan units)', 'x', 'Left to right on the plan picture.'), n('Down the House (plan units)', 'y', 'Top to bottom on the plan picture.'),
        n('Height Off the Ground (feet)', 'z', 'Zero on the ground; use the floor height for an object indoors.'), n('Facing (degrees)', 'yaw'), n('Size (times real size)', 'size', 'One is real size.'),
        el('div', {className: 'v3tools'}, button('Turn Left 15°', () => edit(p.id, {yaw: ((p.yaw || 0) - 15 + 360) % 360}, true)), button('Turn Right 15°', () => edit(p.id, {yaw: ((p.yaw || 0) + 15) % 360}, true)),
          button('Place Where the 3D View Is Looking', () => { const w = where(); if (!w) return note('Open the 3D House page and point the view at the spot first.'); edit(p.id, {x: w[0], y: w[1], z: 0}, true); })),
        field('Show', choice([['always', 'Always'], ['entity', 'Only When This Is On or Home']], p.when || 'always', v => edit(p.id, {when: v}, true)), 'For a vehicle, pick its presence sensor or phone tracker so it leaves the driveway when it does.'),
        ...(p.when === 'entity' ? [field('Presence', entityField(['device_tracker', 'person', 'binary_sensor', 'switch', 'light', 'sensor'], p.entity || '', v => edit(p.id, {entity: v})))] : []),
        ...(tree ? [field('Lights Follow', entityField(['light', 'switch'], p.lights || '', v => edit(p.id, {lights: v})), 'The light or plug that powers the tree. Leave empty for lights that are always on. Tapping the tree switches it.')] : []),
        button('Remove ' + (p.name || def.label), () => { savep(props().filter(q => q.id !== p.id)); redraw(); }));
    }),
    el('div', {className: 'v3tools'}, ...Object.entries(V3P.models).map(([model, m]) => button('Add ' + m.label, () => {
      const w = where() || [800, 1150]; savep([...props(), {id: model + '-' + Date.now().toString(36), model, name: '', x: w[0], y: w[1], z: 0, yaw: 0, size: 1, when: 'always', entity: '', lights: ''}]); redraw(); }))),
    el('h4', {textContent: 'Tree Lighting'}),
    num('Light Glow', 'propGlow', 0, 20, 'How brightly the tree lights glow when on.', 3),
    num('Light Cast Into the Room', 'propLight', 0, 60, 'How much light the tree throws on its surroundings at night.', 6),
    field('Twinkle', choice([[false, 'Steady'], [true, 'Twinkle']], cfg().twinkle === true, v => set('twinkle', v)), 'Twinkle redraws the page continuously, which a slow tablet may not enjoy.'),
  ];
}

// a camera placed inside a wall: the point on the wall's outermost face, found by going out through every layer (framing, siding, trim) that sits within a few inches of the last; null when it is not inside anything
function v3Unbury(st, THREE, p) {
  const targets = []; (st.model.getObjectByName('HOUSE') || st.model).traverse(m => { if (m.isMesh && ![].concat(m.material).some(x => x.transparent || x.opacity < 0.95)) targets.push(m); });
  const ray = new THREE.Raycaster(), k = CONFIG.view3d.feetPerPlanUnit, gap = CONFIG.view3d.cameraLayerFt ?? 0.3; let best = null; ray.far = 3;
  for (let i = 0; i < 16; i++) {                       // every way out of the wall; the best is the nearest one that comes out where there is no room (outdoors)
    const dir = new THREE.Vector3(Math.cos(i * Math.PI / 8), 0, Math.sin(i * Math.PI / 8)); ray.set(p, dir);
    const hits = ray.intersectObjects(targets, false), first = hits[0]; if (!first || first.face.normal.clone().transformDirection(first.object.matrixWorld).dot(dir) <= 0.1) continue;
    let last = first; for (const h of hits.slice(1)) { if (h.distance - last.distance > gap) break; last = h; }
    const out = last.point.clone().addScaledVector(dir, 0.04);
    const px = out.x / k, py = out.z / k;
    if ([...CONFIG.rooms.filter(r => r.rects).flatMap(r => r.rects), ...(CONFIG.commonRects || [])].some(([a, b, c, d]) => px > a && px < c && py > b && py < d)) continue;      // that way out leads into a room
    if (!best || last.distance < best.d) best = {d: last.distance, out};
  }
  return best && best.out;
}
