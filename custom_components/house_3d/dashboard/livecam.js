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

// the nodes for a camera's popup: the picture (live when it can be), a note, and a button to switch between live and stills
function liveCamera(camId, name) {
  const still = el('img', {src: camUrl(camId), 'data-cam': camId, className: 'full', alt: name});
  const video = el('video', {className: 'full'});
  video.muted = true; video.autoplay = true; video.playsInline = true; video.hidden = true;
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
    if (typeof RTCPeerConnection === 'undefined') return toStream();
    const mine = session = webrtcSession(camId, video);
    const timer = setTimeout(() => mine.stop() || (session === mine && fail()), 10000);
    const fail = () => { if (session !== mine) return; session = null; mine.stop(); toStream(); };
    mine.started.then(() => {
      clearTimeout(timer);
      if (session !== mine) return;
      delete still.dataset.cam; still.hidden = true; video.hidden = false; note.textContent = 'Live video.';
    }, () => { clearTimeout(timer); fail(); });
  };
  const toggle = HA ? button('Back to Stills', () => mode === 'still' ? goLive() : toStills()) : null;
  // end the stream when the popup is closed (the holder leaves the page)
  watcher = setInterval(() => { if (!holder.isConnected) { toStills(); clearInterval(watcher); } }, 1500);
  if (HA) setTimeout(goLive, 0);
  return [holder, note, ...(toggle ? [toggle] : [])];
}
