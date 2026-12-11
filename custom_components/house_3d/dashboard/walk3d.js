// First-person walk through the 3D House: eye height, walls and furniture are solid, W A S D or the arrow keys (Shift to run) to move, drag to look around.
// On a touch screen the arrow pad at the bottom left moves. Walk Through toggles it; leaving puts the map camera back exactly where it was.
function v3Walk(st, THREE) {
  if (st.walk) { st.walk.stop(); return; }
  const cfg = CONFIG.view3d, cam = st.camera, ctl = st.controls, eye = cfg.walkEyeFt ?? 5.5, speed = cfg.walkSpeedFt ?? 4, radius = cfg.walkRadiusFt ?? 1, step = cfg.walkStepFt ?? 0.75;
  const solid = []; (st.model.getObjectByName('HOUSE') || st.model).traverse(m => { if (m.isMesh && ![].concat(m.material).some(x => x.transparent || x.opacity < 0.95)) solid.push(m); });
  const ray = new THREE.Raycaster(), saved = {pos: cam.position.clone(), target: ctl.target.clone(), fov: cam.fov, near: cam.near, controls: ctl.enabled};
  const floorAt = (x, z, from) => { ray.set(new THREE.Vector3(x, from, z), new THREE.Vector3(0, -1, 0)); ray.far = 40; return ray.intersectObjects(solid, false)[0]?.point.y ?? null; };
  const blocked = (x, z, dx, dz, floor) => {                                       // something solid between the knees and the head in the direction of travel
    const len = Math.hypot(dx, dz); if (!len) return false;
    for (const h of [0.8, 2, 3.5]) { ray.set(new THREE.Vector3(x, floor + h, z), new THREE.Vector3(dx / len, 0, dz / len)); ray.far = radius; if (ray.intersectObjects(solid, false).length) return true; }
    return false;
  };
  const base = st.box?.min.y ?? -0.46, clear = (px, pz) => { const f = floorAt(px, pz, base + step + 1); return f != null && ![[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]].some(([dx, dz]) => blocked(px, pz, dx, dz, f)); };
  let x = ctl.target.x, z = ctl.target.z;
  search: for (let r = 0; r <= 14; r += 1) for (let a = 0; a < (r ? 12 : 1); a++) { const px = x + r * Math.cos(a * Math.PI / 6), pz = z + r * Math.sin(a * Math.PI / 6); if (clear(px, pz)) { x = px; z = pz; break search; } }       // start on a clear bit of floor, never inside a piece of furniture
  let floor = floorAt(x, z, (st.box?.min.y ?? -0.5) + step + 1) ?? (st.box?.min.y ?? -0.46), heading = Math.atan2(-(ctl.target.x - cam.position.x), -(ctl.target.z - cam.position.z)), pitch = 0;
  const keys = new Set(), look = () => { cam.rotation.order = 'YXZ'; cam.rotation.set(pitch, heading, 0); }, put = () => { cam.position.set(x, floor + eye, z); look(); st.want = true; };
  ctl.enabled = false; cam.fov = cfg.walkFov ?? 70; cam.near = 0.2; cam.updateProjectionMatrix(); put();
  // the ceilings are white: the roof is shown while you walk and its underside is painted flat white (the roof itself is dark, so from inside it read as black)
  const roofWas = st.roof?.visible, shells = [];
  if (st.roof) {
    const white = new THREE.MeshBasicMaterial({color: cfg.ceilingColor || '#ebeae5'}), parts = []; st.roof.traverse(m => { if (m.isMesh && !m.userData.ceiling) parts.push(m); });
    for (const m of parts) { const w = new THREE.Mesh(m.geometry, white); w.userData.ceiling = true; m.add(w); shells.push(w); }
    st.roof.visible = true; st.onRoof?.();
  }
  let last = performance.now();
  const tick = () => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
    const f = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0), s = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0), t = (keys.has('arrowright') ? 1 : 0) - (keys.has('arrowleft') ? 1 : 0);
    if (t) heading -= t * 1.6 * dt;
    if (f || s) {
      const run = keys.has('shift') ? 2 : 1, d = speed * run * dt, fx = -Math.sin(heading), fz = -Math.cos(heading), dx = (fx * f + -fz * s) * d, dz = (fz * f + fx * s) * d;
      for (const [mx, mz] of [[dx, dz], [dx, 0], [0, dz]]) {
        if (!mx && !mz) continue;
        if (blocked(x, z, mx, mz, floor)) continue;
        const nf = floorAt(x + mx, z + mz, floor + step + 0.5); if (nf == null || nf - floor > step) continue;       // not a step up, or nothing under foot
        x += mx; z += mz; floor = nf; break;
      }
    }
    if (f || s || t) put(); else st.want = true;
  };
  st.walkTick = tick;
  const down = e => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; const k = e.key.toLowerCase(); if (k === 'escape') return st.walk.stop(); if (['w', 'a', 's', 'd', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); e.preventDefault(); } };
  const up = e => keys.delete(e.key.toLowerCase());
  const cvs = st.canvas, grab = e => {                                              // drag to look around
    if (e.target !== cvs) return; e.preventDefault(); e.stopImmediatePropagation(); let px = e.clientX, py = e.clientY;
    const mv = m => { heading -= (m.clientX - px) * 0.005; pitch = Math.max(-1.2, Math.min(1.2, pitch - (m.clientY - py) * 0.005)); px = m.clientX; py = m.clientY; put(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', () => removeEventListener('pointermove', mv), {once: true});
  };
  const pad = el('div', {className: 'v3walkpad'}), hold = (b, key) => { b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); keys.add(key); }); for (const n of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(n, () => keys.delete(key)); return b; };
  pad.append(hold(button('▲', () => {}), 'w'), hold(button('◀', () => {}), 'a'), hold(button('▼', () => {}), 's'), hold(button('▶', () => {}), 'd'), hold(button('⟲', () => {}), 'arrowleft'), hold(button('⟳', () => {}), 'arrowright'));
  (cvs.parentElement || document.body).append(pad);
  addEventListener('keydown', down); addEventListener('keyup', up); cvs.addEventListener('pointerdown', grab, true);
  st.walk = {where: () => ({x, z, floor, heading, keys: [...keys], base, clear: clear(x, z)}), stop() {
    removeEventListener('keydown', down); removeEventListener('keyup', up); cvs.removeEventListener('pointerdown', grab, true); pad.remove();
    cam.rotation.order = 'XYZ'; cam.fov = saved.fov; cam.near = saved.near; cam.updateProjectionMatrix(); cam.position.copy(saved.pos); ctl.target.copy(saved.target); ctl.enabled = saved.controls; ctl.update();
    for (const w of shells) w.removeFromParent(); if (st.roof) { st.roof.visible = roofWas; st.onRoof?.(); }
    st.walkTick = null; st.walk = null; st.want = true; st.onWalk?.();
  }};
  st.onWalk?.();
}
