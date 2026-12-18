// The Climate and Media screens and the small readings in the side column.
const SKY = {sunny: '☀️', 'clear-night': '🌙', partlycloudy: '⛅', cloudy: '☁️', fog: '🌫️', rainy: '🌧️', pouring: '🌧️',
  lightning: '🌩️', 'lightning-rainy': '⛈️', snowy: '🌨️', 'snowy-rainy': '🌨️', windy: '💨', 'windy-variant': '💨', hail: '🌨️', exceptional: '⚠️'};
const SKY_NAME = {partlycloudy: 'Partly Cloudy', 'clear-night': 'Clear', 'lightning-rainy': 'Thunderstorms', 'snowy-rainy': 'Sleet', 'windy-variant': 'Windy'};
const skyName = c => SKY_NAME[c] || pretty(c);
const weekday = d => new Date(d).toLocaleDateString('en-US', {weekday: 'short'});
const gw = name => CONFIG.weatherPrefix + name;
const show = (id, digits = 0) => { const s = S(id); return isNaN(s.state) ? pretty(s.state) : (+s.state).toFixed(digits) + (s.unit_of_measurement ? (s.unit_of_measurement.startsWith('°') ? '°' : ' ' + s.unit_of_measurement) : ''); };
const box = (cls, ...children) => el('div', {className: 'panel ' + cls}, ...children);

// ---------------- climate: both thermostats and every room's temperature on the house ----------------
const ACTIONS = {cooling: ['❄️ Cooling', COOL], heating: ['🔥 Heating', HEAT], fan: ['🌀 Fan Running', '#3ccfb0'], idle: ['✓ Idle', '#5d6679'], off: ['⏻ Off', '#5d6679']};

// the weather outside, next to the thermostats; tap for the full forecast
function outsideStrip() {
  const sky = S(CONFIG.weatherEntity).state, temp = +S(gw('outdoor_temperature')).state;
  const fact = (name, value) => el('span', {className: 'fact'}, el('b', {textContent: value}), name);
  const strip = el('button', {className: 'outstrip', onclick: () => sheet('Forecast', forecastCard()).classList.add('wide')},
    el('div', {className: 'outnow'}, el('i', {textContent: SKY[sky] || ''}), el('b', {textContent: round(temp) + '°'}),
      el('span', {}, 'Outside', el('small', {textContent: `${skyName(sky)} · feels ${round(S(gw('feels_like_temperature')).state)}°`}))),
    el('div', {className: 'outfacts'}, fact('Humidity', show(gw('humidity'))), fact('Wind', show(gw('wind_speed'))), fact('Rain Today', show(gw('daily_rain_piezo'), 2))),
    el('div', {className: 'outdays'}, ...snap.forecast.daily.slice(0, 5).map(d => el('span', {}, el('small', {textContent: weekday(d.datetime)}),
      el('i', {textContent: SKY[d.condition] || ''}), el('b', {textContent: round(d.temperature) + '°'}), el('em', {textContent: d.templow == null ? '' : round(d.templow) + '°'})))));
  strip.style.setProperty('--c', tempColor(temp));
  return strip;
}

async function climatePage(page) {
  const thermostat = ([name, id, tempId, humidityId]) => {
    const holder = el('div', {className: 'thermo'});
    const draw = () => {
      const s = S(id), [action, color] = ACTIONS[s.state === 'off' ? 'off' : s.hvac_action] || ACTIONS.idle;
      holder.style.setProperty('--c', s.state === 'off' ? '#5d6679' : color === '#5d6679' ? (s.state === 'heat' ? HEAT : COOL) : color);
      const body = el('div', {className: 'popbody'});
      const fill = () => { body.replaceChildren(); climateControls(body, id, draw); };
      fill();
      const art = el('div', {className: 'trend'});
      art.innerHTML = spark(history_(tempId));
      holder.replaceChildren(
        el('div', {className: 'thermohead'}, el('h3', {textContent: name}), el('span', {textContent: action})),
        body,
        el('div', {className: 'thermofoot'}, el('span', {}, el('b', {textContent: show(humidityId)}), 'Humidity'),
          el('span', {}, el('b', {textContent: range(history_(tempId)) || '–'}), 'Today')),
        art);
    };
    draw();
    return holder;
  };

  const info_ = await (await fetch('img/plan_house.json')).json();
  const map = el('div', {className: 'tempmap'});
  const root = svg('svg', {viewBox: '140 205 1110 915'});
  map.append(root);
  svg('image', {href: 'img/plan_house.png', x: info_.x0, y: info_.y0, width: info_.w, height: info_.h, preserveAspectRatio: 'none'}, root);
  const rooms = CONFIG.roomTemps.filter(r => !isNaN(S(r[1]).state));
  let only = null;
  const chart = el('div');
  const drawChart = () => chart.replaceChildren(lineChart(only ? `${only[0]}, 24 hours` : 'Every Room, 24 hours',
    (only ? [only, ['Outside', gw('outdoor_temperature')]] : rooms).map(r => ({name: r[0], points: history_(r[1])})), '°F', {height: 150}));
  for (const r of rooms) {
    const [name, id, x, y] = r, value = +S(id).state, color = tempColor(value);
    const glow = svg('radialGradient', {id: 'glow-' + x + '-' + y}, root);
    svg('stop', {offset: 0, 'stop-color': color, 'stop-opacity': 0.75}, glow);
    svg('stop', {offset: 1, 'stop-color': color, 'stop-opacity': 0}, glow);
    svg('circle', {cx: x, cy: y, r: 150, fill: `url(#glow-${x}-${y})`, 'pointer-events': 'none'}, root);
    const g = svg('g', {class: 'temp'}, root);
    const humId = r[4] || id.replace(/_current_temperature$/, '_current_humidity').replace(/_air_temperature$/, '_humidity').replace(/_temperature$/, '_humidity'), hum = +S(humId).state;       // the room's own humidity sensor: named in Setup, else the matching sensor of the same device
    const withHum = S(humId).state != null && !isNaN(hum) && humId !== id;
    svg('rect', {x: x - 68, y: y - (withHum ? 50 : 36), width: 136, height: withHum ? 100 : 72, rx: 18, stroke: color}, g);
    svg('text', {x, y: y + (withHum ? -10 : 4), class: 'v'}, g).textContent = round(value) + '°';
    svg('text', {x, y: y + (withHum ? 14 : 26), class: 'n'}, g).textContent = name;
    if (withHum) svg('text', {x, y: y + 38, class: 'h'}, g).textContent = '💧 ' + round(hum) + '%';
    g.onclick = () => { only = only === r ? null : r; drawChart(); };
  }
  drawChart();
  const sorted = [...rooms].sort((a, b) => +S(a[1]).state - +S(b[1]).state);
  const summary = sorted.length ? `Coolest: ${sorted[0][0]} ${round(S(sorted[0][1]).state)}° · Warmest: ${sorted.at(-1)[0]} ${round(S(sorted.at(-1)[1]).state)}°` : '';
  page.replaceChildren(el('div', {className: 'climatepage'}, ...CONFIG.climates.map(thermostat), outsideStrip(),
    box('around', el('div', {className: 'thermohead'}, el('h3', {textContent: 'Around the House'}), el('small', {textContent: summary})), map, chart)));
}

// ---------------- media: pick a device, get its screen, remote and apps ----------------
const APPS = [[/youtube/i, '▶️', '#e0312f'], [/netflix/i, '🎬', '#b20710'], [/plex/i, '🍿', '#cc8a00'], [/prime|amazon/i, '📦', '#1593d6'], [/disney/i, '✨', '#1b3f9c'],
  [/hulu/i, '📗', '#12a05c'], [/spotify|music|pandora|tidal/i, '🎵', '#17913f'], [/game|xbox|play|steam/i, '🎮', '#6a3fc4'], [/hdmi|video|comp|av/i, '🔌', '#39506f'],
  [/^tv$|antenna|live|channel/i, '📺', '#2f6f8f'], [/dvd|bd|blu/i, '💿', '#5a5f70'], [/phono|cd|tuner|fm|am|radio/i, '📻', '#8a5a2b'], [/strm|net|bluetooth|usb/i, '📡', '#2b6a8a']];
// app logos, drawn small as pictures (the box gives only a name and a package): known services get their mark, anything else a colored letter tile
const appLogo = (inner, bg) => `<svg class="applogo" viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill="${bg}"/>${inner}</svg>`;
// brand marks: the official artwork from the Simple Icons set (CC0, simpleicons.org), 24x24 paths in each brand's color on a dark tile; apps without one get a colored letter tile
const BRAND = {
  emby: ['#52B54B', 'M11.041 0c-.007 0-1.456 1.43-3.219 3.176L4.615 6.352l.512.513.512.512-2.819 2.791L0 12.961l1.83 1.848c1.006 1.016 2.438 2.46 3.182 3.209l1.351 1.359.508-.496c.28-.273.515-.498.524-.498.008 0 1.266 1.264 2.794 2.808L12.97 24l.187-.182c.23-.225 5.007-4.95 5.717-5.656l.52-.516-.502-.513c-.276-.282-.5-.52-.496-.53.003-.009 1.264-1.26 2.802-2.783 1.538-1.522 2.8-2.776 2.803-2.785.005-.012-3.617-3.684-6.107-6.193L17.65 4.6l-.505.505c-.279.278-.517.501-.53.497-.013-.005-1.27-1.267-2.793-2.805A449.655 449.655 0 0011.041 0zM9.223 7.367c.091.038 7.951 4.608 7.957 4.627.003.013-1.781 1.056-3.965 2.32a999.898 999.898 0 01-3.996 2.307c-.019.006-.026-1.266-.026-4.629 0-3.7.007-4.634.03-4.625Z'],
  paramountplus: ['#0064FF', 'M16.347 21.373c.057-.084.151-.314-.025-.74l-.53-1.428c-.073-.182.084-.293.19-.173 0 0 1.004 1.157 1.264 1.64l.495.822c.425.028 1.6.06 2.732.06a3.26 3.26 0 0 1-.316-.364c-1.93-2.392-3.154-3.724-3.166-3.737-.391-.426-.572-.508-.87-.643a4.82 4.82 0 0 1-.138-.065v.364c0 .047-.057.073-.086.022l-2.846-5.001a1.598 1.598 0 0 0-.508-.587l-.277-.194-1.354 3.123c.212 0 .354.216.27.409l-1.25 2.893h1.147c.443 0 .883.087 1.294.255l.302.125s-.913 1.878-.913 2.867c0 .181.028.362.075.534h2.104l-.096-.595s1.266.294 2.502.413M12 2.437c-6.627 0-12 5.373-12 12 0 2.669.873 5.133 2.346 7.126.503-.218.783-.542.983-.791l2.234-2.858a.467.467 0 0 1 .179-.138l.336-.146 3.674-4.659.534-.417 1.094-1.524a.482.482 0 0 1 .101-.102l.478-.347a.34.34 0 0 1 .398-.004l.578.407c.308.216.557.504.726.84l2.322 4.077c.051.09.09.129.182.174.454.227.732.268 1.33.913.277.304 1.495 1.666 3.203 3.784.236.318.538.588.963.783A11.948 11.948 0 0 0 24 14.437c0-6.627-5.373-12-12-12M3.236 15.1l-.778-.253-.48.662v-.818l-.778-.253.778-.253v-.818l.48.662.778-.253-.48.662Zm-.185 2.676-.252.778-.253-.778h-.818l.661-.481-.253-.777.663.48.66-.48-.252.777.662.481Zm.156-6.195.253.778-.661-.48-.663.48.253-.778-.66-.48h.817l.253-.778.252.777h.818Zm1.314-1.76L4.04 9.16l-.778.253.48-.661-.48-.663.778.254.48-.662v.818l.778.253-.777.252Zm2.045-2.862-.253.777-.252-.777h-.818l.662-.48-.253-.778.661.48.661-.48-.252.777.662.48Zm2.577-1.313-.48.661V5.49l-.779-.254.778-.253v-.817l.48.66.78-.253-.481.663.48.66zm3.265-.75.253.778-.661-.48-.662.48.252-.777-.66-.481h.818L12 3.637l.252.778h.818zm2.93.595v.816l-.481-.661-.777.252.48-.662-.48-.662.777.253.48-.66v.817l.779.252zm5.426 8.285.778.253.48-.662v.818l.778.253-.778.253v.818l-.48-.662-.778.253.48-.662zm-3.077-6.04-.253-.777h-.818l.662-.48-.253-.778.662.48.662-.48-.254.778.662.48h-.818zm1.792 2.086v-.818l-.777-.252.777-.253V7.68l.481.662.777-.254-.48.663.48.66-.777-.252zm1.469 1.278.253-.777.254.777h.816l-.66.481.252.778-.662-.48-.661.48.253-.778-.662-.48zm.506 6.676-.253.778-.253-.778h-.817l.662-.481-.253-.777.66.48.663-.48-.253.777.661.481zm-12.08-.615.76-1.588c.024-.048-.032-.108-.067-.067l-.664.668c-.313.329-.847 1.25-.95 1.421l-.808 1.335a.109.109 0 0 1 .1.162l-.739 1.238c-.18.309.145.523.189.452 1.157-1.868 1.832-1.719 1.832-1.719l.387-.897c.022-.047-.001-.1-.05-.12-.12-.05-.316-.27.01-.885z'],
  ubiquiti: ['#3FA9F5', 'M23.1627 0h-1.4882v1.4882h1.4882zm-5.2072 10.4226V7.4409l.0007.001h2.9755v2.9762h2.9756v.9433c0 1.0906-.0927 2.3827-.306 3.3973-.1194.5672-.3004 1.1308-.5127 1.672-.2175.5537-.468 1.0841-.7408 1.5595a11.6795 11.6795 0 0 1-1.2456 1.7762l-.0253.0294-.0417.0488c-.1148.1347-.2283.2679-.3531.398a11.7612 11.7612 0 0 1-.4494.4492c-1.9046 1.8343-4.3861 2.98-6.9808 3.243-.3122.032-.939.0652-1.2519.0652-.3139-.001-.9397-.0331-1.252-.0651-2.5946-.263-5.0761-1.4097-6.9806-3.243a11.75 11.75 0 0 1-.4495-.4494c-.131-.1356-.249-.2748-.3683-.4154l-.0006-.0004-.0512-.0603a11.6576 11.6576 0 0 1-1.2456-1.7762c-.2727-.4763-.5233-1.0058-.7408-1.5595-.2123-.5414-.3933-1.1048-.5128-1.6718C.1854 13.743.0927 12.452.0927 11.3616V.1864h5.9518v10.2362s0 .7847.0099 1.0415l.0022.0599v.0004c.0127.332.0247.6575.0594.9812.098.919.3014 1.7913.7203 2.5288.1213.213.2443.42.3915.616.8953 1.1939 2.2577 2.0901 3.9573 2.3398.2022.0294.6108.0552.8149.0552.204 0 .6125-.0258.8149-.0552 1.6996-.2497 3.062-1.146 3.9573-2.3398.148-.196.2701-.403.3914-.616.419-.7375.6224-1.6095.7204-2.5288.0346-.3243.047-.6503.0594-.9831l.0022-.0584c.0099-.2568.0099-1.0415.0099-1.0415zm.7427-8.19h2.2326v2.2319h2.9764v2.9764h-2.9764V4.4654h-2.2326V2.2328Z'],
  youtube: ['#FF0000', 'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z'],
  youtubemusic: ['#FF0000', 'M12 0C5.376 0 0 5.376 0 12s5.376 12 12 12 12-5.376 12-12S18.624 0 12 0zm0 19.104c-3.924 0-7.104-3.18-7.104-7.104S8.076 4.896 12 4.896s7.104 3.18 7.104 7.104-3.18 7.104-7.104 7.104zm0-13.332c-3.432 0-6.228 2.796-6.228 6.228S8.568 18.228 12 18.228s6.228-2.796 6.228-6.228S15.432 5.772 12 5.772zM9.684 15.54V8.46L15.816 12l-6.132 3.54z'],
  netflix: ['#E50914', 'm5.398 0 8.348 23.602c2.346.059 4.856.398 4.856.398L10.113 0H5.398zm8.489 0v9.172l4.715 13.33V0h-4.715zM5.398 1.5V24c1.873-.225 2.81-.312 4.715-.398V14.83L5.398 1.5z'],
  plex: ['#EBAF00', 'M3.987 8.409c-.96 0-1.587.28-2.12.933v-.72H0v8.88s.038.018.127.037c.138.03.821.187 1.331-.249.441-.377.542-.814.542-1.318v-1.283c.533.573 1.147.813 2 .813 1.84 0 3.253-1.493 3.253-3.48 0-2.12-1.36-3.613-3.266-3.613Zm16.748 5.595.406.591c.391.614.894.906 1.492.908.621-.012 1.064-.562 1.226-.755 0 0-.307-.27-.686-.72-.517-.614-1.214-1.755-1.24-1.803l-1.198 1.779Zm-3.205-1.955c0-2.08-1.52-3.64-3.52-3.64s-3.467 1.587-3.467 3.573a3.48 3.48 0 0 0 3.507 3.52c1.413 0 2.626-.84 3.253-2.293h-2.04l-.093.093c-.427.4-.72.533-1.227.533-.787 0-1.373-.506-1.453-1.266h4.986c.04-.214.054-.307.054-.52Zm-7.671-.219c0 .769.11 1.701.868 2.722l.056.069c-.306.526-.742.88-1.248.88-.399 0-.814-.211-1.138-.579a2.177 2.177 0 0 1-.538-1.441V6.409H9.86l-.001 5.421Zm9.283 3.46h-2.39l2.247-3.332-2.247-3.335h2.39l2.248 3.335-2.248 3.332Zm1.593-1.286Zm-17.162-.342c-.933 0-1.68-.773-1.68-1.72s.76-1.666 1.68-1.666c.92 0 1.68.733 1.68 1.68 0 .946-.733 1.706-1.68 1.706Zm18.361-1.974L24 8.622h-2.391l-.87 1.293 1.195 1.773Zm-9.404-.466c.16-.706.72-1.133 1.493-1.133.773 0 1.373.467 1.507 1.133h-3Z'],
  kodi: ['#17B2E7', 'M12.03.047c-.226 0-.452.107-.669.324-.922.922-1.842 1.845-2.763 2.768-.233.233-.455.48-.703.695-.31.267-.405.583-.399.988.02 1.399.008 2.799.008 4.198 0 1.453-.002 2.907 0 4.36 0 .11.002.223.03.327.087.337.303.393.546.15 1.31-1.31 2.618-2.622 3.928-3.933l4.449-4.453c.43-.431.43-.905 0-1.336L12.697.37c-.216-.217-.442-.324-.668-.324zm7.224 7.23c-.223 0-.445.104-.65.309L14.82 11.37c-.428.429-.427.895 0 1.322l3.76 3.766c.44.44.908.44 1.346.002 1.215-1.216 2.427-2.433 3.644-3.647.182-.18.353-.364.43-.615v-.33c-.077-.251-.246-.436-.428-.617-1.224-1.22-2.443-2.445-3.666-3.668-.205-.205-.429-.307-.652-.307zM4.18 7.611c-.086.014-.145.094-.207.157L.209 11.572c-.28.284-.278.677.004.96l2.043 2.046c.59.59 1.177 1.182 1.767 1.772.169.168.33.139.416-.084.044-.114.062-.242.063-.364.004-1.283.004-2.567.004-3.851h-.002V8.184c0-.085-.01-.169-.022-.252-.019-.135-.072-.258-.207-.309a.186.186 0 0 0-.095-.012zm7.908 6.838c-.224 0-.447.106-.656.315L7.66 18.537c-.433.434-.433.899.002 1.334 1.215 1.216 2.43 2.43 3.643 3.649.18.18.361.354.611.433h.33c.244-.069.423-.226.598-.402 1.222-1.23 2.45-2.453 3.676-3.68.43-.43.427-.905-.004-1.338l-3.772-3.773c-.208-.208-.432-.311-.656-.31z'],
  spotify: ['#1ED760', 'M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z'],
  steam: ['#FFFFFF', 'M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.5 1.009 2.455-.397.957-1.497 1.41-2.454 1.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273-.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.253 0-2.265-1.014-2.265-2.265z'],
  imdb: ['#F5C518', 'M22.3781 0H1.6218C.7411.0583.0587.7437.0018 1.5953l-.001 20.783c.0585.8761.7125 1.543 1.5559 1.6191A.337.337 0 0 0 1.6016 24h20.7971a.4579.4579 0 0 0 .0437-.002c.8727-.0768 1.5568-.8271 1.5568-1.7085V1.7098c0-.8914-.696-1.6416-1.584-1.7078A.3294.3294 0 0 0 22.3781 0zm0 .496a1.2144 1.2144 0 0 1 1.1252 1.2139v20.5797c0 .6377-.4875 1.1602-1.1045 1.2145H1.6016c-.5967-.0543-1.0645-.5297-1.1053-1.1258V1.6284C.5371 1.0185 1.0184.5364 1.6217.496h20.7564zM4.7954 8.2603v7.3636H2.8899V8.2603h1.9055zm6.5367 0v7.3636H9.6707v-4.9704l-.6711 4.9704H7.813l-.6986-4.8618-.0066 4.8618h-1.668V8.2603h2.468c.0748.4476.1492.9694.2307 1.5734l.2712 1.8713.4407-3.4447h2.4817zm2.9772 1.3289c.0742.0404.122.108.1417.2034.0279.0953.0345.3118.0345.6442v2.8548c0 .4881-.0345.7867-.0955.8954-.0609.1152-.2304.1695-.5018.1695V9.5211c.204 0 .3457.0205.4211.0681zm-.0211 6.0347c.4543 0 .8006-.0265 1.0245-.0742.2304-.0477.4204-.1357.5694-.2648.1556-.1218.2642-.298.3251-.5219.0611-.2238.1021-.6648.1021-1.3224v-2.5832c0-.6986-.0271-1.1668-.0742-1.4039-.041-.237-.1431-.4543-.3126-.6437-.1695-.1973-.4198-.3324-.7456-.421-.3191-.0808-.8542-.1285-1.7694-.1285h-1.4244v7.3636h2.3051zm5.14-1.7827c0 .3523-.0199.5762-.0544.6708-.033.0947-.1894.1424-.3046.1424-.1086 0-.19-.0477-.2238-.1351-.041-.0887-.0609-.2986-.0609-.6238v-1.9469c0-.3324.0199-.5423.0543-.6237.0338-.0808.1086-.122.2171-.122.1153 0 .2709.0412.3114.1425.041.0947.0609.2986.0609.6032v1.8926zm-2.4747-5.5809v7.3636h1.7157l.1152-.4675c.1556.1894.3251.3324.5152.4271.1828.0881.4608.1357.678.1357.3047 0 .5629-.0748.7802-.237.2165-.1562.3589-.3462.4198-.5628.0543-.2173.0887-.543.0887-.9841v-2.0675c0-.4409-.0139-.7324-.0344-.8681-.0199-.1357-.0742-.2781-.1695-.4204-.1021-.1425-.2437-.251-.4272-.3325-.1834-.0742-.3999-.1152-.6576-.1152-.2172 0-.4952.0477-.6846.1285-.1835.0887-.353.2238-.5086.4007V8.2603h-1.8309z'],
  googleplay: ['#34A853', 'M22.018 13.298l-3.919 2.218-3.515-3.493 3.543-3.521 3.891 2.202a1.49 1.49 0 0 1 0 2.594zM1.337.924a1.486 1.486 0 0 0-.112.568v21.017c0 .217.045.419.124.6l11.155-11.087L1.337.924zm12.207 10.065l3.258-3.238L3.45.195a1.466 1.466 0 0 0-.946-.179l11.04 10.973zm0 2.067l-11 10.933c.298.036.612-.016.906-.183l13.324-7.54-3.23-3.21z'],
  max: ['#3D6BFF', 'M1.769 0A1.77 1.77 0 0 0 0 1.769V22.23A1.77 1.77 0 0 0 1.769 24H22.23A1.77 1.77 0 0 0 24 22.231V1.77A1.77 1.77 0 0 0 22.231 0zm12.485 3.28a4.301 4.301 0 0 1 4.3 4.302 4.301 4.301 0 0 1-1.993 3.63 6.085 6.085 0 0 1 1.054 3.422 6.085 6.085 0 0 1-6.085 6.085 6.085 6.085 0 0 1-6.085-6.085 6.085 6.085 0 0 1 4.66-5.916 4.301 4.301 0 0 1-.152-1.136 4.301 4.301 0 0 1 4.301-4.301zm0 1.849a2.453 2.453 0 0 0-2.453 2.453 2.453 2.453 0 0 0 2.453 2.453 2.453 2.453 0 0 0 2.453-2.453 2.453 2.453 0 0 0-2.453-2.453zm-2.724 5.268a4.237 4.237 0 0 0-4.237 4.237 4.237 4.237 0 0 0 4.237 4.237 4.237 4.237 0 0 0 4.237-4.237 4.237 4.237 0 0 0-4.237-4.237zm.032 2.54a1.781 1.781 0 1 1 0 3.562 1.781 1.781 0 0 1 0-3.562Z'],
};
const brandLogo = k => appLogo(`<path transform="translate(8 8) scale(1.33)" fill="${BRAND[k][0]}" d="${BRAND[k][1]}"/>`, '#14181f');
const APP_LOGOS = [
  [/youtube.?music/i, () => brandLogo('youtubemusic')],
  [/youtube/i, () => brandLogo('youtube')],
  [/emby/i, () => brandLogo('emby')],
  [/netflix/i, () => brandLogo('netflix')],
  [/plex/i, () => brandLogo('plex')],
  [/kodi/i, () => brandLogo('kodi')],
  [/spotify/i, () => brandLogo('spotify')],
  [/paramount/i, () => brandLogo('paramountplus')],
  [/^max$|hbo/i, () => brandLogo('max')],
  [/steam/i, () => brandLogo('steam')],
  [/unifi|protect|ubiquiti/i, () => brandLogo('ubiquiti')],
  [/imdb/i, () => brandLogo('imdb')]];
const LETTER_COLORS = ['#2f6f8f', '#7a4fb0', '#b0653a', '#3a8a5a', '#a83a5a', '#4a62b8', '#8a7a2a'];
const appIconHtml = name => {
  const hit = APP_LOGOS.find(([t]) => t.test(name));
  if (hit) return hit[1]();
  const hue = LETTER_COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % LETTER_COLORS.length];
  return appLogo(`<text x="24" y="32" text-anchor="middle" font-size="24" font-weight="700" fill="#fff" font-family="sans-serif">${clean(name.trim()[0] || '?').toUpperCase()}</text>`, hue);
};
const appLook = name => APPS.find(([test]) => test.test(name)) || [null, '▫️', '#3a4254'];
const ART = {};
let mediaPick = (() => { try { return localStorage.getItem('house3d.mediaPick') || 'Living Room TV'; } catch { return 'Living Room TV'; } })();      // the device last used stays picked, even after a restart
const pickMedia = name => { mediaPick = name; try { localStorage.setItem('house3d.mediaPick', name); } catch {} };

// what a device looks like, drawn small, for when its screen is dark: a TV on its stand, or a streaming box (m.type: 'tv' or 'streamer'; guessed from the name when not set)
const deviceType = m => m.type || (/shield|stream|cast|roku|apple|fire|box/i.test(m.name) ? 'streamer' : 'tv');
function deviceArt(m) {
  if (deviceType(m) === 'streamer') return '<svg class="devart" viewBox="0 0 160 90"><defs><linearGradient id="sbx" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4150"/><stop offset="1" stop-color="#15181f"/></linearGradient></defs><rect x="22" y="34" width="116" height="26" rx="6" fill="url(#sbx)" stroke="#5a6478" stroke-width="1.5"/><rect x="30" y="44" width="30" height="3" rx="1.5" fill="#76b900"/><circle cx="124" cy="47" r="3" fill="#2a3040" stroke="#5a6478"/><ellipse cx="80" cy="68" rx="52" ry="4" fill="#0006"/></svg>';
  return '<svg class="devart" viewBox="0 0 160 90"><defs><linearGradient id="tvs" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b212c"/><stop offset=".55" stop-color="#0b0e14"/><stop offset="1" stop-color="#171c26"/></linearGradient></defs><rect x="14" y="8" width="132" height="64" rx="4" fill="#07090d" stroke="#5a6478" stroke-width="2"/><rect x="18" y="12" width="124" height="56" rx="2" fill="url(#tvs)"/><path d="M18 12h46l-30 56H18z" fill="#fff" opacity=".04"/><rect x="72" y="72" width="16" height="8" fill="#3a4150"/><rect x="48" y="80" width="64" height="4" rx="2" fill="#4a5366"/></svg>';
}
function screenArt(m) {
  const id = player(m), s = S(id), on = isOn(id);
  const src = playingSource(id), p = src === id ? s : {...s, ...S(src)}, picture = on && !m.zones && p.entity_picture;
  const playing = p.media_title || appName(s) || s.source;
  const art = el('div', {className: 'screen' + (on ? ' on' : '') + (m.zones ? ' receiver' : '') + (picture ? ' hasart' : '')});
  if (picture) art.style.backgroundImage = `url(${JSON.stringify(picture)})`;
  art.style.setProperty('--c', on ? appLook(playing || '')[2] : '#232936');
  if (m.zones) art.innerHTML = `<div class="lcd"><b>${on ? clean(String(s.source || 'On').split(' ···')[0]) : 'STANDBY'}</b><span>${on ? clean(String(s.sound_mode || '').split(' ···')[0]) + ' · VOL ' + round((s.volume_level ?? 0.3) * 100) : ''}</span></div><i class="knob3"></i>`;
  else if (on) art.innerHTML = `<div><b>${clean(playing || 'On')}</b><span>${pretty(s.state)}</span></div>`;
  else art.innerHTML = `${deviceArt(m)}<small class="offnote">${s.state === 'unavailable' ? 'Not responding' : 'Off'}</small>`;       // off: a drawing of the device itself, not a blank screen
  return art;
}

function mediaPage(page) {
  let find = '', loading = false;
  const draw = () => {
    const m = CONFIG.media.find(x => x.name === mediaPick) || CONFIG.media[0], id = player(m), s = S(id), on = isOn(id);
    const strip = el('div', {className: 'devices'}, ...CONFIG.media.map(d => el('button', {className: d === m ? 'sel' : '', onclick: () => { pickMedia(d.name); find = ''; draw(); }},
      screenArt(d), el('b', {textContent: d.name}), el('small', {textContent: `${d.where} · ${isOn(player(d)) ? 'On' : S(player(d)).state === 'unavailable' ? 'Unavailable' : 'Off'}`}))));
    const sent = el('small', {textContent: s.state === 'unavailable' ? 'Not responding right now (probably off).' : ''});
    const key = remoteKey(id, sent);
    const power_ = button('⏻  ' + (on ? 'Turn Off' : 'Turn On'), () => { put(id, {state: on ? 'off' : 'on'}); draw(); }, on, 'powerbig');
    const virtual = useVirtual();
    const left = box('now', screenArt(m), power_, nowPlaying(id, true), el('span', {textContent: 'Volume'}), volume(id), sent);
    const middle = virtual ? box('remote popbody', remoteSwitch(draw)) : box('remote popbody', remoteSwitch(draw),
      ...(m.remote ? [el('div', {className: 'ring'}, key('▲', 'Up', 'up'), key('◀', 'Left', 'left'), key('OK', 'Select', 'ok'), key('▶', 'Right', 'right'), key('▼', 'Down', 'down')),
        row(key('↩ Back', 'Back'), key('⌂ Home', 'Home'), key('☰ Menu', 'Menu'))] : []),
      row(key('⏮', 'Previous'), key('⏪', 'Rewind'), key('⏯', 'Play / Pause'), key('⏩', 'Fast Forward'), key('⏭', 'Next')));
    if (virtual) { const inner = el('div', {className: 'vwrap'}); virtualRemote(inner, m, draw); inner.querySelector('.nowplaying')?.remove(); inner.querySelector('.remotetop')?.remove(); middle.append(inner); }
    if (m.zones) {
      for (const [i, zone] of m.zones.entries()) {
        const zon = isOn(zone);
        middle.append(row(el('span', {textContent: `Zone ${i + 2}`}), button('On', () => { put(zone, {state: 'on'}); draw(); }, zon), button('Off', () => { put(zone, {state: 'off'}); draw(); }, !zon)));
        if (zon) middle.append(volume(zone));
      }
      if (s.sound_mode_list) middle.append(el('span', {textContent: 'Sound'}), el('div', {className: 'sources'},
        ...s.sound_mode_list.map(v => button(v.split(' ···')[0], () => { put(id, {sound_mode: v}); draw(); }, v === s.sound_mode))));
    }
    const apps = el('div', {className: 'apps'});
    const list = s.source_list || [];
    const launch = list.length ? [] : (CONFIG.mediaApps?.[m.name] || []);          // no input list: the apps set up in Setup > Media are opened by their package name
    const entries = list.length ? list.map(v => [v, v]) : launch.map(([name, pkg]) => [name, pkg]);
    const fill = () => apps.replaceChildren(...entries.filter(([v]) => v.toLowerCase().includes(find.toLowerCase())).slice(0, 60).map(([v, run]) => {
      const name = v.split(' ···')[0], [, icon, color] = appLook(name);
      const b = el('button', {className: list.length && v === s.source ? 'sel' : '', title: name, onclick: () => { if (!list.length && m.adb) { adbRun(m.adb, adbLaunchCommand(run)); sent.textContent = 'Opening ' + name; } else put(id, list.length ? {source: run, state: 'on'} : {play_app: run, state: 'on'}); draw(); }},
        list.length ? el('i', {textContent: icon}) : el('i', {className: 'logo', innerHTML: appIconHtml(name)}), el('span', {textContent: name}));
      b.style.setProperty('--c', color);
      return b;
    }));
    fill();
    const search = el('input', {placeholder: `Search ${entries.length} inputs and apps`, value: find});
    search.oninput = () => { find = search.value; fill(); };
    const load = m.adb ? button(loading ? 'Reading Installed Apps…' : '⟳ Load Installed Apps', async () => {
      loading = true; draw();
      try {
        const found = adbPackages(await adbRun(m.adb, 'pm list packages -3')), old = new Map((CONFIG.mediaApps?.[m.name] || []).map(([n, p]) => [p, n]));       // names already chosen stay
        if (found.length) setConfig('mediaApps', {...(CONFIG.mediaApps || {}), [m.name]: found.map(p => [old.get(p) || adbAppName(p), p]).sort((a, b) => a[0].localeCompare(b[0]))});
        else sent.textContent = 'The box gave no list. Is Network debugging on, and is the entity right?';
      } catch (e) { sent.textContent = 'Could not read the apps: ' + (e.message || e); }
      loading = false; draw();
    }) : null;
    const right = box('applist', el('h3', {textContent: 'Inputs and Apps'}), load, entries.length > 12 ? search : null,
      entries.length ? apps : el('p', {textContent: 'This device does not offer a list. Use the remote, or in Setup > Media give it an Android Debug Bridge entity and load its apps.'}));
    page.replaceChildren(el('div', {className: 'mediapage'}, strip, el('div', {className: 'mediamain'}, left, middle, right)));
  };
  draw();
}

// ---------------- who is home ----------------
const whereText = p => p.state === 'home' ? 'Home' : p.state === 'not_home' ? 'Away' : p.state === 'unknown' ? 'Unknown' : p.state;
const isHome = p => p.state === 'home';
