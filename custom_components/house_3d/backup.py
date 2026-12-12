"""Backups for House 3D: your layout, device list, PIN hashes and uploaded pictures/models in one zip.

Zips live in <config>/house_3d_backups. They are made by hand (Setup > Backup and Restore), once a day, and just before the first start
after an update (HACS), so an update can always be undone. A zip can be downloaded, and uploaded on another Home Assistant to move a
tested setup to the live one."""
from __future__ import annotations

import base64
import io
import json
import re
import time
import zipfile
from pathlib import Path

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.helpers.event import async_track_time_interval
from datetime import timedelta

from .const import BACKUP_DIR, BACKUP_KEEP, DOMAIN, MEDIA_DIR, PICTURES_DIR

HERE = Path(__file__).parent
_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,100}\.zip$")
CHUNK = 450_000                       # bytes per websocket message (before base64)


try:                                  # read once when the module loads (never inside the event loop)
    _VERSION = json.loads((HERE / "manifest.json").read_text(encoding="utf-8")).get("version", "0")
except (OSError, ValueError):
    _VERSION = "0"


def _version() -> str:
    return _VERSION


def _folder(hass: HomeAssistant) -> Path:
    return Path(hass.config.path(BACKUP_DIR))


def _settings(data: dict) -> dict:
    cfg = (data.get("layout.json") or {}).get("config") or {}
    return {"keep": int(cfg.get("backupKeep", BACKUP_KEEP)), "daily": cfg.get("backupDaily", True) is not False}


def _make(hass: HomeAssistant, data: dict, reason: str, label: str) -> str:
    """Write one zip (runs in the executor). Returns its file name."""
    folder = _folder(hass)
    folder.mkdir(exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    clean = re.sub(r"[^A-Za-z0-9]+", "-", label).strip("-")[:30]
    name = f"house3d-{stamp}-{reason}{'-' + clean if clean else ''}.zip"
    media = Path(hass.config.path(MEDIA_DIR))
    manifest = {"app": DOMAIN, "version": _version(), "created": int(time.time()), "reason": reason, "label": label,
                "devices": len(data.get("devices.json") or []), "files": 0}
    buf = folder / (name + ".part")
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("store.json", json.dumps(data))
        if media.exists():
            for f in sorted(media.iterdir()):
                if f.is_file() and not f.name.endswith(".part"):
                    z.write(f, "media/" + f.name)
                    manifest["files"] += 1
        # everything the page would show from img/: the owner's own pictures over the bundled ones (a build with only placeholders adds none of its own)
        pics = Path(hass.config.path(PICTURES_DIR))
        bundled = HERE / "dashboard" / "img"
        own = {f.relative_to(pics).as_posix(): f for f in pics.rglob("*") if f.is_file()} if pics.exists() else {}
        if bundled.exists() and not (bundled / ".placeholder").exists():
            for f in bundled.rglob("*"):
                if f.is_file():
                    own.setdefault(f.relative_to(bundled).as_posix(), f)
        for rel, f in sorted(own.items()):
            z.write(f, "pictures/" + rel)
        manifest["pictures"] = len(own)
        z.writestr("manifest.json", json.dumps(manifest))
    buf.replace(folder / name)
    return name


def _prune(hass: HomeAssistant, keep: int) -> None:
    """Hand-made backups stay forever; the automatic ones keep only the newest `keep`."""
    auto = sorted((p for p in _folder(hass).glob("house3d-*.zip") if "-manual" not in p.name and "-upload" not in p.name), key=lambda p: p.stat().st_mtime, reverse=True)
    for old in auto[max(keep, 1):]:
        old.unlink(missing_ok=True)


def _info(p: Path) -> dict:
    out = {"name": p.name, "size": p.stat().st_size, "time": int(p.stat().st_mtime), "version": "", "reason": "", "label": "", "devices": 0, "files": 0}
    try:
        with zipfile.ZipFile(p) as z:
            out.update({k: v for k, v in json.loads(z.read("manifest.json")).items() if k in out})
    except (OSError, ValueError, KeyError, zipfile.BadZipFile):
        out["reason"] = "unreadable"
    return out


async def make_backup(hass: HomeAssistant, reason: str, label: str = "") -> str:
    state = hass.data[DOMAIN]
    name = await hass.async_add_executor_job(_make, hass, dict(state["data"]), reason, label)
    await hass.async_add_executor_job(_prune, hass, _settings(state["data"])["keep"])
    return name


def _restore(hass: HomeAssistant, name: str) -> dict:
    """Read a zip and return its store data; write its pictures/models into place (executor)."""
    path = _folder(hass) / name
    with zipfile.ZipFile(path) as z:
        manifest = json.loads(z.read("manifest.json"))
        if manifest.get("app") != DOMAIN:
            raise ValueError("That file is not a House 3D backup")
        data = json.loads(z.read("store.json"))
        media = Path(hass.config.path(MEDIA_DIR))
        media.mkdir(exist_ok=True)
        for member in z.namelist():
            if member.startswith("media/") and not member.endswith("/"):
                fname = Path(member).name
                if fname and ".." not in fname:
                    (media / fname).write_bytes(z.read(member))
        pics = Path(hass.config.path(PICTURES_DIR))
        for member in z.namelist():
            rel = member[len("pictures/"):] if member.startswith("pictures/") else ""
            parts = rel.split("/")
            if rel and not member.endswith("/") and all(p and p not in (".", "..") and "\\" not in p and ":" not in p for p in parts):
                target = pics.joinpath(*parts)
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(z.read(member))
    return data


async def async_startup(hass: HomeAssistant) -> None:
    """After an update (the version changed) take a backup first; then one a day if switched on."""
    state = hass.data[DOMAIN]
    data = state["data"]
    now, last = _version(), data.get("_version")
    if last != now:
        if data.get("layout.json") or data.get("devices.json"):
            await make_backup(hass, "update", f"{last or 'older'} to {now}")
        data["_version"] = now
        await state["store"].async_save(data)

    async def daily(_now=None):
        if _settings(state["data"])["daily"] and (state["data"].get("layout.json") or state["data"].get("devices.json")):
            await make_backup(hass, "daily")

    state["unsub_backup"] = async_track_time_interval(hass, daily, timedelta(days=1))


def async_shutdown(hass: HomeAssistant) -> None:
    unsub = (hass.data.get(DOMAIN) or {}).get("unsub_backup")
    if unsub:
        unsub()


def async_register(hass: HomeAssistant) -> None:
    for cmd in (ws_list, ws_create, ws_restore, ws_delete, ws_read, ws_put):
        websocket_api.async_register_command(hass, cmd)


def _path(hass: HomeAssistant, name: str):
    return _folder(hass) / name if _NAME.match(name) and ".." not in name else None


@websocket_api.websocket_command({vol.Required("type"): "house_3d/backup_list"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_list(hass, connection, msg):
    folder = _folder(hass)
    items = await hass.async_add_executor_job(lambda: [_info(p) for p in sorted(folder.glob("house3d-*.zip"), key=lambda p: p.stat().st_mtime, reverse=True)] if folder.exists() else [])
    connection.send_result(msg["id"], {"backups": items, "version": _version(), **_settings(hass.data[DOMAIN]["data"])})


@websocket_api.websocket_command({vol.Required("type"): "house_3d/backup_create", vol.Optional("label", default=""): vol.All(str, vol.Length(max=40))})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_create(hass, connection, msg):
    name = await make_backup(hass, "manual", msg["label"])
    connection.send_result(msg["id"], {"name": name})


@websocket_api.websocket_command({vol.Required("type"): "house_3d/backup_restore", vol.Required("name"): str})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_restore(hass, connection, msg):
    path = _path(hass, msg["name"])
    if path is None or not await hass.async_add_executor_job(path.exists):
        connection.send_error(msg["id"], "not_found", "That backup is not there")
        return
    state = hass.data[DOMAIN]
    await make_backup(hass, "manual", "before-restore")                               # the setup being replaced is kept first
    try:
        data = await hass.async_add_executor_job(_restore, hass, msg["name"])
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as err:
        connection.send_error(msg["id"], "bad_backup", f"That backup could not be read ({err})")
        return
    data["_version"] = _version()
    state["data"] = data
    await state["store"].async_save(data)
    connection.send_result(msg["id"], {"devices": len(data.get("devices.json") or [])})


@websocket_api.websocket_command({vol.Required("type"): "house_3d/backup_delete", vol.Required("name"): str})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_delete(hass, connection, msg):
    path = _path(hass, msg["name"])
    if path is None:
        connection.send_error(msg["id"], "bad_name", "Not a backup name")
        return
    await hass.async_add_executor_job(lambda: path.unlink(missing_ok=True))
    connection.send_result(msg["id"], {})


@websocket_api.websocket_command({vol.Required("type"): "house_3d/backup_read", vol.Required("name"): str, vol.Required("offset"): int})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_read(hass, connection, msg):
    """One piece of a backup for download (base64)."""
    path = _path(hass, msg["name"])
    if path is None:
        connection.send_error(msg["id"], "bad_name", "Not a backup name")
        return

    def read():
        with path.open("rb") as f:
            f.seek(msg["offset"])
            return f.read(CHUNK), path.stat().st_size
    chunk, size = await hass.async_add_executor_job(read)
    connection.send_result(msg["id"], {"data": base64.b64encode(chunk).decode(), "size": size, "done": msg["offset"] + len(chunk) >= size})


@websocket_api.websocket_command({vol.Required("type"): "house_3d/backup_put", vol.Required("name"): str, vol.Required("offset"): int, vol.Required("data"): str, vol.Optional("done", default=False): bool})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_put(hass, connection, msg):
    """One piece of an uploaded backup. The finished file is checked, then listed with the others."""
    name = msg["name"]                       # the page names it house3d-<time>-upload-<name>.zip once, so every piece lands in the same file
    path = _path(hass, name)
    if path is None or not name.startswith("house3d-") or "-upload" not in name:
        connection.send_error(msg["id"], "bad_name", "Not a backup name")
        return
    try:
        chunk = base64.b64decode(msg["data"], validate=True)
    except ValueError:
        connection.send_error(msg["id"], "bad_data", "That piece is not valid")
        return

    def write():
        _folder(hass).mkdir(exist_ok=True)
        temp = path.with_name(path.name + ".part")
        if msg["offset"] == 0:
            temp.write_bytes(b"")
        elif not temp.exists() or temp.stat().st_size != msg["offset"]:
            return "out_of_order"
        with temp.open("ab") as f:
            f.write(chunk)
        if msg["done"]:
            try:
                with zipfile.ZipFile(temp) as z:
                    if json.loads(z.read("manifest.json")).get("app") != DOMAIN:
                        raise ValueError
                    z.getinfo("store.json")
            except (OSError, ValueError, KeyError, zipfile.BadZipFile):
                temp.unlink(missing_ok=True)
                return "not_a_backup"
            temp.replace(path)
        return None
    problem = await hass.async_add_executor_job(write)
    if problem:
        connection.send_error(msg["id"], problem, "That file is not a House 3D backup" if problem == "not_a_backup" else "The upload could not continue (" + problem + ")")
        return
    connection.send_result(msg["id"], {"name": name})
