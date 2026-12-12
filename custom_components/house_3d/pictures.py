"""Serve the dashboard's img/ folder from two places: the owner's own pictures first, then the ones bundled with the integration.

The bundled folder is replaced by every update, so the owner's plan pictures and light renders live in <config>/house_3d_pictures
(they come in with a backup) and win over the bundled placeholders file by file."""
from __future__ import annotations

from pathlib import Path

from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

from .const import PICTURES_DIR, STATIC_APP

HERE = Path(__file__).parent
NO_CACHE = {"Cache-Control": "no-cache"}


class PicturesView(HomeAssistantView):
    url = STATIC_APP + "/img/{path:.+}"
    name = "house_3d:pictures"
    requires_auth = False                # the page loads these as plain <img> and fetch() calls, the same as the other dashboard files

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    def _find(self, path: str):
        parts = path.split("/")
        if any(p in ("", ".", "..") or "\\" in p or ":" in p for p in parts):
            return None
        for root in (Path(self.hass.config.path(PICTURES_DIR)), HERE / "dashboard" / "img"):
            f = root.joinpath(*parts)
            if f.is_file():
                return f
        return None

    async def get(self, request: web.Request, path: str) -> web.StreamResponse:
        found = await self.hass.async_add_executor_job(self._find, path)
        if found is None:
            return web.Response(status=404)
        return web.FileResponse(found, headers=NO_CACHE)


def async_register(hass: HomeAssistant) -> None:
    """Before the static route for the whole dashboard, so this one matches first."""
    if not hass.data.get("house_3d_pictures_view"):
        hass.data["house_3d_pictures_view"] = True
        hass.http.register_view(PicturesView(hass))
