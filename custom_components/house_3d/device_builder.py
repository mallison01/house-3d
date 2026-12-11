"""Builds the device list (devices.json): one entry per physical device, not per entity, from the Home Assistant registry.
Positions already in the old list are always kept, so it is safe to re-run after changes in Home Assistant.
Pure Python (no Home Assistant imports): the integration calls it for Edit > Devices to Bring In, and dashboard/build_devices.py runs it on a PC.
Every rule that used to be fixed in the code (groups, merges, names, what to skip) can be replaced through `rules`; the defaults are empty."""
from __future__ import annotations

DEFAULT_SKIP_AREAS = {None, "System Devices", "Radios", "Utilities", "Tracker Devices"}
DEFAULT_SENSOR_CLASSES = {"door", "window", "motion", "occupancy", "moisture", "smoke", "garage_door", "opening"}
DEFAULT_CONTROLS = ("camera", "light", "cover", "climate", "lock", "vacuum", "fan", "switch", "media_player")

DEFAULT_GROUPS: dict = {}
DEFAULT_UNHIDE: set = set()
DEFAULT_SAME: dict = {}
DEFAULT_NAMES: dict = {}


DEFAULT_NOT_SHOWN: set = set()
DEFAULT_DOORBELL = ""      # set the doorbell's camera entity in Setup if it has several streams


def build_devices(reg, old_list, bring=None, rules=None, seed=None):
    """reg: {entities: [...], devices: {...}, areas: {...}, states: {...}}; old_list: the current devices; bring: layout.bringIn;
    rules: optional overrides of groups, same, names, unhide, not_shown, doorbell, skip_areas, sensor_classes, controls; returns the new list."""
    rules = rules or {}
    first_time = not any("kind" in d for d in old_list)
    seed = seed or {}
    GROUPS = {k: tuple(v) for k, v in (rules.get("groups") or DEFAULT_GROUPS).items()}
    UNHIDE = set(rules.get("unhide") or DEFAULT_UNHIDE) | set(GROUPS)
    SAME = rules.get("same") or DEFAULT_SAME
    NAMES = rules.get("names") or DEFAULT_NAMES
    NOT_SHOWN = set(rules.get("not_shown") or DEFAULT_NOT_SHOWN)
    DOORBELL = rules.get("doorbell") or DEFAULT_DOORBELL
    SKIP_AREAS = set(rules.get("skip_areas") or DEFAULT_SKIP_AREAS)
    SENSOR_CLASSES = set(rules.get("sensor_classes") or DEFAULT_SENSOR_CLASSES)
    CONTROLS = tuple(rules.get("controls") or DEFAULT_CONTROLS)
    DEVICES, AREAS, STATES = reg["devices"], reg["areas"], reg["states"]
    BRING = bring or {}
    BRING_AREAS, BRING_IDS = BRING.get("areas", {}), BRING.get("ids", {})
    REG = {e["id"]: e for e in reg["entities"]}

    def usable(eid):
        e, domain = REG.get(eid), eid.split(".")[0]
        s = STATES.get(eid)
        if not e or not s or e["disabled"] or e["category"] or "_segment_" in eid:
            return False
        if eid in NOT_SHOWN or (e["hidden"] and eid not in UNHIDE):
            return False
        if domain == "camera" and ("_resolution_channel" in eid or "_package" in eid
                                 or "_rtsp" in eid and eid != DOORBELL):
            return False
        if eid.startswith("switch.living_room_lr_can_light_"):      # power switches inside the can group
            return False
        if (s["name"] or "").endswith(" Old") or eid.startswith("light.lr_can_light_") and "cloud" not in eid:
            return False
        if e["platform"] == "group" or e["platform"] == "emby":
            return False
        if DEVICES.get(e["device"], {}).get("model") == "Google Cast Group":
            return False
        if domain == "binary_sensor":
            return s["class"] in SENSOR_CLASSES
        if domain == "sensor":
            return s["class"] in ("temperature", "humidity")
        return domain in CONTROLS


    def area_of(eid):
        e = REG[eid]
        return AREAS.get(e["area"] or DEVICES.get(e["device"], {}).get("area"))


    def device_name(eid):
        return DEVICES.get(REG[eid]["device"], {}).get("name") or STATES[eid]["name"] or eid


    def is_purifier(eid):
        d = DEVICES.get(REG[eid]["device"], {})
        return d.get("model") in ("H7124", "H712C")


    members = {m for _, _, ms in GROUPS.values() for m in ms}
    bundles = {}                                  # key -> list of entity ids
    def verdict(eid):
        """'in' or 'out' when the owner chose, else None. A single device beats its area."""
        e = REG.get(eid)
        return BRING_IDS.get(eid) or (BRING_IDS.get(e["device"]) if e and e["device"] else None) or BRING_AREAS.get(area_of(eid) if e else None)


    def wanted(eid):
        v = verdict(eid)
        if v == "out":
            return False
        if v == "in":                                   # asked for: skip the usual filters, but it still needs to exist and be on
            e, domain = REG.get(eid), eid.split(".")[0]
            return bool(e and STATES.get(eid) and not e["disabled"] and (domain in CONTROLS or domain in ("binary_sensor", "sensor")))
        return usable(eid) and (area_of(eid) not in SKIP_AREAS or eid in SAME or eid == DOORBELL)


    plain = [eid for eid in sorted(STATES) if wanted(eid) and eid not in members and eid not in GROUPS]
    by_device = {}
    for eid in plain:
        d = REG[eid]["device"]
        if eid in SAME:
            by_device.setdefault(SAME[eid], []).append(eid)
        elif not d:
            by_device.setdefault(eid, []).append(eid)
        else:
            info = DEVICES[d]
            # the same Google speaker or display is added once per integration: merge on name and room
            if any(x.startswith("media_player.") for x in plain if REG[x]["device"] == d):
                by_device.setdefault(f"media:{info['name'].lower()}:{area_of(eid)}", []).append(eid)
            else:
                by_device.setdefault(d, []).append(eid)
    # fixed merges also pull in the rest of the entity's own device
    for key, eids in list(by_device.items()):
        if key.startswith("light.") and key in by_device:
            pass

    for key, eids in by_device.items():
        domains = {e.split(".")[0] for e in eids}
        lights = [e for e in eids if e.startswith("light.")]
        one_thing = (domains & {"camera", "climate", "media_player"} or key in SAME.values()
                     or any(is_purifier(e) for e in eids))
        if one_thing:
            bundles[key] = eids
            continue
        # separate fixtures on one controller stay separate; sensors ride along with the first
        own = lights + [e for e in eids if e.split(".")[0] in ("cover", "lock", "vacuum")]
        # an exhaust fan is its own fixture; a ceiling fan with a light is one device
        own += [e for e in eids if e.startswith("fan.") and "exhaust" in e]
        own = own or [e for e in eids if e.startswith("fan.")] or [e for e in eids if e.startswith("switch.")]
        if not own:
            bundles[key] = eids
            continue
        rest = [e for e in eids if e not in own]
        for i, e in enumerate(own):
            bundles[e] = [e] + (rest if i == 0 else [])
    for gid, (_, _, ms) in GROUPS.items():
        bundles[gid] = [gid] + ms


    def kind_of(eids):
        domains = [e.split(".")[0] for e in eids]
        classes = {STATES.get(e, {}).get("class") for e in eids}
        text = " ".join(eids)
        if any(e in REG and is_purifier(e) for e in eids):
            return "purifier"
        if "camera" in domains:
            return "camera"
        if "climate" in domains:
            return "climate"
        if "media_player" in domains:
            return "tv" if any(w in text for w in ("_tv",)) else "speaker"
        if "light" in domains:
            return "fan" if "fan" in domains else "light"
        for k in ("cover", "lock", "vacuum", "fan"):
            if k in domains:
                return k
        if "switch" in domains:
            return "plug"
        if "moisture" in classes or "smoke" in classes:
            return "leak"
        if classes & {"door", "window", "garage_door", "opening"}:
            return "door"
        if classes & {"motion", "occupancy"}:
            return "motion"
        return "sensor"


    def primary(eids):
        for domain in CONTROLS + ("binary_sensor", "sensor"):
            for e in eids:
                if e.split(".")[0] == domain:
                    return e


    old_by_entity = {}
    for d in old_list:
        for e in [d["id"]] + d.get("entities", []):
            old_by_entity.setdefault(e, d)

    if "camera.front_doorbell" in old_by_entity:
        old_by_entity[DOORBELL] = old_by_entity["camera.front_doorbell"]

    devices = []
    for key, eids in bundles.items():
        # averages and combined readings are not physical things, so they never go on the map
        if all(e.split(".")[0] == "sensor" and not REG[e]["device"] for e in eids if e in REG):
            continue
        pid = key if key in GROUPS else (key if key in eids else primary(eids))
        if pid is None:
            continue
        found = [old_by_entity[e] for e in eids if e in old_by_entity and old_by_entity[e]["points"]]
        # the owner's own placement beats a starting guess
        mine = [d for d in found if seed and (d["id"] not in seed or seed[d["id"]]["points"] != d["points"])]
        best = (mine or [d for d in found if d["id"] == pid] or found or [None])[0]
        old = best or old_by_entity.get(pid) or {}
        if key in GROUPS:
            name, area = GROUPS[key][0], GROUPS[key][1]
            points = old_by_entity.get(pid, {}).get("points") or \
                [old_by_entity[m]["points"][0] for m in GROUPS[key][2][:4] if old_by_entity.get(m, {}).get("points")]
        else:
            kind = kind_of(eids)
            own_name = kind in ("light", "cover", "plug") or "exhaust" in pid
            name = NAMES.get(key) or NAMES.get(pid) or (STATES[pid]["name"] if own_name else device_name(pid))
            area = next((area_of(e) for e in eids if area_of(e) not in SKIP_AREAS), "Other")
            points = best["points"] if best else []
        entry = {"id": pid, "name": name, "area": area, "kind": "light" if key in GROUPS else kind_of(eids),
                 "z": old.get("z", 5), "points": points, "entities": sorted(eids)}
        for extra in ("line", "closed"):
            if old.get(extra):
                entry[extra] = True
        # everything the owner set in the app (names, show, room, fan entities, hidden icon...) stays, so a rebuild never undoes it
        mine = old_by_entity.get(pid) or old
        for k, v in mine.items():
            if k not in entry and k != "noLight":
                entry[k] = v
        if mine.get("name") and key not in GROUPS:
            entry["name"] = mine["name"]
        devices.append(entry)

    devices.sort(key=lambda d: (d["area"], d["name"]))
    return devices
