"""House 3D: a 3D-house dashboard as a Home Assistant panel."""
from __future__ import annotations

import base64
import hashlib
import re
import json
import secrets
import time
from pathlib import Path

import voluptuous as vol

from homeassistant.components import panel_custom, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er
from homeassistant.helpers.storage import Store

from . import backup, pictures, video
from .device_builder import build_devices
from .const import (EVENT_ACK, MEDIA_DIR, MEDIA_MAX_BYTES, MEDIA_TYPES, STATIC_MEDIA, DOMAIN, EVENT_ALERT, FILE_NAMES, PANEL_URL, ADMIN_PANEL_URL, STATIC_APP, STATIC_PANEL, STORE_KEY, STORE_VERSION)

HERE = Path(__file__).parent
ALERT_SCHEMA = vol.Schema(
    {
        vol.Required("id"): cv.string,
        vol.Optional("title"): cv.string,
        vol.Optional("message", default=""): cv.string,
        vol.Optional("severity", default="info"): vol.In(["info", "warning", "critical"]),
        vol.Optional("where", default=["banner", "popup"]): [vol.In(["banner", "popup", "sound"])],
        vol.Optional("camera", default=""): cv.string,
        vol.Optional("auto_close_sec", default=0): vol.All(vol.Coerce(int), vol.Range(min=0, max=3600)),
        vol.Optional("clear", default=False): cv.boolean,
    }
)


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    app = HERE / "dashboard"
    media = Path(hass.config.path(MEDIA_DIR))
    await hass.async_add_executor_job(lambda: media.mkdir(exist_ok=True))
    pictures.async_register(hass)                                  # the owner's own pictures win over the bundled ones
    video.async_register(hass)                                     # live camera video relayed from go2rtc
    await hass.http.async_register_static_paths(
        [
            StaticPathConfig(STATIC_APP, str(app), cache_headers=False),
            StaticPathConfig(STATIC_PANEL, str(HERE / "panel.js"), cache_headers=False),
            StaticPathConfig(STATIC_MEDIA, str(media), cache_headers=False),
        ]
    )
    await panel_custom.async_register_panel(
        hass,
        webcomponent_name="house-3d-panel",
        frontend_url_path=PANEL_URL,
        module_url=f"{STATIC_PANEL}?v={int(time.time())}",      # a new address after every restart, so the browser never keeps an old panel
        sidebar_title="House 3D",
        sidebar_icon="mdi:home-floor-3",
        require_admin=False,
        config={"app": STATIC_APP, "admin": False},
    )
    # Edit and Setup live only here: a second sidebar item that Home Assistant shows to administrators alone
    await panel_custom.async_register_panel(
        hass,
        webcomponent_name="house-3d-panel",
        frontend_url_path=ADMIN_PANEL_URL,
        module_url=f"{STATIC_PANEL}?v={int(time.time())}",
        sidebar_title="House 3D Admin",
        sidebar_icon="mdi:cog-outline",
        require_admin=True,
        config={"app": STATIC_APP, "admin": True},
    )

    store: Store = Store(hass, STORE_VERSION, STORE_KEY)
    hass.data[DOMAIN] = {"store": store, "data": await store.async_load() or {}}

    websocket_api.async_register_command(hass, ws_get)
    websocket_api.async_register_command(hass, ws_set)
    websocket_api.async_register_command(hass, ws_rebuild)
    websocket_api.async_register_command(hass, ws_pin_list)
    websocket_api.async_register_command(hass, ws_pin_check)
    websocket_api.async_register_command(hass, ws_pin_set)
    websocket_api.async_register_command(hass, ws_ack_get)
    websocket_api.async_register_command(hass, ws_ack_set)
    websocket_api.async_register_command(hass, ws_media_list)
    websocket_api.async_register_command(hass, ws_media_put)
    websocket_api.async_register_command(hass, ws_media_delete)
    backup.async_register(hass)
    await backup.async_startup(hass)              # a backup first when the version just changed (an update), then one a day

    async def raise_alert(call: ServiceCall) -> None:
        data = dict(call.data)
        data.setdefault("title", data["id"])
        hass.bus.async_fire(EVENT_ALERT, data)

    hass.services.async_register(DOMAIN, "alert", raise_alert, schema=ALERT_SCHEMA)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    from homeassistant.components import frontend

    backup.async_shutdown(hass)
    frontend.async_remove_panel(hass, PANEL_URL)
    frontend.async_remove_panel(hass, ADMIN_PANEL_URL)
    hass.services.async_remove(DOMAIN, "alert")
    hass.data.pop(DOMAIN, None)
    return True


@websocket_api.websocket_command({vol.Required("type"): "house_3d/get", vol.Required("name"): vol.In(FILE_NAMES)})
@websocket_api.async_response
async def ws_get(hass, connection, msg):
    connection.send_result(msg["id"], {"data": hass.data[DOMAIN]["data"].get(msg["name"])})


@websocket_api.websocket_command({vol.Required("type"): "house_3d/set", vol.Required("name"): vol.In(FILE_NAMES), vol.Required("data"): vol.Any(dict, list)})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_set(hass, connection, msg):
    state = hass.data[DOMAIN]
    state["data"][msg["name"]] = msg["data"]
    await state["store"].async_save(state["data"])
    connection.send_result(msg["id"], {})


# ---------------- Edit > Devices to Bring In: rebuild the device list from the registry ----------------
def _registry(hass):
    ents, devs, areas = er.async_get(hass), dr.async_get(hass), ar.async_get(hass)
    return {
        "entities": [
            {"id": e.entity_id, "platform": e.platform, "device": e.device_id, "area": e.area_id, "category": e.entity_category.value if e.entity_category else None,
             "hidden": e.hidden_by.value if e.hidden_by else None, "disabled": e.disabled_by.value if e.disabled_by else None}
            for e in ents.entities.values()
        ],
        "devices": {d.id: {"name": d.name_by_user or d.name, "maker": d.manufacturer, "model": d.model, "area": d.area_id, "disabled": d.disabled_by.value if d.disabled_by else None}
                    for d in devs.devices.values()},
        "areas": {a.id: a.name for a in areas.areas.values()},
        "states": {
            s.entity_id: {"state": s.state, "name": s.attributes.get("friendly_name") or s.entity_id, "class": s.attributes.get("device_class"),
                          "unit": s.attributes.get("unit_of_measurement"), "members": s.attributes.get("entity_id") if isinstance(s.attributes.get("entity_id"), list) else None}
            for s in hass.states.async_all()
        },
    }


def _bundled(name: str):
    path = HERE / "dashboard" / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


@websocket_api.websocket_command({vol.Required("type"): "house_3d/rebuild"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_rebuild(hass, connection, msg):
    state = hass.data[DOMAIN]
    data = state["data"]
    # nothing saved yet means the copy that came with the integration is what the screen is showing
    old = data.get("devices.json") or await hass.async_add_executor_job(_bundled, "devices.json") or []
    layout = data.get("layout.json") or await hass.async_add_executor_job(_bundled, "layout.json") or {}
    new = await hass.async_add_executor_job(
        lambda: build_devices(_registry(hass), old, layout.get("bringIn", {}), (layout.get("config") or {}).get("builder"))
    )
    data["devices.json.before-rebuild"] = old                    # one copy of the last list is kept
    data["devices.json"] = new
    await state["store"].async_save(data)
    connection.send_result(msg["id"], {"devices": len(new), "placed": sum(bool(d["points"]) for d in new)})


# ---------------- PINs (the garage door asks for one); kept scrambled, never sent to the browser ----------------
WRONG: list[float] = []


def _scramble(pin: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), 200_000).hex()


def _who(users: dict, pin: str):
    return next((n for n, u in users.items() if secrets.compare_digest(_scramble(pin, u["salt"]), u["hash"])), None)


@websocket_api.websocket_command({vol.Required("type"): "house_3d/pin_list"})
@websocket_api.async_response
async def ws_pin_list(hass, connection, msg):
    connection.send_result(msg["id"], [{"name": n, "hasPin": True} for n in hass.data[DOMAIN]["data"].get("pins", {})])


@websocket_api.websocket_command({vol.Required("type"): "house_3d/pin_check", vol.Required("pin"): vol.All(str, vol.Length(min=4, max=8))})
@websocket_api.async_response
async def ws_pin_check(hass, connection, msg):
    now = time.time()
    WRONG[:] = [t for t in WRONG if now - t < 60]
    if len(WRONG) >= 5:
        connection.send_error(msg["id"], "too_many", "Too many wrong PINs, wait a minute")
        return
    users = hass.data[DOMAIN]["data"].get("pins", {})
    name = await hass.async_add_executor_job(_who, users, msg["pin"]) if msg["pin"].isdigit() else None
    if not name:
        WRONG.append(now)
        connection.send_error(msg["id"], "wrong_pin", "Wrong PIN")
        return
    connection.send_result(msg["id"], {"name": name})


@websocket_api.websocket_command({vol.Required("type"): "house_3d/pin_set", vol.Required("name"): vol.All(str, vol.Length(min=1, max=40)), vol.Optional("pin"): vol.Any(None, vol.All(str, vol.Length(min=4, max=8)))})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_pin_set(hass, connection, msg):
    state = hass.data[DOMAIN]
    users = state["data"].setdefault("pins", {})
    name, pin = msg["name"].strip(), msg.get("pin")
    users.pop(name, None)
    if pin:
        if not pin.isdigit():
            connection.send_error(msg["id"], "bad_pin", "A PIN is 4 to 8 digits")
            return
        if await hass.async_add_executor_job(_who, users, pin):
            connection.send_error(msg["id"], "pin_taken", "Another person already uses that PIN")
            return
        salt = secrets.token_hex(16)
        users[name] = {"salt": salt, "hash": await hass.async_add_executor_job(_scramble, pin, salt)}
    await state["store"].async_save(state["data"])
    connection.send_result(msg["id"], {})


# ---------------- Add Your Model: pictures the owner uploads (plans, night and day renders, one picture per light) ----------------
_NAME = re.compile(r"^[a-z0-9][a-z0-9_.-]{0,80}$")


def _media_path(hass, name: str):
    if not _NAME.match(name) or not name.lower().endswith(MEDIA_TYPES) or ".." in name:
        return None
    return Path(hass.config.path(MEDIA_DIR)) / name


@websocket_api.websocket_command({vol.Required("type"): "house_3d/media_list"})
@websocket_api.async_response
async def ws_media_list(hass, connection, msg):
    folder = Path(hass.config.path(MEDIA_DIR))
    files = await hass.async_add_executor_job(lambda: sorted((f.name, f.stat().st_size, int(f.stat().st_mtime)) for f in folder.iterdir() if f.is_file()))
    connection.send_result(msg["id"], [{"name": n, "size": s, "time": t} for n, s, t in files])


@websocket_api.websocket_command({vol.Required("type"): "house_3d/media_put", vol.Required("name"): str, vol.Required("offset"): int, vol.Required("data"): str, vol.Optional("done", default=False): bool})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_media_put(hass, connection, msg):
    """One chunk of a picture (base64). The first chunk (offset 0) starts a fresh temporary file, the last (done) puts it in place."""
    path = _media_path(hass, msg["name"])
    if path is None:
        connection.send_error(msg["id"], "bad_name", "Use lowercase letters, numbers, - and _, ending in .png .webp .jpg or .jpeg")
        return
    try:
        chunk = base64.b64decode(msg["data"], validate=True)
    except ValueError:
        connection.send_error(msg["id"], "bad_data", "That chunk is not valid")
        return
    temp = path.with_name(path.name + ".part")

    def write():
        if msg["offset"] == 0:
            temp.write_bytes(b"")
        elif not temp.exists() or temp.stat().st_size != msg["offset"]:
            return "out_of_order"
        if temp.stat().st_size + len(chunk) > MEDIA_MAX_BYTES:
            temp.unlink(missing_ok=True)
            return "too_big"
        with temp.open("ab") as f:
            f.write(chunk)
        if msg["done"]:
            temp.replace(path)
        return None

    problem = await hass.async_add_executor_job(write)
    if problem:
        connection.send_error(msg["id"], problem, "The upload could not continue (" + problem + ")")
        return
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command({vol.Required("type"): "house_3d/media_delete", vol.Required("name"): str})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_media_delete(hass, connection, msg):
    path = _media_path(hass, msg["name"])
    if path is None:
        connection.send_error(msg["id"], "bad_name", "Not a picture name")
        return
    await hass.async_add_executor_job(lambda: path.unlink(missing_ok=True))
    connection.send_result(msg["id"], {"ok": True})


# ---------------- acknowledged and snoozed alerts, shared by every screen (any signed-in user may do this) ----------------
def _acks(hass):
    return hass.data[DOMAIN]["data"].setdefault("acks", {"ack": {}, "snooze": {}})


@websocket_api.websocket_command({vol.Required("type"): "house_3d/ack_get"})
@websocket_api.async_response
async def ws_ack_get(hass, connection, msg):
    acks = _acks(hass)
    cutoff = int(time.time() * 1000)
    connection.send_result(msg["id"], {"ack": acks["ack"], "snooze": {k: v for k, v in acks["snooze"].items() if v > cutoff}})


@websocket_api.websocket_command({vol.Required("type"): "house_3d/ack_set", vol.Required("kind"): vol.In(("ack", "snooze", "clear")), vol.Required("key"): vol.All(str, vol.Length(max=200)), vol.Optional("until", default=0): vol.Coerce(float)})
@websocket_api.async_response
async def ws_ack_set(hass, connection, msg):
    state = hass.data[DOMAIN]
    acks, key, now = _acks(hass), msg["key"], int(time.time() * 1000)
    if msg["kind"] == "ack":
        acks["ack"][key] = msg["until"] or now
        event = {"ack": {key: acks["ack"][key]}}
    elif msg["kind"] == "snooze":
        acks["snooze"][key] = msg["until"]
        event = {"snooze": {key: msg["until"]}}
    else:
        acks["ack"].pop(key, None)
        acks["snooze"].pop(key, None)
        event = {"gone": [key]}
    week = now - 7 * 86400 * 1000            # keep a week of acknowledgements, so the store never grows without end
    acks["ack"] = {k: v for k, v in acks["ack"].items() if v > week}
    acks["snooze"] = {k: v for k, v in acks["snooze"].items() if v > now}
    await state["store"].async_save(state["data"])
    hass.bus.async_fire(EVENT_ACK, event)
    connection.send_result(msg["id"], {"ok": True})
