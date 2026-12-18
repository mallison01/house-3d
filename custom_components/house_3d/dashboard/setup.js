// The Setup page: every setting in CONFIG (config.js) is changed here, separate from Edit (which places things on the plan).
// Each list can be added to and removed from. Changes save as you make them. The first-run wizard walks the same sections.
const SETUP_WIZARD = ['welcome', 'time', 'people', 'model', 'rooms', 'cameras', 'appliances', 'alerts', 'done'];

const field = (label, node, hint) => el('label', {className: 'sfield'}, el('span', {textContent: label}), node, ...(hint ? [el('small', {textContent: hint})] : []));
const textBox = (value, set, type = 'text') => { const i = el('input', {type, value}); i.onchange = () => set(i.value); return i; };
const choice = (options, value, set) => el('div', {className: 'schoice'}, ...options.map(([v, name]) => button(name, () => { set(v); }, v === value)));
const entityField = (domains, value, set) => picker({items: entityItems(domains), value, onpick: set, placeholder: 'Choose an entity…'});

function setupSections(redraw) {
  const c = CONFIG, now = new Date(), cams = c.cameras, apps = c.appliances;
  const keep = (key, value) => { setConfig(key, value); redraw(); };

  const general = [
    field('House Name', textBox(c.houseName, v => setConfig('houseName', v.trim() || DEFAULTS.houseName))),
    field('Show Temperatures on the Room Tabs', choice([[false, 'Hide'], [true, 'Show']], !!c.roomTabTemps, v => keep('roomTabTemps', v)), 'Each room tab shows that area\'s temperature (the sensor is set in Rooms).'),
    field('Return to the Home Screen After', el('div', {className: 'srow'}, textBox(c.restAfterSec, v => setConfig('restAfterSec', Math.max(0, Math.round(+v) || 0)), 'number'), el('span', {textContent: 'seconds of no touching (0 = never)'}))),
    field('Redraw No More Often Than', el('div', {className: 'srow'}, textBox(c.redrawMs, v => setConfig('redrawMs', Math.max(100, Math.round(+v) || 600)), 'number'), el('span', {textContent: 'milliseconds'})), 'When Home Assistant reports changes very often, the screens redraw at most this often. Higher is calmer and easier on a slow tablet.'),
    field('Media Remote Starts As', choice([['compact', 'Short Remote'], ['virtual', 'Virtual Remote']], c.mediaRemoteStyle || 'compact', v => { setConfig('mediaRemoteStyle', v); localStorage.removeItem('h3d.remoteStyle'); }), 'Which remote the media panels open with. The Short Remote and Virtual Remote buttons on a panel switch it for that screen and remember the choice.'),
    field('Plan Zoom Step', textBox(c.planZoomStep ?? 0.85, v => setConfig('planZoomStep', Math.min(0.97, Math.max(0.5, +v || 0.85))), 'number'), 'How much each + or − press zooms the plan pictures. 0.85 zooms 15% per press; closer to 1 is finer.'),
    field('Plan Wheel Zoom Speed', textBox(c.planWheelSpeed ?? 0.0015, v => setConfig('planWheelSpeed', Math.min(0.01, Math.max(0.0002, +v || 0.0015))), 'number'), 'How fast the mouse wheel and trackpad zoom the plan pictures. Smaller is finer.'),
    field('Rain Over the House Plan', textBox(c.rainOverHouse ?? 0, v => setConfig('rainOverHouse', Math.min(1, Math.max(0, +v || 0))), 'number'), 'How much rain and snow shows over the rooms of the whole-house picture, from 0 (only in the yard) to 1 (as strong as outside).'),
    field('Light Glow Strength', textBox(c.glowStrength ?? 1, v => setConfig('glowStrength', Math.max(0, +v || 0)), 'number'), 'Times the glow of every light on the pictures. The glow already follows each real light\'s brightness; this is the offset that adjusts how it looks. 1 is normal.'),
    field('Light Glow at Lowest Brightness', textBox(c.glowMin ?? 0.35, v => setConfig('glowMin', Math.min(1, Math.max(0, +v || 0))), 'number'), 'How much glow a light shows when dimmed all the way down, from 0 (no glow, follows the real level exactly) to 1 (always full).'),
    field('Keep Motion Buttons Shown For', el('div', {className: 'srow'}, textBox(c.motionHoldSec, v => setConfig('motionHoldSec', Math.max(0, Math.round(+v) || 0)), 'number'), el('span', {textContent: 'seconds after the sensor last fired'})), 'A motion, door or leak button that appears on the map stays this long, so a sensor that flips on and off does not make it blink.'),
    field('Map Pictures Address', textBox(c.mapTiles, v => setConfig('mapTiles', v.trim() || DEFAULTS.mapTiles)), 'Where the Map page gets its street pictures. Use {z}, {x} and {y} for the zoom, column and row.'),
    field('Weather', entityField(['weather'], c.weatherEntity, v => setConfig('weatherEntity', v))),
    field('Video Server Address', textBox(c.videoServer || '', v => setConfig('videoServer', v.trim())), 'Where go2rtc runs, as Home Assistant itself sees it, for example http://127.0.0.1:1984 (the go2rtc add-on). Live video is relayed through Home Assistant from it, so it works on any screen and from outside the house. Empty = that local address.'),
    field('Weather Dashboard', textBox(c.weatherDashboard, v => setConfig('weatherDashboard', v.trim())), 'The address name of your Home Assistant weather dashboard (for example weather-1). Its sensors feed the weather graphs. Empty = none.'),
    field('Smoker Dashboard', textBox(c.smokerDashboard, v => setConfig('smokerDashboard', v.trim())), 'Same for the smoker dashboard. Empty = none.'),
    field('Rain Sensor', entityField(['sensor'], c.rainSensor, v => setConfig('rainSensor', v))),
    field('Garage Door', entityField(['cover'], c.garageDoor, v => setConfig('garageDoor', v))),
    field('Main Thermostat', entityField(['climate'], c.thermostat.entity, v => setConfigIn('thermostat', 'entity', v))),
    field('Thermostat Name', textBox(c.thermostat.name, v => setConfigIn('thermostat', 'name', v.trim() || DEFAULTS.thermostat.name))),
  ];

  const time = [
    field('Clock', choice([[true, '12 Hour'], [false, '24 Hour']], c.time.hour12, v => { setConfigIn('time', 'hour12', v); redraw(); })),
    field('Seconds', choice([[false, 'Hide'], [true, 'Show']], c.time.seconds, v => { setConfigIn('time', 'seconds', v); redraw(); })),
    field('Date Style', choice([['long', 'Long'], ['short', 'Short'], ['numeric', 'Numbers']], c.time.dateStyle, v => { setConfigIn('time', 'dateStyle', v); redraw(); })),
    field('First Day of the Week', choice([[0, 'Sunday'], [1, 'Monday']], c.time.firstDay, v => { setConfigIn('time', 'firstDay', v); redraw(); })),
    el('small', {textContent: 'Temperature, wind and rain units follow Home Assistant (Settings > System > General > Unit system).'}),
    el('p', {className: 'spreview', textContent: `Shows as: ${timeText(now)} · ${dateText(now)}`}),
  ];

  const people = snap.people.map(p => {
    const shown = !c.people.hide.includes(p.name);
    const name = textBox(c.people.names[p.name] || '', v => { const n = {...c.people.names}; if (v.trim()) n[p.name] = v.trim(); else delete n[p.name]; setConfigIn('people', 'names', n); }); name.placeholder = p.name;
    return el('div', {className: 'sitem'}, el('b', {textContent: p.name}), name,
      button(shown ? 'Shown' : 'Hidden', () => { setConfigIn('people', 'hide', shown ? [...c.people.hide, p.name] : c.people.hide.filter(n => n !== p.name)); redraw(); }, shown));
  });
  if (!people.length) people.push(el('small', {textContent: 'No people found in Home Assistant.'}));
  people.push(el('small', {textContent: 'Hidden people disappear from the side column, the map and the list. The box on each line sets a different display name.'}));

  const cameras = [
    ...cams.map(([id, name], i) => el('div', {className: 'sitem'}, entityField(['camera'], 'camera.' + id, v => keep('cameras', cams.map((x, k) => k === i ? [v.slice(7), x[1]] : x))),
      textBox(name, v => setConfig('cameras', cams.map((x, k) => k === i ? [x[0], v.trim() || x[1]] : x))),
      button('Remove', () => keep('cameras', cams.filter((_, k) => k !== i))))),
    ...(cams.length ? [] : [el('small', {textContent: 'No cameras.'})]),
    picker({items: entityItems(['camera']).filter(i => !cams.some(([id]) => 'camera.' + id === i.value)), onpick: v => keep('cameras', [...cams, [v.slice(7), S(v).friendly_name || pretty(v.slice(7))]]), placeholder: '+ Add a Camera'}),
    el('small', {textContent: 'The still picture for a camera is img/cam_<name>.jpg until the live connection is built.'}),
  ];

  const appliances = [
    ...apps.map((a, i) => {
      const set = (k, v) => keep('appliances', apps.map((x, n) => n === i ? {...x, [k]: v} : x));
      return el('div', {className: 'sitem tall'}, textBox(a.name, v => setConfig('appliances', apps.map((x, n) => n === i ? {...x, name: v.trim() || x.name} : x))),
        iconPicker(a.icon || '', v => set('icon', v || undefined)), entityField(['input_select', 'sensor', 'select'], a.status, v => set('status', v)), entityField(['binary_sensor'], a.door, v => set('door', v)),
        button('Remove', () => keep('appliances', apps.filter((_, n) => n !== i))));
    }),
    ...(apps.length ? [el('small', {textContent: 'Each line: name, icon, status entity, door sensor.'})] : [el('small', {textContent: 'No appliances.'})]),
    button('+ Add an Appliance', () => keep('appliances', [...apps, {name: 'New Appliance', status: '', door: ''}])),
  ];

  const backup = [
    ...fullBackupNodes(redraw), el('h4', {textContent: 'Settings File Only (Layout and Choices, No Devices or Pictures)'}),
    button('Download Settings File', () => {
      const a = el('a', {href: URL.createObjectURL(new Blob([JSON.stringify({config: layout.config || {}, layout}, null, 1)], {type: 'application/json'})), download: 'house-3d-settings.json'});
      a.click(); URL.revokeObjectURL(a.href);
    }),
    field('Restore From a Settings File', (() => { const f = el('input', {type: 'file', accept: '.json'}); f.onchange = async () => {
      try { const d = JSON.parse(await f.files[0].text()); if (!d.layout || typeof d.layout !== 'object') throw 0; layout = {...layout, ...d.layout}; applyConfig(); saveLayout(); redraw(); note('Restored'); }
      catch { note('That is not a settings file from this app'); } }; return f; })()),
    careful('Put Every Setup Choice Back to Default', () => keep('setupDone', null) || (layout.config = {}, applyConfig(), saveLayout(), redraw())),
  ];

  const rooms = CONFIG.rooms, rectText = r => (r.rects || []).map(x => x.join(',')).join('; ');
  const parseRects = text => text.split(';').map(p => p.split(',').map(Number)).filter(r => r.length === 4 && r.every(n => !isNaN(n)));
  const roomEditor = [
    ...rooms.map((r, i) => {
      const fixed = r.id === 'house' || r.id === 'outside';             // these two are whole views, they have no rectangles
      const set = p => setConfig('rooms', rooms.map((x, n) => n === i ? {...x, ...p} : x));
      const edit = fixed ? el('small', {textContent: 'Whole view'}) : textBox(rectText(r), v => set({rects: parseRects(v)}));
      edit.title = 'Rectangles in plan units: x0,y0,x1,y1; next rectangle';
      return el('div', {className: 'sitem'}, textBox(r.name, v => set({name: v.trim() || r.name})), edit,
        fixed ? el('span') : button('Remove', () => keep('rooms', rooms.filter((_, n) => n !== i))));
    }),
    button('+ Add a Room', () => keep('rooms', [...rooms.slice(0, -1), {id: 'room' + Date.now().toString(36), name: 'New Room', rects: []}, rooms.at(-1)])),
    el('small', {textContent: 'Each room is drawn from rectangles on the plan (x0,y0,x1,y1 in plan units, separate rectangles with a semicolon). Tap a room on the plan while editing to see the numbers.'}),
    button('Put the Rooms Back', () => keep('rooms', null)),
  ];
  const list = text => text.split(',').map(x => x.trim()).filter(Boolean);
  const media = CONFIG.media, setMedia = (i, p) => setConfig('media', media.map((m, n) => n === i ? {...m, ...p} : m));
  const mediaEditor = [
    ...media.map((m, i) => el('div', {className: 'sitem'}, textBox(m.name, v => setMedia(i, {name: v.trim() || m.name})), textBox(m.where, v => setMedia(i, {where: v.trim()})),
      Object.assign(textBox(m.players.join(', '), v => setMedia(i, {players: list(v)})), {title: 'Media player entities, first one that is available wins'}),
      button(m.remote ? 'Remote: On' : 'Remote: Off', () => { setMedia(i, {remote: !m.remote}); redraw(); }), button('Remove', () => keep('media', media.filter((_, n) => n !== i))))),
    ...media.map((m, i) => field(`Android Debug Bridge Entity for ${m.name}`, textBox(m.adb || '', v => setMedia(i, {adb: v.trim()})), 'Optional. The entity of Home Assistant\'s Android Debug Bridge integration for this box. The Media page then gets a Load Installed Apps button that reads the real list, and opens apps through it.')),
    ...media.map(m => field(`Apps to Open on ${m.name}`, textBox((CONFIG.mediaApps?.[m.name] || []).map(([n, p]) => `${n}=${p}`).join(', '), v => setConfig('mediaApps', {...(CONFIG.mediaApps || {}), [m.name]: v.split(',').map(x => x.trim()).filter(Boolean).map(x => { const i = x.indexOf('='); return i > 0 ? [x.slice(0, i).trim(), x.slice(i + 1).trim()] : null; }).filter(Boolean)})), 'For a device that gives no list of its own (a Google TV or Android TV box): Name=package name, comma separated. Tapping one opens that app.')),
    button('+ Add a Media Device', () => keep('media', [...media, {name: 'New Device', short: 'New', where: 'Living Room', players: [], remote: true}])),
    el('small', {textContent: 'Name, room name, the media player entity ids (comma separated), and whether it has a remote.'}),
  ];
  const shades = CONFIG.shadeGroups, setShade = (i, p) => setConfig('shadeGroups', shades.map((g, n) => n === i ? p(g) : g));
  const shadeEditor = [
    ...shades.map((g, i) => el('div', {className: 'sitem'}, textBox(g[0], v => setShade(i, x => [v.trim() || x[0], x[1]])),
      textBox(g[1].join(', '), v => setShade(i, x => [x[0], list(v)])), button('Remove', () => keep('shadeGroups', shades.filter((_, n) => n !== i))))),
    button('+ Add a Shade Group', () => keep('shadeGroups', [...shades, ['New Group', []]])),
    el('small', {textContent: 'A group name and its cover entities (comma separated). An All group is added for you.'}),
  ];
  const fan = CONFIG.filterFan;
  const deviceEditor = [
    field('Kitchen Lights', textBox(CONFIG.kitchenLights.join(', '), v => setConfig('kitchenLights', list(v))), 'Light entities that act as one Kitchen Lights control (comma separated). Empty = none.'),
    field('Air Filter Switch', entityField(['switch'], fan.switch, v => setConfig('filterFan', {...fan, switch: v})), 'The garage air filter fan. Empty = none.'),
    field('Air Filter Speed', entityField(['sensor', 'select', 'input_select'], fan.speed, v => setConfig('filterFan', {...fan, speed: v}))),
    field('Weather Station Prefix', textBox(CONFIG.weatherPrefix, v => setConfig('weatherPrefix', v.trim())), 'The start of every sensor name from your weather station (for example sensor.mystation_).'),
  ];
  const sens = CONFIG.sensors, setSens = (k, v) => setConfig('sensors', {...CONFIG.sensors, [k]: v});
  const probes = CONFIG.smokerProbes, setProbe = (i, p) => setConfig('smokerProbes', probes.map((x, n) => n === i ? {...x, ...p} : x));
  const doors = CONFIG.doors, setDoor = (i, p) => setConfig('doors', doors.map((x, n) => n === i ? {...x, ...p} : x));
  const sensorEditor = [
    ...[['homeTemp', 'Home Average Temperature'], ['homeHumidity', 'Home Average Humidity'], ['garageTemp', 'Garage Temperature'], ['garageDust', 'Garage Fine Dust (PM2.5)'], ['sunElevation', 'Sun Height']]
      .map(([k, l]) => field(l, entityField(['sensor'], sens[k], v => setSens(k, v)))),
    field('Garage Thermostat', entityField(['climate'], sens.garageThermostat, v => setSens('garageThermostat', v))),
    field('Thermostats to Hide on Weather Pages', textBox(CONFIG.hiddenClimates.join(', '), v => setConfig('hiddenClimates', list(v))), 'Entity ids, comma separated.'),
    el('h4', {textContent: 'Smoker Probes'}),
    ...probes.map((p, i) => el('div', {className: 'sitem'}, textBox(p.name, v => setProbe(i, {name: v.trim() || p.name})), entityField(['sensor'], p.tip, v => setProbe(i, {tip: v})),
      entityField(['sensor'], p.air, v => setProbe(i, {air: v})), button('Remove', () => keep('smokerProbes', probes.filter((_, n) => n !== i))))),
    button('+ Add a Probe', () => keep('smokerProbes', [...probes, {name: 'New Probe', tip: '', air: ''}])),
    el('small', {textContent: 'Each probe: a name, the tip (internal) temperature sensor and the ambient temperature sensor.'}),
  ];
  const doorEditor = [
    ...doors.map((d, i) => el('div', {className: 'sitem'}, textBox(d.name, v => setDoor(i, {name: v.trim() || d.name})), entityField(['binary_sensor'], d.sensor, v => setDoor(i, {sensor: v})),
      textBox([d.axis, d.at, d.a, d.b, d.hinge, d.side].join(', '), v => { const [axis, at, a, b, hinge, side] = list(v); setDoor(i, {axis: axis === 'x' ? 'x' : 'y', at: +at, a: +a, b: +b, hinge: +hinge, side: +side}); }),
      button('Remove', () => keep('doors', doors.filter((_, n) => n !== i))))),
    button('+ Add a Door', () => keep('doors', [...doors, {sensor: '', name: 'New Door', axis: 'y', at: 500, a: 500, b: 560, hinge: 1, side: 1}])),
    el('small', {textContent: 'Last box: wall axis (x or y), position on the plan, the two ends of the opening, hinge end (0 or 1), swing side (1 or -1). Edit mode shows plan numbers.'}),
  ];
  // the summary widgets above the bottom bar
  const sum = CONFIG.summary, SUM_NAMES = {climate: 'Climate', lights: 'Lights', people: 'People', appliances: 'Appliances', security: 'Security', air: 'Air'}, SUM_ICONS = {climate: '🌡️', lights: '💡', people: '👥', appliances: '🧺', security: '🛡️', air: '🌬️'};
  const setSum = patch => keep('summary', {...CONFIG.summary, ...patch});
  const sumOrder = [...(sum.order || []), ...Object.keys(SUM_NAMES)].filter((id, n, l) => l.indexOf(id) === n && SUM_NAMES[id]);
  const moveSum = (i, by) => { const o = [...sumOrder], j = i + by; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; setSum({order: o}); };
  const deviceList = (id, key, title, hint) => {
    const ids = sum[key]?.[id] || [];
    const set = v => setSum({[key]: {...sum[key], [id]: v}});
    return el('div', {className: 'sitem'}, el('b', {textContent: title}),
      ...ids.map(x => button(`${nameOf(allDevices.find(d => d.id === x) || {name: x, kind: ''})}  ✕`, () => set(ids.filter(y => y !== x)))),
      picker({items: deviceItems(allDevices.filter(d => !ids.includes(d.id))), placeholder: 'Choose a device…', onpick: v => v && set([...ids, v])}), el('small', {textContent: hint}));
  };
  const nameList = (id, title, options, hint) => {
    const names = sum.leaveOut?.[id] || [], set = v => setSum({leaveOut: {...sum.leaveOut, [id]: v}});
    return el('div', {className: 'sitem'}, el('b', {textContent: title}), ...names.map(n => button(`${n}  ✕`, () => set(names.filter(x => x !== n)))),
      picker({items: options.filter(n => !names.includes(n)).map(n => ({value: n, name: n})), placeholder: 'Choose…', onpick: v => v && set([...names, v])}), el('small', {textContent: hint}));
  };
  const airList = (key, title, domains, hint) => {
    const ids = sum.air?.[key] || [], set = v => setSum({air: {...sum.air, [key]: v}});
    return el('div', {className: 'sitem'}, el('b', {textContent: title}),
      ...ids.map(x => button(`${S(x).friendly_name || x}  ✕`, () => set(ids.filter(y => y !== x)))),
      picker({items: entityItems(domains).filter(i => !ids.includes(i.value)), placeholder: 'Choose an entity…', onpick: v => v && set([...ids, v])}), el('small', {textContent: hint}));
  };
  const ALARM_WORDS = [['disarmed', 'Alarm: Disarmed'], ['armed_home', 'Alarm: Armed Home'], ['armed_away', 'Alarm: Armed Away'], ['armed_night', 'Alarm: Armed Night'], ['armed_vacation', 'Alarm: Armed Vacation'],
    ['arming', 'Alarm: Arming'], ['pending', 'Alarm: Entry Delay'], ['triggered', 'Alarm: Triggered'], ['disarm', 'Disarm Button'], ['arm_home', 'Arm Home Button'], ['arm_away', 'Arm Away Button'], ['arm_night', 'Arm Night Button'], ['arm_vacation', 'Arm Vacation Button'], ['code', 'Code Prompt Title']];
  const WORDS = [['on', 'Light On'], ['off', 'Lights Off'], ['open', 'Open'], ['secure', 'All Closed'], ['home', 'Home'], ['away', 'Away'], ['running', 'Running'], ['idle', 'Idle'], ['allOff', 'All Off Button'], ['allOn', 'All On Button'], ['noneOn', 'No Lights On Message'], ['noAir', 'No Air Devices Message']];
  const summaryEditor = [
    el('small', {textContent: 'The widgets above the bottom bar. Show or hide each one, rename it, give it an icon from Home Assistant and set the order. Lights and Security can leave devices out or bring others in.'}),
    el('h4', {textContent: 'Card Icons'}), ...[['climate', 'Climate Tiles'], ['lights', 'Light Tiles'], ['people', 'People Tiles'], ['appliances', 'Appliance Tiles (When None Is Set)'], ['air', 'Air Tiles'], ['alarm', 'Alarm Tile']].map(([k, l]) => field(l, iconPicker(sum.tileIcons?.[k] || '', v => setSum({tileIcons: {...sum.tileIcons, [k]: v || undefined}})))),
    el('h4', {textContent: 'Words'}), ...WORDS.map(([k, l]) => field(l, textBox(sum.words?.[k] ?? '', v => setSum({words: {...sum.words, [k]: v.trim() || undefined}})))),
    ...sumOrder.map((id, i) => el('div', {className: 'sitem'},
      button(sum.hide?.includes(id) ? 'Hidden' : 'Shown', () => setSum({hide: sum.hide?.includes(id) ? sum.hide.filter(x => x !== id) : [...(sum.hide || []), id]}), !sum.hide?.includes(id)),
      textBox(sum.labels?.[id] || '', v => setSum({labels: {...sum.labels, [id]: v.trim() || undefined}})),
      iconPicker(sum.icons?.[id] || '', v => setSum({icons: {...sum.icons, [id]: v || undefined}})),
      button('▲', () => moveSum(i, -1)), button('▼', () => moveSum(i, 1)), el('small', {textContent: `${SUM_NAMES[id]}${sum.labels?.[id] ? '' : ' (name box empty = standard name)'}`}))),
    el('h4', {textContent: 'Lights'}), deviceList('lights', 'leaveOut', 'Left Out of the Count', 'These lights are not counted or listed.'), deviceList('lights', 'bringIn', 'Also Count', 'Extra devices that count as lights.'),
    el('h4', {textContent: 'Appliances and People'}), nameList('appliances', 'Left Out', CONFIG.appliances.map(a => a.name), 'Appliances that are not counted or listed.'), nameList('people', 'Left Out', watchedPeople().map(p => p.name), 'People who are not counted or listed.'),
    el('h4', {textContent: 'Air'}), airList('sensors', 'Sensors Shown', ['sensor'], 'Air quality, particle, CO2 or humidity sensors listed in the Air card (the first one is the number on the widget when no filter is chosen).'),
    airList('filters', 'Filters and Purifiers', ['fan', 'switch'], 'Fans or switches the Air card can turn on and off. The widget shows how many are running. Air stays hidden until you choose something here.'),
    el('h4', {textContent: 'Security'}),
    field('Alarm Panel', entityField(['alarm_control_panel'], CONFIG.alarm?.entity || '', v => setConfigIn('alarm', 'entity', v || '')), 'Alarmo or any alarm panel. The Security card shows its state and can arm and disarm it (a code is asked for when the panel needs one). Empty = no alarm.'),
    field('Alarm Name', textBox(CONFIG.alarm?.title || '', v => setConfigIn('alarm', 'title', v.trim())), 'The name on the alarm tile in the Security card.'),
    ...ALARM_WORDS.map(([k, l]) => field(l, textBox(CONFIG.alarm?.words?.[k] ?? '', v => setConfigIn('alarm', 'words', {...CONFIG.alarm.words, [k]: v.trim() || undefined})))),
    field('Device Types Watched', textBox((sum.securityKinds || []).join(', '), v => setSum({securityKinds: list(v)})), 'Device types counted as open or closed (door, lock, cover...), comma separated. The garage door is always watched.'),
    field('Names Ignored', textBox(sum.ignoreNames || '', v => setSum({ignoreNames: v.trim()})), 'Devices whose name matches any of these words (separated by |) are skipped, such as appliance doors.'), deviceList('security', 'leaveOut', 'Left Out', 'Doors, locks and sensors that are not shown.'), deviceList('security', 'bringIn', 'Also Watch', 'Extra devices (a window sensor, a gate) that count as open or closed.'),
  ];
  const kioskOn = localStorage.getItem('house3d.kiosk') === '1';
  const kiosk = HA ? [
    field('Hide the Home Assistant Sidebar and Header', button(kioskOn ? 'On for This Browser' : 'Off for This Browser', () => {
      localStorage.setItem('house3d.kiosk', kioskOn ? '0' : '1'); try { window.parent.location.reload(); } catch { location.reload(); } }, kioskOn),
      'Kept per browser, so a wall tablet can be full screen while your phone keeps the menu. You can also open the panel with ?kiosk added to its address.'),
    field('Return to the Home Screen After', el('small', {textContent: 'Set above in General.'})),
    el('small', {textContent: 'Screen brightness, screen-off and staying awake are set in Fully Kiosk Browser itself (Settings > Device Management and Screensaver); it stays logged in to Home Assistant.'}),
  ] : [el('small', {textContent: 'Kiosk mode is available once the dashboard runs as the House 3D panel inside Home Assistant.'})];
  return [['general', 'General', general], ['time', 'Time and Display', time], ['people', 'People', people], ['cameras', 'Cameras', cameras],
    ['appliances', 'Appliances', appliances], ['model', 'Your House Model', modelEditor(redraw)], ['view3d', '3D House', view3dEditor(redraw)], ['props3d', '3D Cameras, Vehicles and Tree', props3dEditor(redraw)], ['rooms', 'Rooms', roomEditor], ['media', 'TVs and Media', mediaEditor], ['summary', 'Summary Widgets', summaryEditor], ['shades', 'Shade Groups', shadeEditor], ['special', 'Other Devices', deviceEditor], ['sensors', 'Weather and Smoker Sensors', sensorEditor], ['doors', 'Doors', doorEditor], ['alerts', 'Alerts', alertsSection(redraw)], ['kiosk', 'Wall Display (Kiosk)', kiosk], ['backup', 'Backup and Restore', backup]];
}

function setupPage(page) {
  const status = el('small', {textContent: 'Changes save as you make them.'});
  note = t => status.textContent = t;
  const open = setupPage.open || (setupPage.open = {general: true});
  const draw = () => {
    const top = page.firstChild?.scrollTop || 0;
    const body = el('div', {className: 'setuppage'}, el('div', {className: 'sheethead'}, el('h3', {textContent: 'Setup'}), status,
      button('Run the First-Time Wizard', () => { setConfig('setupDone', false); wizard(page, draw); })),
      ...setupSections(draw).map(([id, title, nodes]) => { const d = el('details', {open: !!open[id]}, el('summary', {textContent: title}), el('div', {className: 'sbody'}, ...nodes)); d.ontoggle = () => open[id] = d.open; return d; }));
    page.replaceChildren(body);
    body.scrollTop = top;
  };
  draw();
  if (!CONFIG.setupDone && !setupPage.skipped) wizard(page, draw);
}

// first-run wizard skeleton: one step at a time, Back and Next, and a way out at any point
function wizard(page, after, step = 0) {
  document.querySelector('.wizard')?.remove();
  const id = SETUP_WIZARD[step], redo = () => wizard(page, after, step);
  const sections = Object.fromEntries(setupSections(redo).map(s => [s[0], s]));
  const text = {welcome: ['Welcome', 'A few quick choices make this dashboard yours. Everything here can be changed later on the Setup page.'],
    done: ['All Set', 'Setup is saved. Add your rooms and devices from Edit, and change anything here later from Setup.']}[id];
  const body = text ? [el('p', {textContent: text[1]}), ...(id === 'welcome' ? [field('House Name', textBox(CONFIG.houseName, v => setConfig('houseName', v.trim() || DEFAULTS.houseName))), ...(HA ? [el('h4', {textContent: 'Already Have a Backup?'}), el('small', {textContent: 'Upload a backup file and tap Restore to bring a whole setup back, then skip the rest of this.'}), ...fullBackupNodes(redo)] : [])] : [])] : sections[id][2];
  const title = text ? text[0] : sections[id][1];
  const finish = () => { setConfig('setupDone', true); box.remove(); after(); };
  const box = el('div', {className: 'wizard'}, el('div', {className: 'wizcard'}, el('h3', {textContent: `${title}  (${step + 1} of ${SETUP_WIZARD.length})`}), el('div', {className: 'sbody'}, ...body),
    el('div', {className: 'row'}, ...(step ? [button('Back', () => wizard(page, after, step - 1))] : []),
      button('Skip for Now', () => { setupPage.skipped = true; box.remove(); }),
      step < SETUP_WIZARD.length - 1 ? button('Next', () => wizard(page, after, step + 1), true, 'big') : button('Finish', finish, true, 'big'))));
  document.body.append(box);
}
