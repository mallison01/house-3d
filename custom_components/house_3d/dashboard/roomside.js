// What the side column offers while you look at the house, a room or the yard: only what belongs to that place.
// the picture on a tile: set in Setup > Summary Widgets > Card Icons
const tileIconFor = kind => CONFIG.summary?.tileIcons?.[kind] || '';
// consecutive tiles sit together in the same two-column grid the summary cards use
const rsSection = (title, ...children) => {
  const out = [];
  for (const c of children) {
    if (c instanceof Node && c.classList?.contains('sectile')) { if (!out.at(-1)?.classList?.contains('sectiles')) out.push(el('div', {className: 'sectiles'})); out.at(-1).append(c); } else out.push(c);
  }
  return box('rs', el('h4', {textContent: title}), ...out);
};
// one tile style everywhere: picture (when there is one), name, state
const rsLine = (name, value, onclick, hot, icon) => el(onclick ? 'button' : 'div', {className: 'sectile' + (hot ? ' open' : '') + (icon ? '' : ' noicon'), onclick}, ...(icon ? [iconEl(icon)] : []), name instanceof Node ? el('span', {}, name) : el('span', {textContent: name}), el('b', {textContent: value}));

const roomTiles = {};           // the Devices list of each place when it is shown from the 3D house
// the sections for a place: [{id, name, node}]
function roomSections(roomId, devices) {
  const whole = roomId === 'house', outsideRoom = roomId === 'outside';
  const here = devicesIn(devices, roomId);
  const lights = inOrder(roomId, here.filter(d => d.kind === 'light' || fanLight(d))), fans = inOrder(roomId, here.filter(d => (d.kind === 'fan' && fanEntityOf(d)) || filterFan(d)));
  const out = [];
  const add = (id, name, node, edit) => out.push({id, name, node, edit});

  const sensor = CONFIG.roomTemps.find(r => r[0] === CONFIG.roomSensor[roomId]);
  if (sensor && !isNaN(S(sensor[1]).state)) {
    const value = +S(sensor[1]).state, big = el('div', {className: 'rstemp'});
    big.style.setProperty('--c', tempColor(value));
    big.innerHTML = `${spark(history_(sensor[1]))}<b>${round(value)}°</b><span>${clean(range(history_(sensor[1])))}</span>`;
    add('temp', 'Temperature', big);
  }
  if (roomId === 'garage') add('thermostat', 'Thermostat', el('div', {className: 'sectiles'}, rsLine('Garage Thermostat', climateLine(CONFIG.sensors.garageThermostat),
    e => card(e.clientX, e.clientY, 'Garage Thermostat', (b, r) => climateControls(b, CONFIG.sensors.garageThermostat, r)), false, tileIconFor('climate'))));
  if (whole) {
    const parts = cardParts(roomId, 'climate', CONFIG.climates.map(([name, id]) => ({key: id, name, node: rsLine(name, climateLine(id), e => card(e.clientX, e.clientY, name, (b, r) => climateControls(b, id, r)), false, tileIconFor('climate'))})), devices, deviceLine, d => d.kind === 'climate', CONFIG.climates.map(([name, id]) => ({key: id, name})));
    add('climate', 'Thermostats', rsSection('Climate', ...parts.all), parts.edit);
  }
  if (outsideRoom) add('now', 'Weather', rsSection('Right Now', el('p', {textContent: outsideText()}),
    rsLine('Feels Like', show(gw('feels_like_temperature'))), rsLine('Humidity', show(gw('humidity'))), rsLine('Wind Gust', show(gw('wind_gust'))),
    rsLine('Rain Today', show(gw('daily_rain_piezo'), 2)), rsLine('UV Index', S(gw('uv_index')).state)));

  const lit = lights.filter(d => deviceLight(d).on());
  const lightParts = cardParts(roomId, 'lights', (whole ? lit : lights).slice(0, 8).map(d => ({key: d.id, name: nameOf(d), node:
    rsLine(nameOf(d).replace(' Fan & Light', ' Light'), deviceLight(d).on() ? 'On' : 'Off', e => deviceCard(d, e.clientX, e.clientY), deviceLight(d).on(), d.icon || tileIconFor('lights'))})), devices, deviceLine, d => d.kind === 'light' || fanLight(d), lights.map(d => ({key: d.id, name: nameOf(d)})));
  if (lights.length || lightParts.extra.length) add('lights', 'Lights', rsSection(`Lights · ${lit.length} of ${lights.length} on`,
    row(button('All On', () => lights.forEach(d => deviceLight(d).setOn(true))), button('All Off', () => lights.forEach(d => deviceLight(d).setOn(false)))),
    ...lightParts.all), lightParts.edit);
  for (const d of whole ? [] : fans) {
    const body = el('div', {className: 'popbody'});
    const fill = () => { body.replaceChildren(); if (filterFan(d)) filterControls(body, fill); else fanControls(body, fanEntityOf(d), fill, d); };
    fill();
    add('fan:' + d.id, nameOf(d), rsSection(nameOf(d), body));
  }
  if (CONFIG.roomTv[roomId]) add('tv', 'TV Remote', button('📺 TV Remote', e => mediaCard(e.clientX, e.clientY, CONFIG.roomTv[roomId]), false, 'big'));

  const watched = here.filter(d => ['door', 'motion', 'leak'].includes(d.kind) && !isApplianceDoor(d) && !(CONFIG.summary.leaveOut?.security || []).includes(d.id)).map(d => {
    const id = d.entities.find(e => e.startsWith('binary_sensor.'));
    return id && {d, text: reading(id), hot: d.kind === 'motion' ? activeNow(d) : S(id).state === 'on'};
  }).filter(Boolean);
  const garageDoor = (roomId === 'garage' || whole || outsideRoom) && devices.find(d => d.entities.includes(CONFIG.garageDoor));
  const status = watched.filter(w => w.hot);                 // every place lists only what is open or active right now, the way the whole house does
  const garageUp = S(CONFIG.garageDoor).state !== 'closed';        // listed only while it is open, like everything else there
  const statusTitle = 'Open or Active';
  const statusParts = cardParts(roomId, 'status', [
    ...(garageDoor && garageUp ? [{key: garageDoor.id, name: 'Garage Door', node: rsLine('Garage Door', S(CONFIG.garageDoor).state === 'closed' ? 'Closed' : 'Open', e => deviceCard(garageDoor, e.clientX, e.clientY), S(CONFIG.garageDoor).state !== 'closed')}] : []),
    ...status.slice(0, 8).map(w => ({key: w.d.id, name: nameOf(w.d), node: rsLine(nameOf(w.d).replace(/ (Sensor|Door Sensor)$/, ''), w.text, e => deviceCard(w.d, e.clientX, e.clientY), w.hot)}))], devices, deviceLine, () => true,
    [...(garageDoor ? [{key: garageDoor.id, name: 'Garage Door'}] : []), ...watched.map(w => ({key: w.d.id, name: nameOf(w.d)}))]);
  if ((garageDoor && garageUp) || status.length || statusParts.extra.length) add('status', statusTitle, rsSection(statusTitle, ...statusParts.all), statusParts.edit);
  // every motion and occupancy sensor of the place is listed too, so it is clear they exist: the ones that are active sit under Open or Active, the rest here
  const calm = watched.filter(w => w.d.kind === 'motion' && !w.hot);
  const calmParts = cardParts(roomId, 'motion', calm.map(w => ({key: w.d.id, name: nameOf(w.d), node: rsLine(nameOf(w.d).replace(/ (Sensor|Door Sensor)$/, ''), w.text, e => deviceCard(w.d, e.clientX, e.clientY), false, tileIconFor('motion'))})), devices, deviceLine, () => true, calm.map(w => ({key: w.d.id, name: nameOf(w.d)})));
  if (calm.length || calmParts.extra.length) add('motion', 'Motion Sensors', rsSection('Motion Sensors', ...calmParts.all), calmParts.edit);
  const applianceLine = a => { const s = applianceState(a); return {key: a.name, name: a.name, node: rsLine(a.name, `${s.text}${s.doorText}`, null, s.kind === 'done' || s.kind === 'run' || s.kind === 'bad', a.icon || tileIconFor('appliances'))}; };
  const mine = whole ? CONFIG.appliances : [...(roomId === 'laundry' ? CONFIG.appliances.filter(a => !a.cooler).slice(1) : []), ...CONFIG.appliances.filter(a => a.cooler && a.room === roomId)];
  if (mine.length) {
    const parts = cardParts(roomId, 'appliances', mine.map(applianceLine), devices);
    add('appliances', 'Appliances', rsSection('Appliances', ...parts.all), parts.edit);
  }
  if (outsideRoom && smokerOn()) add('smoker', 'Smoker', rsLine('🍖 Smoker', smokerLine(), smokerCard, true));

  const cameras = here.filter(d => d.kind === 'camera');
  const camParts = cardParts(roomId, 'cameras', cameras.slice(0, 8).map(d => ({key: d.id, name: d.name, node: cameraTile(d)})), devices, cameraTile, d => d.kind === 'camera', cameras.map(d => ({key: d.id, name: d.name})));
  if (cameras.length || camParts.extra.length) add('cameras', 'Cameras', rsSection('Cameras', el('div', {className: 'rscams'}, ...camParts.all)), camParts.edit);
  if (sideTiles && sideTiles.key === roomId) { if (!sideTiles.section) { sideTiles.section = rsSection('Devices', sideTiles.node); sideTiles.section.classList.add('devsec'); } add('tiles', 'Devices', sideTiles.section); }       // one section for the whole visit, so a refresh never rebuilds it
  else if (!whole && (outsideRoom || CONFIG.rooms.find(r => r.id === roomId)?.rects)) {      // the 3D house: the same Devices list, kept per place
    const c = roomTiles[roomId] ??= {list: el('div', {className: 'tiles'})};
    fillTiles(c.list, devices, here, roomId);
    if (!c.section) { c.section = rsSection('Devices', c.list); c.section.classList.add('devsec'); }
    add('tiles', 'Devices', c.section);
  }
  return out;
}
