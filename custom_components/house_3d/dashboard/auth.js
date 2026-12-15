// Who is using the screen, and the PINs. Edit is for Home Assistant administrators only; the garage door asks
// for a PIN. In this mockup the PINs are kept (scrambled) by serve.py on this PC.
// Edit and Setup live only in the separate House 3D Admin page (an administrator-only sidebar item, address ?admin). The everyday House 3D page never shows them,
// even to an administrator. Outside Home Assistant (this PC's mockup) the admin tools stay on unless the address says ?admin=0.
const adminPage = () => {
  const q = new URLSearchParams(location.search), f = q.get('admin'); let up = '';
  try { up = window.parent.location.pathname + window.parent.location.search; } catch { }      // the address of the Home Assistant page around this one
  if (f === '0' && !/house-3d-admin|[?&]admin(&|=1|$)/.test(up)) return false;
  return f !== null || !window.parent?.__house3d || /house-3d-admin|[?&]admin(&|=1|$)/.test(up);
};
const viewer = () => {
  const users = snap.users || [], as = new URLSearchParams(location.search).get('as');
  const u = users.find(u => u.name === as) || users.find(u => u.admin) || {name: 'Nobody', admin: false};
  return {...u, admin: !!u.admin && adminPage()};
};
const people_ = async () => (await fetch('pins')).json();

// a number pad; check(pin) answers with a message to show, or null when the PIN is accepted
function pinPad(title, check) {
  return new Promise(resolve => {
    let pin = '';
    const dots = el('div', {className: 'pindots'}), note = el('small');
    const paint = () => dots.textContent = pin ? '●'.repeat(pin.length) : 'Enter PIN';
    const back = sheet(title, el('div', {className: 'pinpad'}, dots, note,
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => button(String(n), () => press(String(n)))),
      button('⌫', () => { pin = pin.slice(0, -1); paint(); }), button('0', () => press('0')),
      button('OK', async () => {
        if (pin.length < 4) return note.textContent = 'At least 4 digits.';
        const wrong = await check(pin);
        if (wrong === null) { back.remove(); resolve(pin); } else { note.textContent = wrong; pin = ''; paint(); }
      }, true)));
    back.classList.add('pin');
    const press = d => { if (pin.length < 8) pin += d; paint(); };
    back.addEventListener('click', e => { if (!back.isConnected || e.target === back) resolve(null); });
    paint();
  });
}
// asks for any person's PIN before doing something
async function withPin(title, action) {
  const list = await people_();
  if (!list.some(p => p.hasPin)) return void sheet(title, el('p', {textContent: 'No PIN has been set yet. An administrator sets them in Edit, under Users and PINs.'}));
  let who = null;
  const ok = await pinPad(title, async pin => {
    const r = await post('unlock', JSON.stringify({pin}));
    if (r.ok) { who = (await r.json()).name; return null; }
    return r.status === 429 ? 'Too many wrong tries. Wait a minute.' : 'Wrong PIN.';
  });
  if (ok) action(who);
}

function usersPanel() {
  const holder = el('div', {className: 'arrange'});
  const draw = async () => {
    const saved = await people_(), ha = (snap.users || []).filter(u => u.name !== 'lr-kiosk');
    const names = [...ha.map(u => u.name), ...saved.map(p => p.name).filter(n => !ha.some(u => u.name === n))];
    const setPin = async name => {
      const first = await pinPad(`New PIN for ${name}`, () => null);
      if (!first) return;
      const again = await pinPad('Enter it again', async pin => pin === first ? null : 'Those do not match.');
      if (!again) return;
      const r = await post('pins', JSON.stringify({name, pin: again}));
      if (!r.ok) sheet('Not Saved', el('p', {textContent: r.status === 409 ? 'Someone else already uses that PIN. Pick another.' : 'The PIN could not be saved.'}));
      draw();
    };
    const extra = el('input', {placeholder: 'Add a person', maxLength: 40});
    holder.replaceChildren(...names.map(name => {
      const account = ha.find(u => u.name === name), has = saved.some(p => p.name === name && p.hasPin);
      return row(el('span', {textContent: `${name} · ${account ? (account.admin ? 'Admin' : 'User') : 'PIN only'}`}),
        button(has ? 'Change PIN' : 'Set PIN', () => setPin(name), has),
        has ? button('Remove', async () => { await post('pins', JSON.stringify({name, pin: null})); draw(); }) : null);
    }), row(extra, button('Set PIN', () => extra.value.trim() && setPin(extra.value.trim()))));
  };
  draw();
  return el('div', {}, holder,
    el('small', {textContent: 'Admin or User comes from Home Assistant. Any PIN here opens or closes the garage door.'}),
    el('small', {textContent: 'See the screen as:'}),
    row(...(snap.users || []).map(u => button(u.name, () => { location.search = '?tablet&as=' + encodeURIComponent(u.name); }, u.name === viewer().name))));
}
