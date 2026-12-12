// Real occlusion for the buttons on the 3D page: the model is drawn as depth into a small off-screen picture (walls, floors, ceilings, furniture, the roof while it
// is on; glass and the light shapes are left out), and a button is hidden when something solid is nearer to the camera than the button itself.
// The picture is redrawn only when the camera, the roof or the window size changes, so a still page costs nothing.
function v3Occlusion(st, THREE) {
  const cfg = () => CONFIG.view3d;
  const o = st.occ ||= {rt: null, w: 0, h: 0, buf: null, key: '', glass: null, mat: null};
  if (!o.mat) o.mat = new THREE.MeshDepthMaterial({depthPacking: THREE.RGBADepthPacking});
  if (!o.glass) { o.glass = []; st.model.traverse(m => { if (m.isMesh && [].concat(m.material).some(x => x.transparent || x.opacity < 0.95)) o.glass.push(m); }); }
  const unpack = (r, g, b) => r / 256 + g / 65536 + b / 16777216;            // three.js RGBA depth packing in this version: the red byte holds the coarse part, 0..1
  const update = (force = false) => {
    const w = st.canvas.clientWidth, h = st.canvas.clientHeight, scale = cfg().occludeScale || 0.25;
    if (!w || !h) return false;
    const tw = Math.max(32, Math.round(w * scale)), th = Math.max(32, Math.round(h * scale)), cam = st.camera;
    const key = cam.matrixWorld.elements.map(n => n.toFixed(3)).join() + (st.roof?.visible ? 'r' : '-') + tw + 'x' + th;
    if (key === o.key) return true;
    // while the camera is moving, the hidden-button picture is redone at most every occludeEveryMs (it costs a second drawing of the house); it catches up when the camera rests
    const now = performance.now(), gap = cfg().occludeEveryMs ?? 250;
    const still = o.roof === (st.roof?.visible ? 'r' : '-') && o.w === tw && o.h === th;       // the roof or the window size changing is redone at once
    if (!force && still && o.buf && now - (o.at || 0) < gap) { clearTimeout(o.later); o.later = setTimeout(() => { st.want = true; }, gap); return true; }
    o.at = now; o.key = key; o.roof = st.roof?.visible ? 'r' : '-';
    if (!o.rt || o.w !== tw || o.h !== th) { o.rt?.dispose(); o.rt = new THREE.WebGLRenderTarget(tw, th); o.w = tw; o.h = th; o.buf = new Uint8Array(tw * th * 4); }
    const r = st.renderer, was = {target: r.getRenderTarget(), group: st.group?.visible, over: st.scene.overrideMaterial, tone: r.toneMapping, alpha: r.getClearAlpha(), color: r.getClearColor(new THREE.Color())};
    for (const m of o.glass) m.userData.wasVisible = m.visible, m.visible = false;
    if (st.group) st.group.visible = false;
    st.scene.overrideMaterial = o.mat; r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(o.rt); r.setClearColor(0xffffff, 1); r.clear();
    r.render(st.scene, cam);
    r.readRenderTargetPixels(o.rt, 0, 0, tw, th, o.buf);
    r.setRenderTarget(was.target); r.toneMapping = was.tone; r.setClearColor(was.color, was.alpha); st.scene.overrideMaterial = was.over;
    if (st.group) st.group.visible = was.group;
    for (const m of o.glass) m.visible = m.userData.wasVisible;
    return true;
  };
  const linear = d => { const cam = st.camera, z = d * 2 - 1; return 2 * cam.near * cam.far / (cam.far + cam.near - z * (cam.far - cam.near)); };      // depth 0..1 -> distance in front of the camera
  // is this point (already projected: ndc x, y) hidden behind something solid? viewDist is its distance in front of the camera
  const hidden = (ndcX, ndcY, viewDist) => {
    if (!o.buf) return false;
    const px = Math.min(o.w - 1, Math.max(0, Math.floor((ndcX + 1) / 2 * o.w))), py = Math.min(o.h - 1, Math.max(0, Math.floor((ndcY + 1) / 2 * o.h)));
    const slack = cfg().occludeSlackFt ?? 1.2;
    let far = 0;                                                    // the farthest surface in the small neighborhood: be lenient at silhouette edges
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = Math.min(o.w - 1, Math.max(0, px + dx)), y = Math.min(o.h - 1, Math.max(0, py + dy)), i = (y * o.w + x) * 4;
      far = Math.max(far, linear(unpack(o.buf[i], o.buf[i + 1], o.buf[i + 2], o.buf[i + 3])));
    }
    return far < viewDist - slack;
  };
  // the point on the model under a screen position (ndc x, y), moved `back` feet toward the camera so a button sits just in front of the wall, floor, ceiling or fixture; null over the sky
  const pointAt = (ndcX, ndcY, back = 0.3) => {
    update(true);
    if (!o.buf) return null;
    const px = Math.min(o.w - 1, Math.max(0, Math.floor((ndcX + 1) / 2 * o.w))), py = Math.min(o.h - 1, Math.max(0, Math.floor((ndcY + 1) / 2 * o.h))), i = (py * o.w + px) * 4;
    const d = unpack(o.buf[i], o.buf[i + 1], o.buf[i + 2]);
    if (d > 0.99999) return null;
    const p = new THREE.Vector3(ndcX, ndcY, d * 2 - 1).unproject(st.camera);
    return p.addScaledVector(st.camera.position.clone().sub(p).normalize(), back);
  };
  return {update, hidden, pointAt};
}
