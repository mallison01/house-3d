// Live video for a camera, started the moment its picture opens. Home Assistant is asked for a WebRTC stream (what its own camera view uses, and
// what go2rtc serves); if that does not connect in a few seconds the older motion-picture stream is tried, and if that fails too the still picture
// stays with a plain note. The still picture is on screen the whole time, so the box is never empty. Outside Home Assistant (the mock) it is just the still.

// one WebRTC session for a camera into a <video>; resolves when the first picture is playing, rejects on any failure. stop() ends it.
function webrtcSession(camId, video) {
  const entity = 'camera.' + camId, conn = HA.hass.connection;
  let pc, unsub, closed = false, sessionId = '', queued = [];
  const stop = () => {
    closed = true;
    try { unsub?.(); } catch {}
    try { pc?.close(); } catch {}
    video.srcObject = null;
  };
  const started = (async () => {
    const cfg = await haWS({type: 'camera/webrtc/get_client_config', entity_id: entity}).catch(() => ({}));
    pc = new RTCPeerConnection(cfg.configuration || {});
    const stream = new MediaStream();
    pc.ontrack = e => { stream.addTrack(e.track); video.srcObject = stream; video.play().catch(() => {}); };
    pc.addTransceiver('video', {direction: 'recvonly'});
    pc.addTransceiver('audio', {direction: 'recvonly'});
    pc.createDataChannel(cfg.dataChannel || 'dataChannel');
    const sendCandidate = c => haWS({type: 'camera/webrtc/candidate', entity_id: entity, session_id: sessionId, candidate: c}).catch(() => {});
    pc.onicecandidate = e => { if (!e.candidate) return; const c = e.candidate.toJSON(); sessionId ? sendCandidate(c) : queued.push(c); };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await new Promise((resolve, reject) => {
      video.addEventListener('playing', resolve, {once: true});
      conn.subscribeMessage(msg => {
        if (closed) return;
        if (msg.type === 'session') { sessionId = msg.session_id; queued.splice(0).forEach(sendCandidate); }
        else if (msg.type === 'answer') pc.setRemoteDescription({type: 'answer', sdp: msg.answer}).catch(reject);
        else if (msg.type === 'candidate') pc.addIceCandidate(msg.candidate).catch(() => {});
        else if (msg.type === 'error') reject(new Error(msg.message || msg.code || 'The camera would not start a stream'));
      }, {type: 'camera/webrtc/offer', entity_id: entity, offer: offer.sdp}).then(u => { unsub = u; if (closed) u(); }, reject);
      pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') reject(new Error('The connection failed')); };
    });
  })();
  return {started, stop};
}

// ---- the preferred way: go2rtc's own low-delay stream (fragmented mp4 over a websocket), relayed by Home Assistant (video.py) ----
// It rides the same secure connection as the page, so it needs no WebRTC path between the screen and the server and works on any device that has Media Source.
let videoNames = null;
const signed = async path => (await haWS({type: 'auth/sign_path', path, expires: 300})).path;
async function videoStreams() {                                  // the stream names go2rtc knows; asked once a minute at most
  if (videoNames && Date.now() - videoNames.at < 60000) return videoNames.list;
  const res = await fetch(await signed('/api/house_3d/video/api/streams'));
  if (!res.ok) throw new Error('No video server');
  videoNames = {at: Date.now(), list: await res.json()};
  return videoNames.list;
}
const streamKey = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(rtsp|camera)$/, '');          // case, underscores and a trailing rtsp/camera do not matter
function mseSession(camId, video) {
  const MS = window.ManagedMediaSource || window.MediaSource;
  let ws, ms, sb, closed = false, queue = [];
  const stop = () => { closed = true; try { ws?.close(); } catch {} try { video.removeAttribute('src'); video.load(); } catch {} };
  const started = (async () => {
    if (!MS) throw new Error('This screen cannot play live video this way');
    const names = await videoStreams();
    const key = streamKey(CONFIG.cameraStreams?.[camId] || camId), name = names.find(n => streamKey(n) === key) || names.find(n => streamKey(n) === streamKey(camId));
    if (!name) throw new Error('The video server has no stream for this camera');
    const path = await signed('/api/house_3d/video/api/ws?src=' + encodeURIComponent(name));
    ms = new MS();
    if (window.ManagedMediaSource) video.disableRemotePlayback = true;
    video.src = URL.createObjectURL(ms);
    await new Promise(r => ms.addEventListener('sourceopen', r, {once: true}));
    ws = new WebSocket(location.origin.replace(/^http/, 'ws') + path);
    ws.binaryType = 'arraybuffer';
    const pump = () => {
      if (closed || !sb || sb.updating || !queue.length) return;
      try { sb.appendBuffer(queue.shift()); } catch { try { const b = video.buffered; if (b.length) sb.remove(0, Math.max(0, b.end(b.length - 1) - 4)); } catch {} }
    };
    await new Promise((resolve, reject) => {
      ws.onopen = () => {
        const codecs = ['avc1.640029', 'avc1.64002A', 'avc1.640033', 'hvc1.1.6.L153.B0', 'hev1.1.6.L153.B0', 'mp4a.40.2', 'mp4a.40.5', 'flac', 'opus'].filter(c => MS.isTypeSupported(`video/mp4; codecs="${c}"`));
        ws.send(JSON.stringify({type: 'mse', value: codecs.join(',')}));
      };
      ws.onerror = () => reject(new Error('The video connection failed'));
      ws.onclose = () => { if (!closed) reject(new Error('The video connection closed')); };
      ws.onmessage = ev => {
        if (typeof ev.data === 'string') {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'mse') {
            sb = ms.addSourceBuffer(msg.value); sb.mode = 'segments';
            sb.addEventListener('updateend', () => {
              const b = video.buffered;
              if (b.length) {                                     // stay at the live edge, and keep the buffer small
                const end = b.end(b.length - 1);
                if (end - video.currentTime > 2.5) video.currentTime = end - 0.4;
                if (end - b.start(0) > 20 && !sb.updating) try { sb.remove(0, end - 10); } catch {}
              }
              pump();
            });
          } else if (msg.type === 'error') reject(new Error(msg.value || 'The camera would not start a stream'));
        } else { queue.push(ev.data); pump(); }
      };
      video.addEventListener('playing', resolve, {once: true});
      video.play().catch(() => {});
      const nudge = setInterval(() => { if (closed) return clearInterval(nudge); if (video.paused) video.play().catch(() => {}); }, 1000);
    });
  })();
  return {started, stop};
}

// the nodes for a camera's popup: the picture (live when it can be), a note, and a button to switch between live and stills
function liveCamera(camId, name) {
  const still = el('img', {src: camUrl(camId), 'data-cam': camId, className: 'full', alt: name});
  const video = el('video', {className: 'full'});
  video.muted = true; video.autoplay = true; video.playsInline = true; video.hidden = true;
  video.onresize = () => { if (video.videoWidth && video.videoHeight) video.style.aspectRatio = video.videoWidth + ' / ' + video.videoHeight; };       // the window takes the camera's own shape, so a taller picture is not letterboxed
  const holder = el('div', {className: 'livecam'}, still, video);
  const stillsNote = HA ? 'Still picture, refreshed every 10 seconds.' : `Still picture from ${snap.taken}.`;
  const note = el('p', {textContent: stillsNote});
  let session = null, mode = 'still', watcher = 0;
  const toStills = text => {
    session?.stop(); session = null; mode = 'still';
    video.hidden = true; still.hidden = false; still.dataset.cam = camId; still.src = camUrl(camId);
    note.textContent = text || stillsNote; if (toggle) toggle.textContent = 'Watch Live';
  };
  const toStream = () => {                                   // the older motion-picture stream, when WebRTC will not connect
    mode = 'stream'; video.hidden = true; still.hidden = false; delete still.dataset.cam;
    still.src = camUrl(camId).replace('camera_proxy/', 'camera_proxy_stream/');
    still.onerror = () => { still.onerror = null; toStills('Live video would not start for this camera, so this is a still picture.'); };
    note.textContent = 'Live video (a few seconds behind).'; if (toggle) toggle.textContent = 'Back to Stills';
  };
  const goLive = () => {
    if (!HA) return;
    mode = 'live'; note.textContent = 'Starting live video…'; if (toggle) toggle.textContent = 'Back to Stills';
    const methods = [['relay', mseSession, 'Live video (relayed through Home Assistant).'], ['webrtc', typeof RTCPeerConnection === 'undefined' ? null : webrtcSession, 'Live video (WebRTC).']];
    const attempt = n => {                                    // each way in turn; the first to show a picture wins
      while (n < methods.length && !methods[n][1]) n++;
      if (n >= methods.length) return toStream();
      const [, make, text] = methods[n], mine = session = make(camId, video);
      const fail = () => { clearTimeout(timer); if (session !== mine) return; session = null; mine.stop(); attempt(n + 1); };
      const timer = setTimeout(fail, n === 0 ? 8000 : 10000);
      mine.started.then(() => {
        clearTimeout(timer);
        if (session !== mine) return;
        delete still.dataset.cam; still.hidden = true; video.hidden = false; note.textContent = text;
      }, fail);
    };
    attempt(0);
  };
  const toggle = HA ? button('Back to Stills', () => mode === 'still' ? goLive() : toStills()) : null;
  // end the stream when the popup is closed (the holder leaves the page)
  watcher = setInterval(() => { if (!holder.isConnected) { toStills(); clearInterval(watcher); } }, 1500);
  if (HA) setTimeout(goLive, 0);
  return [holder, note, ...(toggle ? [toggle] : [])];
}
