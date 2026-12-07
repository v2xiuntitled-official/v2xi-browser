"""One BrowserSession = one isolated Chromium process streamed over a WebSocket."""
import asyncio
import base64
import json
import re
import secrets
import time
from dataclasses import dataclass, field
from urllib.parse import quote_plus

from fastapi import WebSocket
from playwright.async_api import Browser, BrowserContext, Page, Playwright

from .config import settings
from .security import url_allowed

CHROMIUM_ARGS = [
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--disable-extensions",
    "--disable-sync",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-default-apps",
    "--disable-breakpad",
    "--no-first-run",
    "--mute-audio",
    "--renderer-process-limit=2",
    "--js-flags=--max-old-space-size=384",
    "--disable-features=Translate,MediaRouter,OptimizationHints",
]

KEY_MODS = {"Shift", "Control", "Alt", "Meta", "CapsLock", "Dead", "Unidentified"}


def normalize_target(raw: str) -> str | None:
    raw = (raw or "").strip()
    if not raw or len(raw) > 2048:
        return None
    if re.match(r"^https?://", raw, re.I):
        return raw
    if " " not in raw and "." in raw and not raw.startswith("?"):
        return "https://" + raw
    return "https://www.google.com/search?q=" + quote_plus(raw)


@dataclass
class Tab:
    id: int
    page: Page
    cdp: object = None
    loading: bool = False
    title: str = ""
    url: str = ""
    ready: asyncio.Event = field(default_factory=asyncio.Event)


class BrowserSession:
    def __init__(self, sid: str, owner: int, pw: Playwright):
        self.id = sid
        self.owner = owner
        self.token = secrets.token_urlsafe(32)
        self._pw = pw
        self.created = time.monotonic()
        self.last_activity = time.monotonic()
        self.detached_at: float | None = time.monotonic()
        self.ws: WebSocket | None = None
        self.browser: Browser | None = None
        self.context: BrowserContext | None = None
        self.tabs: dict[int, Tab] = {}
        self._by_page: dict[Page, Tab] = {}
        self.active_id: int | None = None
        self._next_id = 1
        self.width, self.height = 1280, 720
        self._tasks: list[asyncio.Task] = []
        self._closed = False
        self._last_sig = ""
        self._lock = asyncio.Lock()

    # ---------- lifecycle ----------
    def _clamp(self, w, h):
        try:
            w, h = int(w), int(h)
        except (TypeError, ValueError):
            w, h = 1280, 720
        return (
            max(320, min(settings.max_width, w)),
            max(240, min(settings.max_height, h)),
        )

    async def start(self, start_url: str | None, w: int, h: int) -> None:
        self.width, self.height = self._clamp(w, h)
        self.browser = await self._pw.chromium.launch(headless=True, args=CHROMIUM_ARGS)
        self.context = await self.browser.new_context(
            viewport={"width": self.width, "height": self.height},
            accept_downloads=False,
            service_workers="block",
            locale="en-US",
            permissions=[],
        )
        await self.context.route("**/*", self._guard)
        self.context.on("page", lambda p: asyncio.create_task(self._register(p)))
        target = normalize_target(start_url or "") or settings.new_tab_url
        await self.new_tab(target)
        self._tasks.append(asyncio.create_task(self._state_loop()))

    async def stop(self, reason: str = "ended") -> None:
        if self._closed:
            return
        self._closed = True
        for t in self._tasks:
            t.cancel()
        ws, self.ws = self.ws, None
        if ws:
            try:
                await ws.send_text(json.dumps({"t": "closed", "reason": reason}))
                await ws.close(code=1000)
            except Exception:
                pass
        try:
            if self.browser:
                await asyncio.wait_for(self.browser.close(), timeout=8)
        except Exception:
            pass

    # ---------- network guard ----------
    async def _guard(self, route) -> None:
        try:
            if await url_allowed(route.request.url):
                await route.continue_()
            else:
                await route.abort("blockedbyclient")
        except Exception:
            pass

    # ---------- tabs ----------
    async def _register(self, page: Page) -> Tab | None:
        existing = self._by_page.get(page)
        if existing:
            await existing.ready.wait()
            return existing
        if self._closed:
            return None
        if len(self.tabs) >= settings.max_tabs:
            try:
                await page.close()
            except Exception:
                pass
            return None
        tab = Tab(id=self._next_id, page=page)
        self._next_id += 1
        self._by_page[page] = tab
        self.tabs[tab.id] = tab

        page.on("framenavigated", lambda f, t=tab: self._on_nav(t, f))
        page.on("domcontentloaded", lambda *_a, t=tab: self._set_loading(t, False))
        page.on("load", lambda *_a, t=tab: self._set_loading(t, False))
        page.on("close", lambda *_a, t=tab: asyncio.create_task(self._on_close(t)))
        try:
            tab.cdp = await self.context.new_cdp_session(page)
            tab.cdp.on("Page.screencastFrame", lambda p, t=tab: asyncio.create_task(self._on_frame(t, p)))
        except Exception:
            pass
        tab.ready.set()
        await self.activate(tab.id)
        return tab

    def _on_nav(self, tab: Tab, frame) -> None:
        if frame == tab.page.main_frame:
            tab.loading = True
            tab.url = frame.url
            asyncio.create_task(self.push_state())

    def _set_loading(self, tab: Tab, value: bool) -> None:
        if tab.loading != value:
            tab.loading = value
            asyncio.create_task(self.push_state())

    async def _on_close(self, tab: Tab) -> None:
        self.tabs.pop(tab.id, None)
        self._by_page.pop(tab.page, None)
        if self._closed:
            return
        if self.active_id == tab.id:
            self.active_id = None
            if self.tabs:
                await self.activate(list(self.tabs)[-1])
            else:
                await self.new_tab(settings.new_tab_url)
        await self.push_state()

    async def new_tab(self, url: str | None = None) -> None:
        if len(self.tabs) >= settings.max_tabs:
            await self.send_json({"t": "error", "message": f"Tab limit reached ({settings.max_tabs})."})
            return
        page = await self.context.new_page()
        tab = await self._register(page)
        if tab:
            await self.goto(tab, url or settings.new_tab_url)

    async def close_tab(self, tab_id: int) -> None:
        tab = self.tabs.get(tab_id)
        if tab:
            try:
                await tab.page.close()
            except Exception:
                pass

    async def activate(self, tab_id: int) -> None:
        tab = self.tabs.get(tab_id)
        if not tab:
            return
        async with self._lock:
            prev = self.tabs.get(self.active_id) if self.active_id else None
            if prev and prev is not tab:
                await self._screencast(prev, False)
            self.active_id = tab.id
            try:
                await tab.page.bring_to_front()
            except Exception:
                pass
            if self.ws:
                await self._screencast(tab, True)
        await self.push_state()

    async def goto(self, tab: Tab, url: str) -> None:
        target = normalize_target(url)
        if not target:
            return
        if not await url_allowed(target):
            await self.send_json({"t": "error", "message": "That address is blocked for security reasons."})
            return
        tab.loading = True
        await self.push_state()
        try:
            await tab.page.goto(target, wait_until="domcontentloaded", timeout=30000)
        except Exception as e:  # navigation errors (DNS, timeouts) are shown by Chromium itself
            msg = str(e).split("\n")[0][:160]
            if "ERR_" in msg or "Timeout" in msg:
                await self.send_json({"t": "error", "message": f"Couldn't load page: {msg}"})
        finally:
            tab.loading = False
            await self.push_state()

    # ---------- streaming ----------
    async def _screencast(self, tab: Tab, on: bool) -> None:
        if not tab.cdp:
            return
        try:
            if on:
                await tab.cdp.send("Page.stopScreencast")
                await tab.cdp.send(
                    "Page.startScreencast",
                    {
                        "format": "jpeg",
                        "quality": settings.jpeg_quality,
                        "maxWidth": self.width,
                        "maxHeight": self.height,
                        "everyNthFrame": 1,
                    },
                )
            else:
                await tab.cdp.send("Page.stopScreencast")
        except Exception:
            pass

    async def _on_frame(self, tab: Tab, params: dict) -> None:
        try:
            if tab.id == self.active_id and self.ws:
                await self.ws.send_bytes(base64.b64decode(params["data"]))
        except Exception:
            pass
        finally:
            try:
                await tab.cdp.send("Page.screencastFrameAck", {"sessionId": params["sessionId"]})
            except Exception:
                pass

    # ---------- websocket attach / state ----------
    async def attach(self, ws: WebSocket) -> None:
        old, self.ws = self.ws, ws
        self.detached_at = None
        self.last_activity = time.monotonic()
        if old and old is not ws:
            try:
                await old.close(code=4000)
            except Exception:
                pass
        self._last_sig = ""
        await self.push_state(force=True)
        tab = self.tabs.get(self.active_id) if self.active_id else None
        if tab:
            async with self._lock:
                await self._screencast(tab, True)

    async def detach(self, ws: WebSocket) -> None:
        if self.ws is ws:
            self.ws = None
            self.detached_at = time.monotonic()
            tab = self.tabs.get(self.active_id) if self.active_id else None
            if tab:
                await self._screencast(tab, False)  # stop encoding frames nobody watches

    async def send_json(self, obj: dict) -> None:
        ws = self.ws
        if ws:
            try:
                await ws.send_text(json.dumps(obj))
            except Exception:
                pass

    async def push_state(self, force: bool = False) -> None:
        if not self.ws or self._closed:
            return
        tabs = []
        for t in list(self.tabs.values()):
            try:
                t.url = t.page.url
                if not t.title or t.id == self.active_id:
                    t.title = await asyncio.wait_for(t.page.title(), timeout=0.5)
            except Exception:
                pass
            tabs.append(
                {"id": t.id, "title": t.title or "New tab", "url": t.url, "loading": t.loading, "active": t.id == self.active_id}
            )
        state = {"t": "state", "tabs": tabs, "w": self.width, "h": self.height}
        sig = json.dumps(state, sort_keys=True)
        if force or sig != self._last_sig:
            self._last_sig = sig
            await self.send_json(state)

    async def _state_loop(self) -> None:
        while True:
            await asyncio.sleep(1.0)
            await self.push_state()

    # ---------- input ----------
    async def handle(self, msg: dict) -> None:
        kind = msg.get("t")
        if kind == "ping":
            await self.send_json({"t": "pong"})
            return
        self.last_activity = time.monotonic()
        tab = self.tabs.get(self.active_id) if self.active_id else None
        try:
            if kind == "resize":
                await self._resize(msg.get("w"), msg.get("h"))
            elif kind == "new_tab":
                await self.new_tab(msg.get("url"))
            elif kind == "close_tab":
                await self.close_tab(int(msg.get("id", -1)))
            elif kind == "switch_tab":
                await self.activate(int(msg.get("id", -1)))
            elif not tab:
                return
            elif kind == "nav":
                await self.goto(tab, str(msg.get("url", "")))
            elif kind == "back":
                await tab.page.go_back(timeout=15000)
            elif kind == "forward":
                await tab.page.go_forward(timeout=15000)
            elif kind == "reload":
                await tab.page.reload(timeout=30000)
            elif kind == "mouse":
                await self._mouse(tab.page, msg)
            elif kind == "wheel":
                await tab.page.mouse.move(float(msg["x"]), float(msg["y"]))
                await tab.page.mouse.wheel(
                    max(-2000, min(2000, float(msg.get("dx", 0)))),
                    max(-2000, min(2000, float(msg.get("dy", 0)))),
                )
            elif kind == "key":
                await self._key(tab.page, msg)
            elif kind == "text":
                text = str(msg.get("text", ""))[:10000]
                if text:
                    await tab.page.keyboard.insert_text(text)
        except Exception:
            pass  # page may be mid-navigation; dropping one input event is harmless

    async def _resize(self, w, h) -> None:
        nw, nh = self._clamp(w, h)
        if (nw, nh) == (self.width, self.height):
            return
        self.width, self.height = nw, nh
        for t in list(self.tabs.values()):
            try:
                await t.page.set_viewport_size({"width": nw, "height": nh})
            except Exception:
                pass
        tab = self.tabs.get(self.active_id) if self.active_id else None
        if tab and self.ws:
            async with self._lock:
                await self._screencast(tab, True)
        await self.push_state(force=True)

    async def _mouse(self, page: Page, msg: dict) -> None:
        x, y = float(msg["x"]), float(msg["y"])
        button = msg.get("b", "left")
        if button not in ("left", "middle", "right"):
            button = "left"
        action = msg.get("a")
        if action == "move":
            await page.mouse.move(x, y)
        elif action == "down":
            await page.mouse.move(x, y)
            await page.mouse.down(button=button)
        elif action == "up":
            await page.mouse.move(x, y)
            await page.mouse.up(button=button)

    async def _key(self, page: Page, msg: dict) -> None:
        key = str(msg.get("key", ""))
        if not key or key in KEY_MODS:
            return
        ctrl, alt, meta, shift = (bool(msg.get(k)) for k in ("ctrl", "alt", "meta", "shift"))
        if len(key) == 1 and not (ctrl or alt or meta):
            await page.keyboard.type(key)
            return
        parts = []
        if ctrl:
            parts.append("Control")
        if alt:
            parts.append("Alt")
        if meta:
            parts.append("Meta")
        if shift and len(key) > 1:
            parts.append("Shift")
        parts.append(key)
        await page.keyboard.press("+".join(parts))
