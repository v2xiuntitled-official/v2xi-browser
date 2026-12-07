"""Network guard: stops remote browsers from reaching private/internal addresses."""
import asyncio
import ipaddress
import socket
import time
from urllib.parse import urlparse

_BLOCKED_SUFFIXES = (".localhost", ".local", ".internal", ".lan", ".home.arpa", ".railway.internal")
_cache: dict[str, tuple[float, bool]] = {}
_TTL = 30.0


def _ip_is_public(ip: ipaddress._BaseAddress) -> bool:
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return ip.is_global and not ip.is_multicast


async def host_allowed(host: str) -> bool:
    host = (host or "").strip("[]").lower().rstrip(".")
    if not host or host == "localhost" or host.endswith(_BLOCKED_SUFFIXES):
        return False
    try:
        return _ip_is_public(ipaddress.ip_address(host))
    except ValueError:
        pass

    now = time.monotonic()
    hit = _cache.get(host)
    if hit and now - hit[0] < _TTL:
        return hit[1]

    try:
        loop = asyncio.get_running_loop()
        infos = await asyncio.wait_for(
            loop.getaddrinfo(host, None, type=socket.SOCK_STREAM), timeout=5
        )
        ips = {ipaddress.ip_address(i[4][0]) for i in infos}
        ok = bool(ips) and all(_ip_is_public(ip) for ip in ips)
    except Exception:
        ok = False

    if len(_cache) > 2000:
        _cache.clear()
    _cache[host] = (now, ok)
    return ok


async def url_allowed(url: str) -> bool:
    try:
        p = urlparse(url)
    except ValueError:
        return False
    scheme = p.scheme.lower()
    if scheme in ("data", "blob", "about"):
        return True
    if scheme not in ("http", "https", "ws", "wss"):
        return False
    return await host_allowed(p.hostname or "")
