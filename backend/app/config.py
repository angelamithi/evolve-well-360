"""Settings, read from environment variables (see deploy/.env.example)."""
import os
from dataclasses import dataclass, field


def _list(name: str, default: str) -> list[str]:
    return [x.strip() for x in os.environ.get(name, default).split(",") if x.strip()]


@dataclass(frozen=True)
class Settings:
    database_url: str = os.environ.get("DATABASE_URL", "sqlite:///./dev.db")
    # Fernet key that encrypts journal entries, messages and clinical notes at rest.
    # Generate with: python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    fernet_key: str = os.environ.get("FERNET_KEY", "")
    gemini_api_key: str = os.environ.get("GEMINI_API_KEY", "")
    gemini_model: str = os.environ.get("GEMINI_MODEL", "gemini-3.8-flash")
    # Optional second model, used when the main one is overloaded (e.g. a "flash-lite" model listed in AI Studio).
    gemini_fallback_model: str = os.environ.get("GEMINI_FALLBACK_MODEL", "")
    timezone: str = os.environ.get("APP_TIMEZONE", "Africa/Nairobi")
    session_days: int = int(os.environ.get("SESSION_DAYS", "30"))
    # Origins allowed to call the API from a browser or app web view.
    # capacitor://localhost = iOS app, https://localhost = Android app.
    cors_origins: list[str] = field(default_factory=lambda: _list(
        "CORS_ORIGINS", "capacitor://localhost,https://localhost,http://localhost,http://localhost:5173"))
    scan_limits: dict = field(default_factory=lambda: {
        "essential": int(os.environ.get("SCAN_LIMIT_ESSENTIAL", "5")),
        "plus": int(os.environ.get("SCAN_LIMIT_PLUS", "30")),
        "premier": int(os.environ.get("SCAN_LIMIT_PREMIER", "50")),
    })
    # Where meal photos are kept (a Docker volume in production)
    media_dir: str = os.environ.get("MEDIA_DIR", "./media")
    # AI coach messages (chat + insights) per member per day, by plan
    coach_limits: dict = field(default_factory=lambda: {
        "essential": int(os.environ.get("COACH_LIMIT_ESSENTIAL", "10")),
        "plus": int(os.environ.get("COACH_LIMIT_PLUS", "40")),
        "premier": int(os.environ.get("COACH_LIMIT_PREMIER", "80")),
    })
    smtp_host: str = os.environ.get("SMTP_HOST", "")
    smtp_port: int = int(os.environ.get("SMTP_PORT", "587"))
    smtp_user: str = os.environ.get("SMTP_USER", "")
    smtp_password: str = os.environ.get("SMTP_PASSWORD", "")
    smtp_from: str = os.environ.get("SMTP_FROM", "Evolve Well <no-reply@evolvewellhealthcare.co.ke>")
    clinic_name: str = os.environ.get("CLINIC_NAME", "Evolve Well Healthcare")


settings = Settings()
