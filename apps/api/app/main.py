"""PlantTwin Enterprise FastAPI application."""
from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from .config import get_settings
from .db import Base, SessionLocal, engine
from .models import AgentRun, Drawing, Project
from .observability import ObservabilityMiddleware
from .routers import agents, audit, drawings, health, projects, registers, reports, revisions, simulation, thread
from .seed import seed

log = logging.getLogger("planttwin")
settings = get_settings()

app = FastAPI(
    title="PlantTwin Enterprise API",
    version="2.0.0",
    description="P&ID Intelligence 2.0 — industrial digital thread, agent auditing, simulation, reporting.",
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
          agents.router, audit.router, revisions.router, simulation.router, reports.router):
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
    return {"product": "PlantTwin Enterprise", "version": "2.0.0",
            "docs": "/docs", "health": "/api/health"}
