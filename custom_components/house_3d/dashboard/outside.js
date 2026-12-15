// What it is like outside, from your weather station and the sun, and the weather drawn over the pictures.
let outsideTest = 'live';
const clamp = v => Math.min(1, Math.max(0, v));
const TESTS = {
  sunny: {light: 1, cloud: 0, rain: 0}, overcast: {light: 0.55, cloud: 1, rain: 0}, rain: {light: 0.4, cloud: 1, rain: 0.25},
  storm: {light: 0.2, cloud: 1, rain: 1.2, storm: true, wind: 18}, snow: {light: 0.6, cloud: 1, rain: 0, snow: true},
  fog: {light: 0.6, cloud: 1, rain: 0, fog: true}, night: {light: 0, cloud: 0, rain: 0},
};

let skyOverride = null;                                  // the Day / Night / Live Sky button: forces the light on every view (plan, common area, 3D)
function outsideNow() {
  const o = outsideNowLive();
  return skyOverride === 'day' ? {...o, light: 1, elevation: Math.max(o.elevation, 30)} : skyOverride === 'night' ? {...o, light: 0, elevation: -20} : o;
}
function outsideNowLive() {
  const n = id => { const v = +S(id).state; return isNaN(v) ? 0 : v; };
  const sun = S('sun.sun');
  const base = {elevation: sun.elevation ?? 30, azimuth: sun.azimuth ?? 180, wind: n(CONFIG.weatherPrefix + 'wind_speed'), from: n(CONFIG.weatherPrefix + 'wind_direction')};
  if (TESTS[outsideTest]) return {...base, snow: false, fog: false, storm: false, ...TESTS[outsideTest], elevation: outsideTest === 'night' ? -20 : 30};
  const w = S(CONFIG.weatherEntity), temp = n(CONFIG.weatherPrefix + 'outdoor_temperature');
  let cloud = (w.cloud_coverage ?? 0) / 100, light = clamp((base.elevation + 6) / 18);
  if (base.elevation > 8 && !isNaN(+S(CONFIG.weatherPrefix + 'solar_radiation').state)) {
    // how much sun reaches the station compared with a clear sky at this height of the sun
    const ratio = clamp(n(CONFIG.weatherPrefix + 'solar_radiation') / (990 * Math.sin(base.elevation * Math.PI / 180) ** 1.15));
    cloud = 1 - ratio;
    light *= 0.45 + 0.55 * ratio;
  } else light *= 1 - 0.3 * cloud;
  const rain = n(CONFIG.weatherPrefix + 'rain_rate_piezo');
  const struck = Date.now() - new Date(S(CONFIG.weatherPrefix + 'last_lightning_strike').state);
  return {...base, light, cloud, rain, storm: struck >= 0 && struck < 20 * 60000,
    snow: w.state.startsWith('snowy') && temp <= 35, fog: w.state === 'fog' || (temp - n(CONFIG.weatherPrefix + 'dewpoint') < 1.5 && base.wind < 3 && !rain)};
}
function outsideText() {
  const o = outsideNow();
  const sky = o.storm ? 'Lightning nearby' : o.snow ? 'Snow' : o.rain > 0 ? `Rain ${o.rain.toFixed(2)} in/h` : o.fog ? 'Fog'
    : o.elevation < -4 ? (o.cloud > 0.6 ? 'Cloudy night' : 'Night') : o.cloud > 0.6 ? 'Overcast' : o.cloud > 0.25 ? 'Partly sunny' : 'Sunny';
  return `${sky} · ${round(S(CONFIG.weatherPrefix + 'outdoor_temperature').state)}° · wind ${round(o.wind)} mph`;
}

// Draw over a picture. indoors(ctx) adds the shapes of the rooms to the current path, so nothing rains inside.
function weatherLayer(host, indoors, {tint = false, keep = 0} = {}) {
  const canvas = el('canvas', {className: 'weatherfx'});
  host.append(canvas);
  const ctx = canvas.getContext('2d');
  const drops = Array.from({length: 420}, () => ({x: Math.random(), y: Math.random(), v: 0.7 + Math.random() * 0.6}));
  let last = performance.now(), flash = 0, seen = false;
  const frame = now => {
    if (!canvas.isConnected) { if (seen) return; return void setTimeout(() => requestAnimationFrame(frame), 200); }
    seen = true;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const o = outsideNow(), w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    ctx.clearRect(0, 0, w, h);
    const fill = color => { ctx.fillStyle = color; ctx.fillRect(0, 0, w, h); };
    const inside = paint => { ctx.save(); ctx.beginPath(); indoors(ctx, canvas); ctx.clip(); paint(); ctx.restore(); };
    if (tint) {
      const dark = (1 - o.light) * 0.62;
      fill(`rgba(6,11,34,${dark})`);
      if (o.cloud > 0.3 && o.elevation > 0) fill(`rgba(90,100,120,${(o.cloud - 0.3) * 0.25})`);
      if (o.rain > 0) fill('rgba(20,35,60,.18)');
      if (o.snow) fill('rgba(225,232,245,.28)');
    }
    if (o.fog) fill('rgba(190,198,210,.42)');
    const count = o.snow ? 260 : o.rain > 0 ? Math.round(90 + clamp(o.rain / 1) * 330) : 0;
    const east = -Math.sin(o.from * Math.PI / 180) * Math.min(1, o.wind / 25);     // wind is named for where it comes from
    ctx.strokeStyle = 'rgba(180,205,255,.55)';
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const d = drops[i];
      d.y = (d.y + dt * d.v * (o.snow ? 0.12 : 1.5)) % 1;
      d.x = (d.x + dt * east * (o.snow ? 0.15 : 0.6) + (o.snow ? Math.sin(now / 700 + i) * dt * 0.02 : 0) + 1) % 1;
      const x = d.x * w, y = d.y * h;
      if (o.snow) { ctx.moveTo(x + 2, y); ctx.arc(x, y, 1.8, 0, 7); }
      else { ctx.moveTo(x, y); ctx.lineTo(x + east * 7, y + 12 * d.v); }
    }
    if (o.snow) ctx.fill(); else ctx.stroke();
    if (o.storm && Math.random() < dt / 5) flash = 1;
    if (flash > 0) { fill(`rgba(220,230,255,${flash * 0.5})`); flash = Math.max(0, flash - dt * 4); }
    // take the weather back off the rooms; at night they keep only a little of the dimming
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath(); indoors(ctx, canvas); ctx.fillStyle = `rgba(0,0,0,${1 - keep})`; ctx.fill();
    ctx.restore();
    if (tint) inside(() => fill(`rgba(6,11,34,${(1 - o.light) * 0.2})`));
    const busy = count || o.storm || flash > 0;
    if (busy) requestAnimationFrame(frame); else setTimeout(() => requestAnimationFrame(frame), 700);
  };
  requestAnimationFrame(frame);
  return canvas;
}
