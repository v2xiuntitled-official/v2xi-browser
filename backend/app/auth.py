"""Small email+password auth backed by SQLite. Passwords are hashed with scrypt."""
import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import time
from collections import defaultdict, deque
from contextlib import closing

import jwt
from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel

from .config import settings

router = APIRouter(prefix="/api/auth", tags=["auth"])

_db_path = ""
EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s]{2,}$")
USER_RE = re.compile(r"^[A-Za-z0-9_]{3,24}$")


def init_db() -> None:
    global _db_path
    for base in (settings.data_dir, "/tmp"):
        try:
            os.makedirs(base, exist_ok=True)
            path = os.path.join(base, "v2xi.db")
            with closing(sqlite3.connect(path)) as c:
                c.execute(
                    """CREATE TABLE IF NOT EXISTS users(
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        username TEXT UNIQUE NOT NULL,
                        email TEXT UNIQUE NOT NULL,
                        pw TEXT NOT NULL,
                        created REAL NOT NULL)"""
                )
                c.execute(
                    """CREATE TABLE IF NOT EXISTS codes(
                        code TEXT PRIMARY KEY,
                        uses INTEGER NOT NULL DEFAULT 0,
                        created REAL NOT NULL)"""
                )
                cols = [r[1] for r in c.execute("PRAGMA table_info(users)")]
                if "code" not in cols:
                    c.execute("ALTER TABLE users ADD COLUMN code TEXT")
                c.commit()
            _db_path = path
            print(f"[v2xi] accounts database: {path}")
            return
        except OSError:
            continue
    raise RuntimeError("No writable location for the accounts database")


def _conn() -> sqlite3.Connection:
    c = sqlite3.connect(_db_path, timeout=10)
    c.row_factory = sqlite3.Row
    return c


def _hash(password: str) -> str:
    salt = secrets.token_bytes(16)
    h = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt${salt.hex()}${h.hex()}"


def _verify(password: str, stored: str) -> bool:
    try:
        _, salt, h = stored.split("$")
        calc = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1, dklen=32)
        return hmac.compare_digest(calc.hex(), h)
    except Exception:
        return False


def _token(user_id: int, username: str) -> str:
    now = int(time.time())
    return jwt.encode(
        {"sub": str(user_id), "name": username, "iat": now, "exp": now + settings.token_ttl_days * 86400},
        settings.jwt_secret,
        algorithm="HS256",
    )


# --- very small in-memory rate limiter (per IP) ---
_hits: dict[str, deque] = defaultdict(deque)


def _rate_limit(request: Request, limit: int = 12, window: int = 300, bucket: str = "auth") -> None:
    ip = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip() or (
        request.client.host if request.client else "?"
    )
    q = _hits[f"{bucket}:{ip}"]
    now = time.monotonic()
    while q and now - q[0] > window:
        q.popleft()
    if len(q) >= limit:
        raise HTTPException(429, "Too many attempts. Try again in a few minutes.")
    q.append(now)


class SignupBody(BaseModel):
    username: str
    email: str
    password: str


class LoginBody(BaseModel):
    email: str
    password: str


def normalize_code(raw: str) -> str:
    return re.sub(r"[^A-Za-z0-9-]", "", raw or "").upper()


def is_verified(uid: int) -> bool:
    """A user is verified only while the code they used still exists."""
    with closing(_conn()) as c:
        row = c.execute("SELECT 1 FROM users u JOIN codes k ON k.code = u.code WHERE u.id=?", (uid,)).fetchone()
    return bool(row)


def _user_out(row: sqlite3.Row) -> dict:
    return {"id": row["id"], "username": row["username"], "email": row["email"], "verified": is_verified(row["id"])}


@router.post("/signup")
def signup(body: SignupBody, request: Request):
    _rate_limit(request)
    username, email = body.username.strip(), body.email.strip().lower()
    if not USER_RE.match(username):
        raise HTTPException(400, "Username must be 3-24 characters: letters, numbers, underscore.")
    if not EMAIL_RE.match(email):
        raise HTTPException(400, "Enter a valid email address.")
    if len(body.password) < 8 or len(body.password) > 128:
        raise HTTPException(400, "Password must be 8-128 characters.")
    try:
        with closing(_conn()) as c:
            cur = c.execute(
                "INSERT INTO users(username,email,pw,created) VALUES(?,?,?,?)",
                (username, email, _hash(body.password), time.time()),
            )
            c.commit()
            uid = cur.lastrowid
    except sqlite3.IntegrityError:
        raise HTTPException(409, "That username or email is already registered.")
    return {"token": _token(uid, username), "user": {"id": uid, "username": username, "email": email, "verified": False}}


@router.post("/login")
def login(body: LoginBody, request: Request):
    _rate_limit(request)
    with closing(_conn()) as c:
        row = c.execute("SELECT * FROM users WHERE email=?", (body.email.strip().lower(),)).fetchone()
    if not row or not _verify(body.password, row["pw"]):
        raise HTTPException(401, "Incorrect email or password.")
    return {"token": _token(row["id"], row["username"]), "user": _user_out(row)}


def decode_token(token: str) -> dict:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Please sign in again.")


def current_user(authorization: str | None = Header(default=None)) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Sign in required.")
    claims = decode_token(authorization[7:].strip())
    if "sub" not in claims:
        raise HTTPException(401, "Sign in required.")
    return {"id": int(claims["sub"]), "username": claims.get("name", "")}


@router.get("/me")
def me(authorization: str | None = Header(default=None)):
    user = current_user(authorization)
    with closing(_conn()) as c:
        row = c.execute("SELECT * FROM users WHERE id=?", (user["id"],)).fetchone()
    if not row:
        raise HTTPException(401, "Account not found. Please sign up again.")
    return {"user": _user_out(row)}


class VerifyBody(BaseModel):
    code: str


@router.post("/verify")
def verify(body: VerifyBody, request: Request, authorization: str | None = Header(default=None)):
    user = current_user(authorization)
    _rate_limit(request, limit=10, window=300, bucket="verify")
    code = normalize_code(body.code)
    with closing(_conn()) as c:
        row = c.execute("SELECT code FROM codes WHERE code=?", (code,)).fetchone()
        if not row:
            raise HTTPException(400, "That code isn't valid. Check it and try again.")
        c.execute("UPDATE users SET code=? WHERE id=?", (code, user["id"]))
        c.execute("UPDATE codes SET uses = uses + 1 WHERE code=?", (code,))
        c.commit()
    return {"verified": True}
