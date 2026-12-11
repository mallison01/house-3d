// A searchable picker for devices and entities, like the one in Home Assistant.
// picker({items, value, onpick, pinned, placeholder}) returns a button that looks like a drop-down; tapping it opens a search box and a list.
//   items: [{value, name, sub, icon, group}]   pinned: [{value, name, sub}] always listed first (Automatic, None, ...)
const pickerText = i => `${i.name} ${i.sub || ''} ${i.value} ${i.group || ''}`.toLowerCase();
const deviceItems = (devices, extra = d => '') => [...devices].sort((a, b) => nameOf(a).localeCompare(nameOf(b))).map(d =>
  ({value: d.id, name: nameOf(d), sub: `${d.area || 'No Area'} · ${pretty(d.kind)}${extra(d)}`, icon: ICONS[d.kind] || '•'}));
const ENTITY_ICONS = {light: '💡', switch: '🔌', fan: '🌀', cover: '🪟', climate: '🌡️', camera: '📷', media_player: '📺', lock: '🔒', binary_sensor: '🚪', sensor: '📈', vacuum: '🧹'};
const entityItems = domains => Object.keys(snap.states).filter(id => domains.includes(id.split('.')[0]) && !id.includes('_segment_'))
  .sort((a, b) => (S(a).friendly_name || a).localeCompare(S(b).friendly_name || b))
  .map(id => ({value: id, name: S(id).friendly_name || id, sub: id, icon: ENTITY_ICONS[id.split('.')[0]] || '•'}));

function picker({items, value = '', onpick, pinned = [], placeholder = 'Choose…'}) {
  const all = [...pinned, ...items];
  const text = v => { const i = all.find(x => x.value === v); return i ? i.name : (v ? v : placeholder); };
  const sub = v => all.find(x => x.value === v)?.sub || '';
  const btn = el('button', {type: 'button', className: 'pickbtn'}, el('span', {textContent: text(value)}), el('small', {textContent: sub(value)}));
  btn.set = v => { value = v; btn.firstChild.textContent = text(v); btn.lastChild.textContent = sub(v); };
  btn.onclick = () => {
    const old = document.querySelector('.pickpop'); if (old) { const mine = old._for === btn; old.remove(); if (mine) return; }
    const search = el('input', {type: 'search', placeholder: 'Search by name, room or entity', autofocus: true});
    const list = el('div', {className: 'picklist'});
    const box = el('div', {className: 'pickpop'}, search, list);
    box._for = btn;
    let shown = [], at = 0;
    const close = () => { box.remove(); removeEventListener('pointerdown', away, true); };
    const choose = i => { close(); btn.set(i.value); onpick(i.value, i); };
    const away = e => { if (!e.composedPath().includes(box) && !e.composedPath().includes(btn)) close(); };
    const draw = () => {
      const terms = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      const hit = [...pinned.filter(i => !terms.length || terms.every(t => pickerText(i).includes(t))), ...items.filter(i => terms.every(t => pickerText(i).includes(t)))];
      shown = hit.slice(0, 80); at = Math.min(at, Math.max(0, shown.length - 1));
      let last = null;
      list.replaceChildren(...shown.flatMap((i, n) => {
        const head = i.group && i.group !== last ? [el('div', {className: 'pickgroup', textContent: i.group})] : [];
        last = i.group || last;
        const row = el('button', {type: 'button', className: 'pickrow' + (n === at ? ' on' : '') + (i.value === value ? ' chosen' : '')}, fillIcon(el('i', {className: 'ic'}), i.icon || ''),
          el('span', {textContent: i.name}), el('small', {textContent: i.sub || ''}));
        row.onclick = () => choose(i);
        return [...head, row];
      }), ...(hit.length > shown.length ? [el('small', {className: 'pickmore', textContent: `${hit.length - shown.length} more, keep typing to narrow it down`})] : []),
        ...(hit.length ? [] : [el('small', {className: 'pickmore', textContent: 'Nothing matches'})]));
    };
    search.oninput = () => { at = 0; draw(); };
    search.onkeydown = e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      else if (e.key === 'Enter' && shown[at]) choose(shown[at]);
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, Math.min(shown.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); draw(); list.querySelector('.on')?.scrollIntoView({block: 'nearest'}); }
    };
    // inside the open card when there is one, so tapping the list does not close the card
    (btn.closest('.pop') || document.body).append(box);
    const r = btn.getBoundingClientRect(), below = innerHeight - r.bottom, up = below < 280 && r.top > below;
    box.style.left = Math.max(8, Math.min(r.left, innerWidth - 340)) + 'px';
    box.style.width = Math.min(332, innerWidth - 16) + 'px';
    if (up) { box.style.bottom = innerHeight - r.top + 4 + 'px'; box.style.maxHeight = r.top - 12 + 'px'; } else { box.style.top = r.bottom + 4 + 'px'; box.style.maxHeight = below - 12 + 'px'; }
    addEventListener('pointerdown', away, true);
    draw(); search.focus();
  };
  return btn;
}
