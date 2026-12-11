// Setup > Backup and Restore: a whole-setup backup (layout, device list, PINs, pictures and models) kept in Home Assistant.
// Made by hand, once a day (switchable), and automatically just before the first start after an update. Download one to keep it
// elsewhere, or upload one (from a test Home Assistant, say) and restore it to move a tested setup to the live one.
const backupApi = {
  list: () => haWS({type: 'house_3d/backup_list'}),
  create: label => haWS({type: 'house_3d/backup_create', label}),
  restore: name => haWS({type: 'house_3d/backup_restore', name}),
  del: name => haWS({type: 'house_3d/backup_delete', name}),
  download: async (name, progress = () => {}) => {
    const parts = []; let offset = 0;
    for (;;) {
      const r = await haWS({type: 'house_3d/backup_read', name, offset}), bin = Uint8Array.from(atob(r.data), c => c.charCodeAt(0));
      parts.push(bin); offset += bin.length; progress(Math.min(1, offset / (r.size || 1)));
      if (r.done || !bin.length) break;
    }
    const a = el('a', {href: URL.createObjectURL(new Blob(parts, {type: 'application/zip'})), download: name});
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  },
  upload: async (file, progress = () => {}) => {
    const bytes = new Uint8Array(await file.arrayBuffer()), CHUNK = 450000;
    const stem = file.name.replace(/\.zip$/i, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'backup';
    const pad = n => String(n).padStart(2, '0'), d = new Date();
    const name = `house3d-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-upload-${stem}.zip`;
    for (let at = 0; at === 0 || at < bytes.length; at += CHUNK) {
      const part = bytes.subarray(at, at + CHUNK); let text = '';
      for (let i = 0; i < part.length; i += 8000) text += String.fromCharCode(...part.subarray(i, i + 8000));
      await haWS({type: 'house_3d/backup_put', name, offset: at, data: btoa(text), done: at + CHUNK >= bytes.length});
      progress(Math.min(1, (at + CHUNK) / bytes.length));
    }
    return name;
  },
};
const backupReasons = {manual: 'Made by Hand', daily: 'Daily', update: 'Before an Update', upload: 'Uploaded'};
const backupWhat = b => { const m = /^house3d-\d{8}-\d{6}-([a-z]+)/.exec(b.name); return backupReasons[b.reason] || backupReasons[m?.[1]] || 'Backup'; };
const backupSize = n => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1000)) + ' KB';

function fullBackupNodes(redraw) {
  if (!HA) return [el('small', {textContent: 'Full backups are made inside Home Assistant (this preview has no Home Assistant). The settings file below works anywhere.'})];
  const box = el('div', {className: 'backuplist'}, el('small', {textContent: 'Loading…'}));
  const after = async text => { note(text); await load(); };
  const load = async () => {
    let info;
    try { info = await backupApi.list(); } catch (e) { box.replaceChildren(el('small', {textContent: e?.code === 'unauthorized' ? 'Only a Home Assistant administrator can use backups.' : 'Backups could not be listed.'})); return; }
    const label = el('input', {maxLength: 40, placeholder: 'Name (Optional)'});
    const file = el('input', {type: 'file', accept: '.zip'});
    file.onchange = async () => { if (!file.files[0]) return; try { note('Uploading…'); await backupApi.upload(file.files[0], p => note(`Uploading ${Math.round(p * 100)}%`)); await after('Uploaded. Find it in the list and tap Restore.'); } catch (e) { note(e?.message || 'That file is not a House 3D backup'); } };
    box.replaceChildren(
      el('small', {textContent: `House 3D ${info.version}. A backup holds your layout, devices, PINs, pictures and models. One is taken automatically before the first start after every update${info.daily ? ' and once a day' : ''}; ${info.keep} automatic ones are kept, the ones you make by hand are never removed. Home Assistant's own backups also include these files.`}),
      el('div', {className: 'srow'}, label, button('Back Up Now', async () => { try { await backupApi.create(label.value.trim()); await after('Backup made'); } catch { note('The backup could not be made'); } }, true)),
      ...info.backups.map(b => el('div', {className: 'sitem backuprow'},
        el('b', {textContent: new Date(b.time * 1000).toLocaleString()}),
        el('small', {textContent: `${backupWhat(b)}${b.label ? ' · ' + b.label : ''} · ${b.devices} devices · ${b.files} ${b.files === 1 ? 'file' : 'files'} · ${backupSize(b.size)}${b.version ? ' · v' + b.version : ''}`}),
        careful('Restore', async () => {
          try { note('Restoring…'); const r = await backupApi.restore(b.name); note(`Restored ${r.devices} devices. Reloading…`); setTimeout(() => { try { window.parent.location.reload(); } catch { location.reload(); } }, 800); }
          catch (e) { note(e?.message || 'The restore failed'); }
        }),
        button('Download', async () => { try { note('Downloading…'); await backupApi.download(b.name, p => note(`Downloading ${Math.round(p * 100)}%`)); note('Downloaded'); } catch { note('The download failed'); } }),
        careful('Delete', async () => { try { await backupApi.del(b.name); await after('Deleted'); } catch { note('Could not delete'); } }))),
      info.backups.length ? el('span') : el('small', {textContent: 'No backups yet.'}),
      field('Restore From a Backup File', file, 'Choose a backup downloaded from another House 3D (a test Home Assistant, say). It is added to the list above; tap Restore on it. The setup it replaces is backed up first.'),
      field('Daily Backup', choice([[true, 'On'], [false, 'Off']], info.daily, v => { setConfig('backupDaily', v); load(); })),
      field('Automatic Backups Kept', textBox(info.keep, v => { setConfig('backupKeep', Math.max(1, Math.min(60, Math.round(+v) || 10))); }, 'number')),
    );
  };
  load();
  return [box];
}
