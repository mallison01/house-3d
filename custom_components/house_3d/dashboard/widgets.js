// The summary widgets above the bottom bar: Climate, Lights, People, Appliances, Security. Each shows one number or word at a glance and opens a small card.
// summaryBar(devices) -> {node, update}; update() is called whenever the snapshot changes.
let securityTrim = false;                                  // Security card: tapping a door removes it from the list while this is on
function summaryBar(devices) {
  const S_ = () => CONFIG.summary, left = id => S_().leaveOut?.[id] || [], more = id => S_().bringIn?.[id] || [];
  const entsOf = id => S_().bringInEntities?.[id] || [];
  const synth = (id, e) => ({id: 'entity:' + e, name: S(e).friendly_name || pretty(e.split('.')[1]), kind: id === 'lights' ? 'light' : 'door', entities: [e], points: [], icon: ''});       // a single entity picked for a card, shown like a device
  const adjust = (id, list) => [...list.filter(d => !left(id).includes(d.id)), ...devices.filter(d => more(id).includes(d.id) && !list.includes(d)), ...entsOf(id).filter(e => snap.states[e] && !left(id).includes('entity:' + e)).map(e => synth(id, e))];      // the devices Setup leaves out are dropped, the ones it brings in are added
  const lightsOf = () => adjust('lights', devices.filter(d => d.points.length && (isFixture(d) || fanLight(d))));
  const W = k => S_().words?.[k] ?? k;
  const lightsOn = () => lightsOf().filter(d => deviceLight(d).on());
  // the alarm panel, when Setup names one: its state word, and which arm modes it offers (bit values of supported_features)
  const alarmId = () => CONFIG.alarm?.entity && snap.states[CONFIG.alarm.entity] ? CONFIG.alarm.entity : '';
  const AL = k => CONFIG.alarm.words?.[k] ?? pretty(k);
  const alarmWord = () => { const st = S(alarmId()).state; return AL(st) || pretty(st); };
  const alarmUp = () => alarmId() && S(alarmId()).state !== 'disarmed';
  const alarmAlert = () => alarmId() && ['triggered', 'pending'].includes(S(alarmId()).state);
  const MODES = [[1, 'armed_home', 'arm_home'], [2, 'armed_away', 'arm_away'], [4, 'armed_night', 'arm_night'], [16, 'armed_vacation', 'arm_vacation']];
  const alarmModes = () => { const f = S(alarmId()).supported_features ?? 3; return MODES.filter(([bit]) => f & bit); };
  const sendAlarm = async (state, arming) => {
    const id = alarmId(), s = S(id);
    let code;
    if (s.code_format && (!arming || s.code_arm_required !== false)) { code = await pinPad(AL('code'), async () => null); if (!code) return; }
    put(id, {state, ...(code ? {code} : {})});
  };
  // Add any device to a card (the same device picker as Setup > Summary), and take away the ones added; admins only
  const cardAdd = (id, redraw, hint, domains = ['light', 'switch']) => {
    if (!viewer().admin) return null;
    const extra = more(id), nm = x => nameOf(devices.find(d => d.id === x) || {name: x, kind: ''});
    return el('div', {className: 'sitem'}, el('b', {textContent: 'Add to This Card'}),
      picker({items: deviceItems(devices.filter(d => !extra.includes(d.id))), placeholder: hint, onpick: v => { if (v) { keepSummary({bringIn: {...S_().bringIn, [id]: [...extra, v]}, leaveOut: {...S_().leaveOut, [id]: left(id).filter(x => x !== v)}}); redraw(); } }}),
      ...extra.map(x => button(`${nm(x)}  ✕`, () => { keepSummary({bringIn: {...S_().bringIn, [id]: extra.filter(y => y !== x)}}); redraw(); })),
      picker({items: entityItems(domains), placeholder: 'Or add one entity…', onpick: v => { if (v) { keepSummary({bringInEntities: {...S_().bringInEntities, [id]: [...entsOf(id), v]}}); redraw(); } }}),
      ...entsOf(id).map(e => button(`${S(e).friendly_name || e}  ✕`, () => { keepSummary({bringInEntities: {...S_().bringInEntities, [id]: entsOf(id).filter(y => y !== e)}}); redraw(); })));
  };
  const keepSummary = patch => setConfig('summary', {...CONFIG.summary, ...patch});
  const watched = () => adjust('security', devices.filter(d => !isApplianceDoor(d) && ((S_().securityKinds || []).includes(d.kind) || d.entities.includes(CONFIG.garageDoor)) && !(S_().ignoreNames && new RegExp(S_().ignoreNames, 'i').test(d.name))));
  const openOnes = () => watched().filter(d => { const id = d.entities.find(e => /^(binary_sensor|lock|cover|sensor|switch)\./.test(e)); const s = id && S(id).state; return s === 'on' || s === 'unlocked' || s === 'open'; });
  const appliances = () => CONFIG.appliances.filter(a => !left('appliances').includes(a.name));
  const people = () => watchedPeople().filter(p => !left('people').includes(p.name));
  const running = () => appliances().filter(a => applianceState(a).kind === 'run');
  const problems = () => appliances().filter(a => applianceState(a).kind === 'bad');
  const home = () => people().filter(isHome);
  const TI = k => S_().tileIcons?.[k] || '';
  // one tile style for every card: picture, name, state; hot = highlighted
  const tile = (icon, name, state, onclick, hot, on) => el('button', {className: 'sectile' + (hot ? ' open' : ''), onclick}, iconEl(icon, undefined, on), el('span', {textContent: name}), el('b', {textContent: state}));
  const tiles_ = (body, list) => { const g = el('div', {className: 'sectiles'}); g.append(...list); body.append(g); };

  const all = [
    {id: 'climate', icon: '🌡️', label: 'Climate', value: () => { const t = S(CONFIG.sensors.homeTemp).state; return isNaN(t) ? '—' : round(+t) + '°'; },
      fill: (body, redraw) => {
        tiles_(body, CONFIG.climates.map(([name, id]) => tile(TI('climate'), name, climateLine(id), e => card(e.clientX, e.clientY, name, (b, r) => climateControls(b, id, r)), S(id).state && S(id).state !== 'off')));
        if (viewer().admin) body.append(el('div', {className: 'sitem'}, el('b', {textContent: 'Add to This Card'}),
          picker({items: entityItems(['climate']).filter(i => !CONFIG.climates.some(c => c[1] === i.value)), placeholder: 'Add a thermostat…', onpick: v => { if (v) { setConfig('climates', [...CONFIG.climates, [S(v).friendly_name || v, v]]); redraw(); } }}),
          ...CONFIG.climates.map(c => button(`${c[0]}  ✕`, () => { setConfig('climates', CONFIG.climates.filter(x => x !== c)); redraw(); }))));
      }},
    {id: 'lights', icon: '💡', label: 'Lights', value: () => lightsOn().length ? `${lightsOn().length} ${W('on')}` : W('off'), badge: () => lightsOn().length, hot: () => lightsOn().length > 0,
      fill: (body, redraw) => {
        body.append(row(button(W('allOff'), () => { lightsOn().forEach(d => deviceLight(d).setOn(false)); redraw(); }), button(W('allOn'), () => { lightsOf().forEach(d => deviceLight(d).setOn(true)); redraw(); })));
        const all = lightsOf().sort((a, b) => deviceLight(b).on() - deviceLight(a).on() || lampName(a).localeCompare(lampName(b)));
        if (!all.length) body.append(el('small', {textContent: W('noneOn')}));
        tiles_(body, all.map(d => { const on = deviceLight(d).on(); return tile(d.icon || TI('lights'), lampName(d), on ? W('on') : W('off'), () => { deviceLight(d).setOn(!on); redraw(); }, on, d.icon ? on : undefined); }));
        body.append(cardAdd('lights', redraw, 'Add a light, switch or outlet…') || '');
      }},
    {id: 'people', icon: '👥', label: 'People', value: () => `${home().length} ${W('home')}`, badge: () => 0,
      fill: (body, redraw) => {
        tiles_(body, people().map(p => tile(TI('people'), p.name, isHome(p) ? W('home') : pretty(p.state || W('away')), null, isHome(p))));
        if (viewer().admin) body.append(el('div', {className: 'sitem'}, el('b', {textContent: 'Add to This Card'}),
          picker({items: entityItems(['person']).filter(i => CONFIG.people.hide.includes(S(i.value).friendly_name || i.name) || CONFIG.people.hide.includes(i.name)), placeholder: 'Show a person again…', onpick: v => { if (v) { const n = S(v).friendly_name; setConfig('people', {...CONFIG.people, hide: CONFIG.people.hide.filter(x => x !== n)}); redraw(); } }}),
          picker({items: people().map(p => ({value: p.name, name: p.name})), placeholder: 'Remove a person…', onpick: v => { if (v) { setConfig('people', {...CONFIG.people, hide: [...CONFIG.people.hide, v]}); redraw(); } }}),
          ...CONFIG.people.hide.map(n => button(`${n}  ✕`, () => { setConfig('people', {...CONFIG.people, hide: CONFIG.people.hide.filter(x => x !== n)}); redraw(); }))));
      }},
    {id: 'appliances', icon: '🧺', label: 'Appliances', value: () => problems().length ? `${problems().length} ${W('problem')}` : running().length ? `${running().length} ${W('running')}` : W('idle'), badge: () => running().length + problems().length, hot: () => running().length + problems().length > 0,
      fill: (body, redraw) => { tiles_(body, appliances().map(a => { const s = applianceState(a); return tile(a.icon || TI('appliances'), a.name, `${s.text}${s.doorText}`, null, s.kind === 'done' || s.kind === 'run' || s.kind === 'bad'); }));
        if (viewer().admin) body.append(el('div', {className: 'sitem'}, el('b', {textContent: 'Add to This Card'}),
          picker({items: entityItems(['input_select', 'sensor', 'binary_sensor', 'switch']), placeholder: 'Add an appliance (its status entity)…', onpick: v => { if (v) { setConfig('appliances', [...CONFIG.appliances, {name: S(v).friendly_name || v, icon: 'mdi:washing-machine', status: v}]); redraw(); } }}),
          ...CONFIG.appliances.map(a => button(`${a.name}  ✕`, () => { setConfig('appliances', CONFIG.appliances.filter(x => x !== a)); redraw(); }))));
      }},
    {id: 'security', icon: '🛡️', label: 'Security', value: () => alarmAlert() ? alarmWord() : openOnes().length ? `${openOnes().length} ${W('open')}` : alarmUp() ? alarmWord() : W('secure'), badge: () => openOnes().length, warn: () => openOnes().length > 0 || alarmAlert(),
      fill: (body, redraw) => {
        if (alarmId()) {
          const up = alarmUp();
          body.append(tile(TI('alarm'), CONFIG.alarm.title || 'Alarm', alarmWord(), null, up || alarmAlert(), up));
          body.append(row(...(up ? [button(AL('disarm'), async () => { await sendAlarm('disarmed', false); redraw(); }, false)] : []),
            ...alarmModes().filter(([, state]) => S(alarmId()).state !== state).map(([, state, label]) => button(AL(label), async () => { await sendAlarm(state, true); redraw(); }))));
        }
        const all = watched().sort((a, b) => openOnes().includes(b) - openOnes().includes(a) || nameOf(a).localeCompare(nameOf(b)));
        if (!all.length) body.append(el('small', {textContent: 'No doors or locks are set up.'}));
        const grid = el('div', {className: 'sectiles'}), trim = viewer().admin && securityTrim;
        const leave = d => keepSummary({leaveOut: {...S_().leaveOut, security: [...left('security'), d.id]}});           // the same list Setup > Summary > Left Out of the Count shows
        for (const d of all) {
          const id = d.entities.find(e => /^(binary_sensor|lock|cover|sensor|switch)\./.test(e)), open = openOnes().includes(d);
          grid.append(el('button', {className: 'sectile' + (open ? ' open' : '') + (trim ? ' trimming' : ''), onclick: e => trim ? (leave(d), redraw()) : deviceCard(d, e.clientX, e.clientY)},
            iconEl(d.icon || (d.kind === 'lock' ? '🔒' : d.entities.includes(CONFIG.garageDoor) ? '🚗' : '🚪'), undefined, d.icon ? open : undefined),
            el('span', {textContent: nameOf(d).replace(/ (Door )?Sensor$/i, '')}), el('b', {textContent: trim ? 'Tap to Remove  ✕' : id ? reading(id) : ''})));
        }
        body.append(grid);
        if (viewer().admin) {
          body.append(row(button(trim ? 'Done Removing' : 'Remove Doors From This List', () => { securityTrim = !securityTrim; redraw(); }, trim)));
          body.append(cardAdd('security', redraw, 'Add a door, window, contact or sensor…', ['binary_sensor', 'lock', 'cover', 'sensor', 'switch']));
          if (left('security').length) body.append(el('div', {className: 'sitem'}, el('small', {textContent: 'Removed: '}),
            ...left('security').map(x => button(`${nameOf(devices.find(d => d.id === x) || {name: x, kind: ''})}  ✕`, () => { keepSummary({leaveOut: {...S_().leaveOut, security: left('security').filter(y => y !== x)}}); redraw(); }))));
        }
      }},
  ];
  const airSensors = () => (S_().air?.sensors || []).filter(id => snap.states[id]), airFilters = () => (S_().air?.filters || []).filter(id => snap.states[id]);
  const airRunning = () => airFilters().filter(isOn);
  const airName = id => S(id).friendly_name || pretty(id.split('.')[1]);
  all.push({id: 'air', icon: '🌬️', label: 'Air', show: () => airSensors().length + airFilters().length > 0,
    value: () => airFilters().length ? (airRunning().length ? `${airRunning().length} ${W('running')}` : W('idle')) : reading(airSensors()[0]),
    hot: () => airRunning().length > 0,
    fill: (body, redraw) => {
      if (!airSensors().length && !airFilters().length) body.append(el('small', {textContent: W('noAir')}));
      tiles_(body, [...airSensors().map(id => tile(TI('air'), airName(id), reading(id), null, false)),
        ...airFilters().map(id => { const on = isOn(id); return tile(TI('air'), airName(id), on ? W('on') : W('off'), () => { put(id, {state: on ? 'off' : 'on'}); redraw(); }, on, on); })]);
    }});
  const node = el('div', {id: 'summary'});
  let tiles = [], sig = '';
  const build = () => {
    sig = JSON.stringify(CONFIG.summary);
    const order = [...(S_().order || []), ...all.map(i => i.id)].filter((id, n, l) => l.indexOf(id) === n);
    const items = order.map(id => all.find(i => i.id === id)).filter(i => i && !(S_().hide || []).includes(i.id) && (!i.show || i.show()));
    node.replaceChildren();
    tiles = items.map(it => {
      const label = S_().labels?.[it.id] || it.label, icon = S_().icons?.[it.id] || it.icon;
      const value = el('b'), b = el('button', {className: 'sumtile', title: label}, iconEl(icon), value, el('span', {textContent: label}));
      b.onclick = e => { const r = b.getBoundingClientRect(); card(r.left + r.width / 2, r.top - 300, label, (body, redraw) => it.fill(body, redraw), true); pop?.box.classList.add('sumpop'); pop?.redraw(); };
      node.append(b);
      return () => { value.textContent = it.value(); b.classList.toggle('sumhot', !!it.hot?.()); b.classList.toggle('sumwarn', !!it.warn?.()); };
    });
  };
  build();
  const update = () => { if (JSON.stringify(CONFIG.summary) !== sig) build(); tiles.forEach(f => f()); };
  update();
  setInterval(() => { if (JSON.stringify(CONFIG.summary) !== sig) update(); }, 1000);          // a change made in Setup shows within a second
  return {node, update};
}
