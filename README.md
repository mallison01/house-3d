# House 3D

A 3D-house dashboard for Home Assistant: tap lights, fans, shades, locks and cameras on a picture of your own house, with room views, climate, media, weather, energy, a map of your people, and an alerts engine (leaks, temperatures, doors, batteries, appliances, doorbell pop-up, smoker and 3D printer). Works on a wall tablet (kiosk), a phone and a PC browser, all inside Home Assistant with your normal login.

## Install (HACS)
1. HACS > three dots > Custom repositories > add `https://github.com/mallison01/house-3d` as an *Integration*.
2. Download **House 3D**, restart Home Assistant.
3. Settings > Devices & Services > Add Integration > **House 3D** (nothing to enter).
4. Open **House 3D** in the sidebar. The Setup page (bottom bar) walks you through the first run.

Your renders and models are your own and are never part of the repository: upload them in Setup > Your House Model.

## Kiosk / wall display
Open `/house-3d?kiosk` (or turn on *Wall Display* in Setup) to hide the Home Assistant sidebar. Fully Kiosk Browser stays logged in; point its start URL at that address.

## Alerts from automations
```yaml
action: house_3d.alert
data:
  id: water_heater
  title: Water Heater Leak
  message: Water detected at the water heater
  severity: critical        # info, warning, critical
  where: [banner, popup, sound]
  camera: camera.front_doorbell   # optional, shown in the pop-up
  auto_close_sec: 30
```
Use `clear: true` with the same `id` to remove it. Home Assistant persistent notifications also appear as banners.

## Backup and Restore
Setup > Backup and Restore keeps whole-setup backups (layout, devices, PINs, uploaded pictures and models) in `<config>/house_3d_backups`:
- one is made automatically before the first start after every update, and once a day (you can switch that off),
- **Back Up Now** makes one by hand (never removed),
- **Download** keeps a copy elsewhere, and **Restore From a Backup File** uploads one, so a setup tested on another Home Assistant moves to the live one,
- **Restore** puts a backup back and first backs up what it replaces.
On a fresh install, the first-run wizard's first step has the same upload box.

## Pictures and models
This repository carries no house. Upload your own plan pictures and `house.glb` in Setup > Your House Model; they are stored in `<config>/house_3d_media` and included in backups.
