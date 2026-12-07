import os


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


class Settings:
    jwt_secret: str = os.environ.get("JWT_SECRET", "")
    allowed_origins: list[str] = [
        o.strip().rstrip("/")
        for o in os.environ.get("ALLOWED_ORIGINS", "http://localhost:3000").split(",")
        if o.strip()
    ]
    data_dir: str = os.environ.get("DATA_DIR", "/data")
    max_sessions: int = _int("MAX_SESSIONS", 3)
    inactivity_timeout: int = _int("INACTIVITY_TIMEOUT", 300)
    max_lifetime: int = _int("MAX_SESSION_LIFETIME", 3600)
    reconnect_grace: int = _int("RECONNECT_GRACE", 60)
    max_tabs: int = _int("MAX_TABS", 8)
    max_width: int = _int("MAX_WIDTH", 1280)
    max_height: int = _int("MAX_HEIGHT", 800)
    jpeg_quality: int = _int("JPEG_QUALITY", 60)
    new_tab_url: str = os.environ.get("NEW_TAB_URL", "https://www.google.com")
    token_ttl_days: int = _int("TOKEN_TTL_DAYS", 7)
    # Password for the Ctrl+H admin panel. CHANGE THIS in Railway variables.
    admin_password: str = os.environ.get("ADMIN_PASSWORD", "V2 Mod Best")


settings = Settings()

if not settings.jwt_secret:
    # Refuse to run with a guessable secret in production; random per-boot
    # secret keeps local dev working (logins just reset on restart).
    import secrets

    settings.jwt_secret = secrets.token_urlsafe(48)
    print("[v2xi] WARNING: JWT_SECRET not set - using a temporary random secret.")
