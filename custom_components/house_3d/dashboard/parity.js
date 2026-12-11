// Parity: what every button on the map IS, as plain data (icon, title, which devices a tap and a hold touch), recorded by each view as it builds its
// buttons. The simple view and the 3D view must agree on all of it; selftest.js drives every page and compares. The icon rule lives here once, so
// every view draws the same icon for the same device.
const PARITY = {simple: new Map(), v3: new Map(), common: new Map()};
const parityClear = view => PARITY[view].clear();

// the icon a device's button shows, in every view
function deviceIcon(d, devices) {
  const parts = [d, ...membersOf(d).map(id => devices.find(o => o.id === id)).filter(Boolean)];
  const lit = parts.find(p => p.kind === 'light' || fanLight(p));          // a fan with a light: the button is the light
  return d.icon || (lit ? ICONS.light : filterFan(d) ? '💨' : ICONS[d.kind] || '•');
}
// entity ids -> the devices that own them (a group light and its fixtures are one device, so tapping either is the same device)
const parityDevices = (ids, devices) => [...new Set((ids || []).map(e => devices.find(d => d.id === e || d.entities.includes(e))?.id || e))].sort();
const parityIcon = v => (v && typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''));

// record one button: kind 'lights' | 'device' | 'zone'; key identifies the same button in both views
function parityNote(view, spec) { PARITY[view].set(spec.key, spec); }

// descriptors, built from exactly the data the handlers use
function parityLights(b, devices) {
  const ids = list => parityDevices(list.flatMap(d => lightItem(d, devices).ids), devices);
  return {kind: 'lights', key: `L:${b.key}:${b.g?.id}`, title: b.title, icon: parityIcon(b.g?.icon || '💡'), tap: ids(b.tapped), hold: ids(b.members)};
}
function parityDevice(d, index, devices, fanOnly) {
  const flip = quickToggle(d, devices, fanOnly);
  return {kind: 'device', key: `D:${d.id}:${index}`, title: nameOf(d), icon: parityIcon(deviceIcon(d, devices)), tap: flip ? parityDevices(flip.ids || [], devices) : ['card'], hold: ['card:' + d.id]};
}
function parityZone(z, devices) {
  const act = a => a === 'none' ? [] : a === 'toggle' ? (() => { const d = devices.find(x => x.id === z.device), f = d && quickToggle(d, devices); return f ? parityDevices(f.ids || [], devices) : ['card:' + z.device]; })() : ['card:' + z.device];
  return {kind: 'zone', key: `Z:${z.id}`, title: z.name || 'Tap Area', icon: '', tap: act(z.tap || 'toggle'), hold: act(z.hold || 'none')};
}

// compare what the simple pages recorded against what the 3D page recorded; returns a list of problems
function parityCompare(simple, v3, skip3d = () => false) {
  const bad = [], same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const [key, s] of simple) {
    const t = v3.get(key);
    if (!t) { if (!skip3d(s)) bad.push(`${key} "${s.title}" is in the simple view but not in 3D`); continue; }
    for (const f of ['title', 'icon', 'tap', 'hold']) if (!same(s[f], t[f])) bad.push(`${key} "${s.title}": ${f} differs, simple ${JSON.stringify(s[f])} vs 3D ${JSON.stringify(t[f])}`);
  }
  for (const [key, t] of v3) if (!simple.has(key)) bad.push(`${key} "${t.title}" is in 3D but not in the simple view`);
  return bad;
}
