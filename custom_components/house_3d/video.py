"""Live camera video for the dashboard, through a go2rtc server.

Browsers cannot reach go2rtc directly from a Home Assistant page (it is plain http on another port, and a WebRTC connection needs a path both ends can
reach, which is what usually fails across networks). This view carries the video over the same secure connection the page itself uses: the page asks Home
Assistant for a signed address, opens a websocket to it, and this code relays it to go2rtc. Only a few harmless go2rtc addresses are passed on, and a
camera is named by its stream name alone, never by a link, so the page can not make go2rtc open anything else."""
from __future__ import annotations

import asyncio
import re
from urllib.parse import urlsplit

from aiohttp import ClientError, WSMsgType, web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import DEFAULT_VIDEO_SERVER, DOMAIN, VIDEO_URL

STREAM_NAME = re.compile(r"^[A-Za-z0-9 _.\-]{1,80}$")
RELAYED = {"api/ws", "api/stream.mp4", "api/frame.jpeg", "api/stream.mjpeg"}      # per-camera addresses (need ?src=name)
PASS_HEADERS = ("Content-Type", "Cache-Control")


def server_url(hass: HomeAssistant) -> str:
    """The go2rtc address saved in Setup (Video Server Address); the local one when empty or odd."""
    layout = (hass.data.get(DOMAIN, {}).get("data", {}) or {}).get("layout.json") or {}
    url = str((layout.get("config") or {}).get("videoServer") or "").strip().rstrip("/")
    parts = urlsplit(url)
    return url if parts.scheme in ("http", "https") and parts.netloc and not parts.query and parts.path in ("", "/") else DEFAULT_VIDEO_SERVER


class VideoView(HomeAssistantView):
    url = VIDEO_URL + "/{path:.+}"
    name = "api:house_3d:video"
    requires_auth = True               # a signed address (auth/sign_path) counts, which is how a browser websocket gets in

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def get(self, request: web.Request, path: str) -> web.StreamResponse:
        base = server_url(self.hass)
        session = async_get_clientsession(self.hass)
        if path == "api/streams":                                          # the names only: go2rtc's own list also carries each camera's link and password
            try:
                async with session.get(f"{base}/api/streams", timeout=6) as resp:
                    names = sorted(await resp.json(content_type=None)) if resp.status == 200 else None
            except (ClientError, asyncio.TimeoutError, ValueError, TypeError):
                names = None
            return web.json_response(names, status=200 if names is not None else 502)
        src = request.query.get("src", "")
        if path not in RELAYED or not STREAM_NAME.match(src):
            return web.Response(status=404)
        target, params = f"{base}/{path}", {"src": src}
        if path == "api/ws":
            return await self._socket(request, session, target, params)
        try:
            async with session.get(target, params=params, timeout=None if path != "api/frame.jpeg" else 10) as resp:
                out = web.StreamResponse(status=resp.status, headers={h: resp.headers[h] for h in PASS_HEADERS if h in resp.headers})
                await out.prepare(request)
                async for chunk in resp.content.iter_chunked(65536):
                    await out.write(chunk)
                return out
        except (ClientError, asyncio.TimeoutError):
            return web.Response(status=502)
        except ConnectionResetError:
            return web.Response(status=499)

    async def _socket(self, request: web.Request, session, target: str, params: dict) -> web.StreamResponse:
        try:
            up = await session.ws_connect(target, params=params, heartbeat=30, max_msg_size=0)
        except (ClientError, asyncio.TimeoutError):
            return web.Response(status=502)
        down = web.WebSocketResponse(heartbeat=30, max_msg_size=0)
        await down.prepare(request)

        async def forward(src, dst):
            async for msg in src:
                if msg.type == WSMsgType.TEXT:
                    await dst.send_str(msg.data)
                elif msg.type == WSMsgType.BINARY:
                    await dst.send_bytes(msg.data)
                else:
                    break

        tasks = [asyncio.ensure_future(forward(down, up)), asyncio.ensure_future(forward(up, down))]
        try:
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        finally:
            for t in tasks:
                t.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            await up.close()
            await down.close()
        return down


def async_register(hass: HomeAssistant) -> None:
    if not hass.data.get("house_3d_video_view"):
        hass.data["house_3d_video_view"] = True
        hass.http.register_view(VideoView(hass))
