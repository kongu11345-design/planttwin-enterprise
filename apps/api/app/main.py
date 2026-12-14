"""PlantTwin Enterprise FastAPI application."""
from __future__ import annotations

import logging

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import get_settings
from .db import Base, SessionLocal, engine, get_db
from .models import AgentRun, Drawing, Project
from .observability import ObservabilityMiddleware
from .routers import agents, audit, drawings, health, projects, registers, reports, revisions, simulation, thread, twin
from .seed import seed

log = logging.getLogger("planttwin")
settings = get_settings()

app = FastAPI(
    title="PlantTwin Enterprise API",
    version="3.0.0",
    description="P&ID Intelligence 3.0 - four-variable digital twin, virtual PLC, commissioning studio.",
)

app.add_middleware(ObservabilityMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (health.router, projects.router, drawings.router, registers.router, thread.router,
          agents.router, audit.router, revisions.router, simulation.router, reports.router,
          twin.router):
    app.include_router(r)


@app.on_event("startup")
def on_startup() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        project = seed(db)
        # Run the agent workflow once so the audit centre opens with real findings.
        existing = db.scalar(select(AgentRun).where(AgentRun.project_id == project.id))
        if not existing:
            rev_b = db.scalar(select(Drawing).where(
                Drawing.project_id == project.id, Drawing.revision == "B").order_by(Drawing.id.desc()))
            from .agents.agents import run_workflow
            run_workflow(db, project.id, rev_b.id if rev_b else None)
            db.commit()
            log.info("seeded project %s and completed initial agent workflow", project.code)
    finally:
        db.close()


@app.get("/")
def root():
    return {"product": "PlantTwin Enterprise", "version": "3.0.0",
            "docs": "/docs", "health": "/api/health"}


@app.get("/health", include_in_schema=False)
def root_health(db: Session = Depends(get_db)):
    """Alias for platform health probes that hit `/health` rather than `/api/health`.

    Managed platforms (including Infriqa) probe both shapes; the payload is the
    same object the versioned endpoint returns, so a probe never reports a false
    negative just because it omitted the prefix.
    """
    return health.health(db)
