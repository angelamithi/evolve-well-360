import logging
import smtplib
import ssl
from email.message import EmailMessage

from .config import settings

log = logging.getLogger("evolve")


def send(to: str, subject: str, body: str) -> None:
    if not settings.smtp_host:
        log.warning("SMTP not configured; email to %s not sent: %s", to, subject)
        return
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = settings.smtp_from, to, subject
    msg.set_content(body)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as s:
            s.starttls(context=ssl.create_default_context())
            if settings.smtp_user:
                s.login(settings.smtp_user, settings.smtp_password)
            s.send_message(msg)
    except Exception:  # never reveal mail failures to the caller
        log.exception("Email to %s failed", to)
