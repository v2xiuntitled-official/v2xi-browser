"""Tracks live sessions and destroys idle / expired / abandoned ones."""
import asyncio
import secrets
import time

from playwright.async_api import Playwright, async_playwright

from .config import settings
from .session import BrowserSession


class SessionLimit(Exception):
    pass


class SessionManager:
    def __init__(self) -> None:
        self.sessions: dict[str, BrowserSession] = {}
        self._pw: Playwright | None = None
        self._pw_ctx = None
        self._cleaner: asyncio.Task | None = None
        self._create_lock = asyncio.Lock()

    async def startup(self) -> None:
        self._pw_ctx = async_playwright()
        self._pw = await self._pw_ctx.start()
        self._cleaner = asyncio.create_task(self._cleanup_loop())

    async def shutdown(self) -> None:
        if self._cleaner:
            self._cleaner.cancel()
        await asyncio.gather(*(s.stop("server shutting down") for s in list(self.sessions.values())), return_exceptions=True)
        if self._pw_ctx:
            await self._pw_ctx.__aexit__(None, None, None)

    def for_owner(self, owner: int) -> BrowserSession | None:
        return next((s for s in self.sessions.values() if s.owner == owner), None)

    async def create(self, owner: int, start_url: str | None, w: int, h: int) -> BrowserSession:
        async with self._create_lock:
            old = self.for_owner(owner)  # one session per account: a new one replaces the old one
            if old:
                await self.destroy(old.id, "replaced by a new session")
            if len(self.sessions) >= settings.max_sessions:
                raise SessionLimit()
            sess = BrowserSession(secrets.token_urlsafe(12), owner, self._pw)
            self.sessions[sess.id] = sess
            try:
                await sess.start(start_url, w, h)
            except Exception:
                self.sessions.pop(sess.id, None)
                await sess.stop("failed to start")
                raise
            return sess

    def get(self, sid: str) -> BrowserSession | None:
        return self.sessions.get(sid)

    async def destroy(self, sid: str, reason: str = "ended") -> None:
        sess = self.sessions.pop(sid, None)
        if sess:
            await sess.stop(reason)

    async def _cleanup_loop(self) -> None:
        while True:
            await asyncio.sleep(10)
            now = time.monotonic()
            for sess in list(self.sessions.values()):
                if now - sess.created > settings.max_lifetime:
                    await self.destroy(sess.id, "maximum session length reached")
                elif now - sess.last_activity > settings.inactivity_timeout:
                    await self.destroy(sess.id, "inactivity")
                elif sess.ws is None and sess.detached_at and now - sess.detached_at > settings.reconnect_grace:
                    await self.destroy(sess.id, "disconnected")


manager = SessionManager()
