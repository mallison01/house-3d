// The config layer: one object, CONFIG, holds every setting that used to be hard-coded.
// DEFAULTS are what a new install starts with. What the owner changes in Setup is saved under layout.config (layout.json now,
// Home Assistant storage later) and only the changed keys are kept, so new defaults reach everyone who has not changed them.
const DEFAULTS = {
  houseName: 'My House',
  backupDaily: true,                                   // one automatic backup a day (Setup > Backup and Restore); one is always taken before the first start after an update
  backupKeep: 10,                                      // automatic backups kept; hand-made ones are never removed
  setupDone: false,                                    // the first-run wizard shows until this is true
  time: {hour12: true, seconds: false, dateStyle: 'long', firstDay: 0},   // dateStyle: long, short, numeric; firstDay: 0 Sunday, 1 Monday
  people: {hide: [], names: {}},                       // names the dashboard does not show; display names that replace the Home Assistant ones
  roomTabTemps: true,                                  // show each area's temperature on its tab at the top
  redrawMs: 600,                                       // the screens redraw at most this often when Home Assistant reports changes (milliseconds)
  mediaRemoteStyle: 'compact',                         // 'compact' (short remote) or 'virtual' (the whole remote: number pad, channels, typing, what is playing)
  planZoomStep: 0.85,                                  // how much each + or − press zooms the plan pictures (0.85 = 15% per press; closer to 1 is finer)
  planWheelSpeed: 0.0015,                              // how fast the mouse wheel zooms the plan pictures (smaller is finer)
  rainOverHouse: 0,                                    // how much rain and snow shows over the rooms of the whole-house plan (0 = only in the yard, 1 = everywhere)
  glowStrength: 1,                                     // times the glow of every light on the pictures (an offset on top of its real brightness)
  glowMin: 0.35,                                       // the glow of a light at its lowest brightness, as a share of full (0 = glow follows the real level exactly)
  motionHoldSec: 20,                                   // a motion, door or leak button stays on the map this long after the sensor last fired
  mapTiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',   // where the Map page gets its street pictures
  calendarHide: [],                                    // calendar entities left off the Calendar page
  restAfterSec: 120,                                   // back to the home screen after this many quiet seconds (0 = never)
  cameras: [],   // [camera id (cam_<id>.jpg), name]
  // fridges and freezers watched by a status helper (Normal, Warning, Critical, Sensor Offline); room: where its side column shows it (the Whole House and Common Area always do). They join the appliance lists everywhere
  coolers: [
    {name: 'Kitchen Fridge', icon: 'mdi:fridge', status: 'input_select.kitchen_fridge_status'},
    {name: 'Garage Deep Freezer', icon: 'mdi:fridge', room: 'garage', status: 'input_select.garage_deep_freezer_status'},
  ],
  appliances: [],
  // [name, thermostat entity, temperature sensor, humidity sensor] and [name, temperature sensor, x, y on the plan]
  climates: [],
  roomTemps: [],
  // the summary widgets above the bottom bar: which show, in what order, their names and icons, and which devices each one counts
  summary: {order: ['climate', 'lights', 'people', 'appliances', 'security', 'air'], hide: [], labels: {}, icons: {}, leaveOut: {lights: [], security: [], appliances: [], people: []}, bringIn: {lights: [], security: []},
    air: {sensors: [], filters: []},       // the Air widget: air-quality and humidity sensors to show, and filters or purifiers (fan, switch) to switch; it stays hidden until one is chosen

    tileIcons: {climate: 'mdi:thermostat', lights: 'mdi:lightbulb', people: 'mdi:account', appliances: 'mdi:washing-machine', air: 'mdi:air-filter', alarm: 'mdi:shield-home'},     // the picture on each tile inside the cards (a device's own icon wins)
    securityKinds: ['door', 'lock'], ignoreNames: '',           // what Security watches: these device types, except any whose name matches the words
    words: {on: 'On', off: 'Off', open: 'Open', secure: 'Secure', home: 'Home', running: 'Running', problem: 'Problem', idle: 'Idle', allOff: 'All Off', allOn: 'All On', noneOn: 'No lights are on.', away: 'Away', noAir: 'Choose air sensors and filters in Setup.'}},
  alerts: {
    historyMax: 200,
    shareAcks: true,                                   // in Home Assistant, acknowledging or snoozing on one screen does it on all screens
    persistent: true,                                  // show Home Assistant's own persistent notifications as banners
    rules: [
      {id: 'lowbattery', enabled: true, name: 'Low Battery', match: '^sensor\\..*battery$', op: 'below', value: 15, unit: '%', severity: 'info', message: '{name} is at {value}%', where: ['banner'], screens: ['wall', 'phone', 'pc']},
      {id: 'doorbell', enabled: false, name: 'Someone Is at the Front Door', entities: [], op: 'is', value: 'on', severity: 'info', message: 'The doorbell was pressed', where: ['popup', 'sound'], camera: 'camera.front_doorbell_rtsp', autoCloseSec: 30, screens: ['wall', 'phone', 'pc']},
    ],
  },
  // the plan: rooms and their rectangles in plan units (x east, y south), the shared common area, and which Home Assistant areas belong to which room
  rooms: [{id: 'house', name: 'Whole House'}, {id: 'outside', name: 'Outside'}],
  commonRects: [],
  houseRects: [[326, 224, 1215, 645], [170, 645, 1215, 1092]],       // the whole footprint of the house on the plan, halls and walls included (the weather stays outside it)
  areaRooms: {},
  roomSensor: {},     // room id -> the name of its temperature line in roomTemps
  roomTv: {},               // room id -> the media player's name for its TV remote button
  garageDoor: '',
  // the alarm (Alarmo or any alarm panel): shown in the Security card, which can arm and disarm it; empty = no alarm
  alarm: {entity: '', title: 'Alarm', words: {disarmed: 'Disarmed', armed_home: 'Armed Home', armed_away: 'Armed Away', armed_night: 'Armed Night', armed_vacation: 'Armed Vacation',
    arming: 'Arming…', pending: 'Entry Delay', disarming: 'Disarming…', triggered: 'Triggered', disarm: 'Disarm', arm_home: 'Arm Home', arm_away: 'Arm Away', arm_night: 'Arm Night', arm_vacation: 'Arm Vacation', code: 'Alarm Code', unavailable: 'Unavailable'}},
  thermostat: {entity: '', name: 'Thermostat'},
  weatherDashboard: '',                       // url path of the Home Assistant dashboard whose sensors feed the weather pages ('' = none)
  smokerDashboard: '',
  rainSensor: '',
  sensors: {homeTemp: '', homeHumidity: '', garageTemp: '', garageThermostat: '', garageDust: '', sunElevation: ''},   // '' = not used
  hiddenClimates: [],     // thermostats the weather pages leave out
  smokerProbes: [],
  doors: [],     // doors that report open/closed: sensor, wall axis, position, opening, hinge end, swing side
  model: {planHouse: '', houseNight: '', planProperty: '', house3d: '', lights: {}},     // uploaded picture file names; empty = the built-in picture (Setup > Your House Model)
  weatherPrefix: '',          // the weather station's sensors all start with this; the weather pages add the reading name
  mediaApps: {},       // apps a device that gives no input list can still open: name and package name (Setup > Media)
  media: [],
  shadeGroups: [],     // an 'All' group is added automatically
  kitchenLights: [],   // lights listed here act as one 'Kitchen Lights' control; empty = every light, the cabinet strip included, is its own
  filterFan: {switch: '', speed: ''},  // the garage air filter ('' = none)
  weatherEntity: '',
  cameraStreams: {},                       // camera id -> go2rtc stream name, only for a camera whose names differ (the match ignores case and underscores)
  videoServer: '',                         // where go2rtc listens, as the Home Assistant machine sees it (empty = http://127.0.0.1:1984, the go2rtc add-on); the page's live video is relayed from it
  // the live 3D house (view3d.js): saved camera views per room ('' = whole house), light levels, and every word on the page
  view3d: {floorGlowMax: 0.3, haloMaxHeight: 6, haloSize: 5, haloStrength: 0.8, outsideHaloSize: 2.5, stringSpacingFt: 1.5, stringGlowSizeFt: 1.8, outsideGroundStrength: 0.35, kinds: {light: true, fan: true, camera: true, motion: true, door: true, cover: true, leak: true, tv: true, purifier: true, climate: true, smoker: true, sensor: true, plug: true, speaker: true}, pics: {}, autoFallback: true, minFps: 14, views: {}, ambient: 1.2, sun: 2.2, designAspect: 1.7, glideMs: 900, feetPerPlanUnit: 1 / 20.7, lightReach: 9, lightStrength: 1, onlyRoom: false, cameraModels: true, cameraModel: 'bullet', cameraScale: 1.5, simpleCameraModels: true, simpleCameraSize: 4, cameras: {}, props: [], propGlow: 3, propLight: 6, twinkle: false, snap: true, snapOffsetFt: 0.3, nudgeFt: 0.5, showHiddenOnEdit: true, viewsSetRoof: true, primaryView: '', returnToPrimary: true, returnDelaySec: 15, hideBehind: true, occludeSlackFt: 1.2, occludeScale: 0.25, occludeEveryMs: 250, pixelRatioMax: 1.5, pixelRatioTouch: 1, realLights: 10, nightAmbient: 0.25, words: {lights: 'Lights', wholeHouse: 'Whole House', hideRoof: 'Hide Roof', showRoof: 'Show Roof', saveView: 'Save This View', saveViewAsk: 'Save the current view for which room?',
    loading: 'Loading the 3D house…', simpleView: 'Simple View', tryAnyway: 'Try 3D Anyway', slowTitle: '3D Was Slow on This Screen', slowHelp: 'The 3D house ran slowly here last time. The simple picture of the house works on every screen.', slowNotice: 'The 3D house is running slowly on this screen.', keep3d: 'Keep 3D', noWebgl: '3D Is Not Available Here', noWebglHelp: 'This screen cannot draw 3D. Use the simple view of the house instead.', failed: 'The 3D House Could Not Open', noModel: 'No 3D Model Yet', noModelHelp: 'Upload your house.glb in Setup, under Your House Model.'}},
  nav: [['house', 'House', '🏠'], ['common', 'Common Area', '🛋️'], ['climate', 'Climate', '🌡️'], ['media', 'Media', '📺'], ['weather', 'Weather', '⛅'],
    ['calendar', 'Calendar', '📅'], ['map', 'Map', '🗺️'], ['energy', 'Energy', '⚡'], ['view3d', '3D House', '🧊'], ['setup', 'Setup', '⚙️']],
};
let CONFIG = DEFAULTS;
const clone = v => JSON.parse(JSON.stringify(v));
// merge: objects are merged key by key, everything else (including lists) is replaced
const mergeConfig = (base, over) => {
  const out = clone(base);
  for (const [k, v] of Object.entries(over || {})) out[k] = v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]) ? {...out[k], ...v} : v;
  return out;
};
const COOLER_RULE = {id: 'coolers', enabled: true, name: 'Fridge or Freezer Problem', entities: [], op: 'not', value: '✅ Normal', forSec: 120, severity: 'critical', message: '{name} reports {value}', where: ['banner', 'popup', 'sound'], screens: ['wall', 'phone', 'pc']};
const applyConfig = () => {
  CONFIG = mergeConfig(DEFAULTS, layout.config);
  // fridges and freezers always join the appliances, and their alert rule is added when a saved rule list does not have it yet (turn it off with its Enabled switch)
  CONFIG.appliances = [...CONFIG.appliances.filter(a => !a.cooler), ...(CONFIG.coolers || []).map(c => ({...c, cooler: true}))];
  if (!CONFIG.alerts.rules.some(r => r.id === 'coolers')) CONFIG.alerts.rules = [...CONFIG.alerts.rules, {...COOLER_RULE, entities: (CONFIG.coolers || []).map(c => c.status)}];
};
function setConfig(key, value) {                       // save one setting; value null puts the default back
  layout.config = {...layout.config};
  if (value === null) delete layout.config[key]; else layout.config[key] = value;
  applyConfig(); saveLayout();
}
const setConfigIn = (key, sub, value) => setConfig(key, {...(layout.config?.[key] || {}), [sub]: value});

// ---------------- time and people, used everywhere ----------------
const timeText = d => d.toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit', ...(CONFIG.time.seconds ? {second: '2-digit'} : {}), hour12: CONFIG.time.hour12});
const hourText = d => d.toLocaleTimeString('en-US', {hour: 'numeric', hour12: CONFIG.time.hour12});
const dateText = d => d.toLocaleDateString('en-US', {long: {weekday: 'long', month: 'long', day: 'numeric'}, short: {weekday: 'short', month: 'short', day: 'numeric'},
  numeric: {weekday: 'short', month: 'numeric', day: 'numeric'}}[CONFIG.time.dateStyle] || {weekday: 'long', month: 'long', day: 'numeric'});
const watchedPeople = () => snap.people.filter(p => !CONFIG.people.hide.includes(p.name)).map(p => CONFIG.people.names[p.name] ? {...p, name: CONFIG.people.names[p.name]} : p);
