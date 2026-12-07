"""Admin panel API (Ctrl+H on the site) and the site-wide channel used to force-refresh pages."""
import asyncio
import hmac
import re
import secrets
import time
from contextlib import closing

import jwt
from fastapi import APIRouter, Depends, Header, HTTPException, Request, WebSocket
from pydantic import BaseModel

from . import auth
from .config import settings
from .manager import manager

router = APIRouter()
site_clients: set[WebSocket] = set()
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no look-alike characters
CODE_RE = re.compile(r"^[A-Z0-9-]{4,32}$")


def _admin_token() -> str:
    now = int(time.time())
    return jwt.encode({"role": "admin", "iat": now, "exp": now + 7200}, settings.jwt_secret, algorithm="HS256")


def current_admin(authorization: str | None = Header(default=None)) -> bool:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Admin sign-in required.")
    claims = auth.decode_token(authorization[7:].strip())
    if claims.get("role") != "admin":
        raise HTTPException(403, "Not allowed.")
    return True


def _new_code() -> str:
    c = "".join(secrets.choice(ALPHABET) for _ in range(8))
    return f"{c[:4]}-{c[4:]}"


async def _revoke_unverified() -> None:
    for sess in list(manager.sessions.values()):
        if not auth.is_verified(sess.owner):
            await manager.destroy(sess.id, "your verification code was removed")


def _list_codes() -> list[dict]:
    with closing(auth._conn()) as c:
        rows = c.execute("SELECT code, uses, created FROM codes ORDER BY created DESC").fetchall()
    return [{"code": r["code"], "uses": r["uses"], "created": r["created"]} for r in rows]


class LoginBody(BaseModel):
    password: str


class CodeBody(BaseModel):
    code: str


class CountBody(BaseModel):
    count: int = 1


@router.post("/api/admin/login")
def admin_login(body: LoginBody, request: Request):
    auth._rate_limit(request, limit=6, window=600, bucket="admin")
    if not hmac.compare_digest(body.password.encode(), settings.admin_password.encode()):
        raise HTTPException(401, "Wrong password.")
    return {"token": _admin_token()}


@router.get("/api/admin/overview")
def overview(_: bool = Depends(current_admin)):
    with closing(auth._conn()) as c:
        users = c.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        verified = c.execute("SELECT COUNT(*) FROM users u JOIN codes k ON k.code=u.code").fetchone()[0]
    return {
        "codes": _list_codes(),
        "users": users,
        "verified_users": verified,
        "browser_sessions": len(manager.sessions),
        "pages_online": len(site_clients),
    }


@router.post("/api/admin/codes")
def add_code(body: CodeBody, _: bool = Depends(current_admin)):
    code = auth.normalize_code(body.code)
    if not CODE_RE.match(code):
        raise HTTPException(400, "Codes must be 4-32 characters: letters, numbers and dashes.")
    try:
        with closing(auth._conn()) as c:
            c.execute("INSERT INTO codes(code, created) VALUES(?, ?)", (code, time.time()))
            c.commit()
    except Exception:
        raise HTTPException(409, "That code already exists.")
    return {"codes": _list_codes()}


@router.post("/api/admin/codes/generate")
def generate_codes(body: CountBody, _: bool = Depends(current_admin)):
    n = max(1, min(50, body.count))
    with closing(auth._conn()) as c:
        for _i in range(n):
            c.execute("INSERT OR IGNORE INTO codes(code, created) VALUES(?, ?)", (_new_code(), time.time()))
        c.commit()
    return {"codes": _list_codes()}


@router.post("/api/admin/codes/reset")
async def reset_codes(body: CountBody, _: bool = Depends(current_admin)):
    """Delete every code (this un-verifies everyone), then create `count` fresh random ones."""
    n = max(0, min(50, body.count))
    with closing(auth._conn()) as c:
        c.execute("DELETE FROM codes")
        for _i in range(n):
            c.execute("INSERT OR IGNORE INTO codes(code, created) VALUES(?, ?)", (_new_code(), time.time()))
        c.commit()
    await _revoke_unverified()
    return {"codes": _list_codes()}


@router.delete("/api/admin/codes/{code}")
async def delete_code(code: str, _: bool = Depends(current_admin)):
    with closing(auth._conn()) as c:
        c.execute("DELETE FROM codes WHERE code=?", (auth.normalize_code(code),))
        c.commit()
    await _revoke_unverified()
    return {"codes": _list_codes()}


@router.post("/api/admin/refresh")
async def refresh_everyone(_: bool = Depends(current_admin)):
    clients = list(site_clients)
    await asyncio.gather(*(c.send_text('{"t":"refresh"}') for c in clients), return_exceptions=True)
    return {"sent": len(clients)}


@router.websocket("/ws/site")
async def site_channel(ws: WebSocket):
    origin = (ws.headers.get("origin") or "").rstrip("/")
    if (origin and origin not in settings.allowed_origins) or len(site_clients) >= 2000:
        await ws.close(code=4403)
        return
    await ws.accept()
    site_clients.add(ws)
    try:
        while True:
            await ws.receive_text()  # clients only send keep-alive pings
    except Exception:
        pass
    finally:
        site_clients.discard(ws)
