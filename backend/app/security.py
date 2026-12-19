import hashlib
import hmac
import logging
import secrets
import time
from collections import defaultdict, deque
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from cryptography.fernet import Fernet, InvalidToken

from .config import settings

log = logging.getLogger("evolve")
_ph = PasswordHasher()
TZ = ZoneInfo(settings.timezone)

if settings.fernet_key:
    _fernet = Fernet(settings.fernet_key.encode())
else:  # development only: data encrypted with a throwaway key is unreadable after restart
    if not settings.database_url.startswith("sqlite"):
        # On the real server a temporary key would make every message, journal and note unreadable after a restart,
        # and each worker process would use a different one. Refuse to start instead.
        raise RuntimeError("FERNET_KEY is not set in deploy/.env. Generate one (see DEPLOY.md) and restart.")
    log.warning("FERNET_KEY not set: using a temporary key (development only).")
    _fernet = Fernet(Fernet.generate_key())


def now() -> datetime:
    return datetime.now(timezone.utc)


def today() -> date:
    return datetime.now(TZ).date()


def hash_password(pw: str) -> str:
    return _ph.hash(pw)


def verify_password(h: str, pw: str) -> bool:
    try:
        return _ph.verify(h, pw)
    except VerificationError:
        return False
    except Exception:
        return False


def new_token() -> tuple[str, str]:
    t = secrets.token_urlsafe(32)
    return t, sha256(t)


def sha256(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


def session_expiry() -> datetime:
    return now() + timedelta(days=settings.session_days)


def enc(s: str) -> str:
    return _fernet.encrypt(s.encode()).decode()


def dec(s: str) -> str:
    try:
        return _fernet.decrypt(s.encode()).decode()
    except InvalidToken:
        return "[unreadable]"


class RateLimiter:
    """Small in-process limiter (per worker) for sign-in and reset attempts."""

    def __init__(self, limit: int, window_s: int):
        self.limit, self.window = limit, window_s
        self.hits: dict[str, deque] = defaultdict(deque)

    def hit(self, key: str) -> bool:
        q, t = self.hits[key], time.monotonic()
        while q and t - q[0] > self.window:
            q.popleft()
        if len(q) >= self.limit:
            return False
        q.append(t)
        return True


login_limiter = RateLimiter(10, 15 * 60)
reset_limiter = RateLimiter(5, 60 * 60)


# Signed links for meal photos: an <img> cannot send the sign-in token, so each link carries
# an expiry and a signature instead. Links last 24 hours; the app gets fresh ones on every load.
_photo_key = hashlib.sha256(b"evolve-photos:" + (settings.fernet_key or secrets.token_hex(16)).encode()).digest()


def photo_sig(pid: str, exp: int) -> str:
    return hmac.new(_photo_key, f"{pid}.{exp}".encode(), hashlib.sha256).hexdigest()[:32]


def photo_url(pid: str) -> str:
    exp = int(time.time()) + 24 * 3600
    exp -= exp % 3600  # same link for an hour, so phones can cache it
    return f"/api/photos/{pid}?exp={exp}&sig={photo_sig(pid, exp)}"


def photo_ok(pid: str, exp: int, sig: str) -> bool:
    return exp >= time.time() and hmac.compare_digest(photo_sig(pid, exp), sig)
