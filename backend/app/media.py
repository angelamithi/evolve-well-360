"""Meal photos on disk: MEDIA_DIR/<member id>/<photo id>.jpg"""
import io
import os
import shutil

from PIL import Image, ImageOps

from . import models as m
from .config import settings
from .security import now


def _dir(uid: str) -> str:
    return os.path.join(settings.media_dir, uid)


def path(uid: str, pid: str) -> str:
    return os.path.join(_dir(uid), pid + ".jpg")


def clean_image(raw: bytes) -> bytes:
    """Re-save as a plain JPEG at most 1280 px: drops location and other hidden data. Raises if not an image."""
    with Image.open(io.BytesIO(raw)) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        im.thumbnail((1280, 1280))
        out = io.BytesIO()
        im.save(out, "JPEG", quality=85, optimize=True)
        return out.getvalue()


def save(db, uid: str, jpeg: bytes) -> str:
    row = m.Photo(user_id=uid, created_at=now())
    db.add(row)
    db.flush()
    os.makedirs(_dir(uid), exist_ok=True)
    with open(path(uid, row.id), "wb") as f:
        f.write(jpeg)
    return row.id


def delete(db, uid: str, pid: str) -> None:
    row = db.get(m.Photo, pid)
    if row and row.user_id == uid:
        db.delete(row)
        try:
            os.remove(path(uid, pid))
        except FileNotFoundError:
            pass


def delete_all(uid: str) -> None:
    shutil.rmtree(_dir(uid), ignore_errors=True)
