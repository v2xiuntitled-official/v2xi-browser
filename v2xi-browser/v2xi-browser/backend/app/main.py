import hmac
import json
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from . import admin, auth
from .auth import current_user
from .config import settings
from .manager import SessionLimit, manager


@asynccontextmanager
async def lifespan(_: FastAPI):
    auth.init_db()
    await manager.startup()
    yield
    await manager.shutdown()


app = FastAPI(title="V2XI Browser API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(auth.router)
app.include_router(admin.router)


class CreateBody(BaseModel):
    start_url: str | None = None
    width: int = 1280
    height: int = 720


def _out(sess):
    return {"id": sess.id, "token": sess.token}


@app.get("/api/health")
async def health():
    return {"ok": True, "sessions": len(manager.sessions), "capacity": settings.max_sessions}


@app.post("/api/sessions")
async def create_session(body: CreateBody, user: dict = Depends(current_user)):
    if not auth.is_verified(user["id"]):
        raise HTTPException(403, "Enter a verification code to use the browser.")
    try:
        sess = await manager.create(user["id"], body.start_url, body.width, body.height)
    except SessionLimit:
        raise HTTPException(503, "All browser slots are busy right now. Try again in a minute.")
    except Exception:
        raise HTTPException(500, "Couldn't start the browser. Try again.")
    return _out(sess)


@app.get("/api/sessions/mine")
async def my_session(user: dict = Depends(current_user)):
    sess = manager.for_owner(user["id"])
    return {"session": _out(sess) if sess else None}


@app.delete("/api/sessions/{sid}")
async def end_session(sid: str, user: dict = Depends(current_user)):
    sess = manager.get(sid)
    if not sess or sess.owner != user["id"]:
        raise HTTPException(404, "Session not found.")
    await manager.destroy(sid, "ended by you")
    return {"ok": True}


@app.websocket("/ws/{sid}")
async def stream(ws: WebSocket, sid: str, token: str = Query(default="")):
    origin = (ws.headers.get("origin") or "").rstrip("/")
    if origin and origin not in settings.allowed_origins:
        await ws.close(code=4403)
        return
    sess = manager.get(sid)
    if not sess or not hmac.compare_digest(sess.token, token):
        await ws.close(code=4401)
        return
    await ws.accept()
    await sess.attach(ws)
    try:
        while True:
            raw = await ws.receive_text()
            if len(raw) > 20000:
                continue
            try:
                msg = json.loads(raw)
            except ValueError:
                continue
            if isinstance(msg, dict):
                await sess.handle(msg)
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        await sess.detach(ws)
