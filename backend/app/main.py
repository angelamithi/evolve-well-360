"""Evolve Well 360 API (FastAPI). Run: uvicorn app.main:app"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .db import Base, engine
from .routers import ai, auth, members

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Creates tables on first start. For later schema changes, add Alembic migrations (see DEPLOY.md).
    Base.metadata.create_all(engine)
    _upgrade()
    yield


def _upgrade():
    # Columns added after the first release. create_all does not add columns to tables that already exist.
    if engine.dialect.name != "postgresql":
        return
    from sqlalchemy import text
    with engine.begin() as c:
        c.execute(text("ALTER TABLE days ADD COLUMN IF NOT EXISTS active INTEGER DEFAULT 0"))
        c.execute(text("ALTER TABLE days ADD COLUMN IF NOT EXISTS src VARCHAR(10) DEFAULT 'manual'"))
        c.execute(text("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS wplan JSON DEFAULT '[]'"))
        c.execute(text("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS diet JSON DEFAULT '{}'"))


app = FastAPI(title="Evolve Well 360 API", version="1.0.0", lifespan=lifespan,
              docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=False,
                   allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Authorization", "Content-Type"])
app.include_router(auth.router)
app.include_router(members.router)
app.include_router(ai.router)


@app.get("/api/health")
def health():
    return {"ok": True}
