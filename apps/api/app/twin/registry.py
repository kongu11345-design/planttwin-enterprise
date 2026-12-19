"""Process-local registry of live simulation runs.

The simulator router owns the run lifecycle; the live-telemetry endpoint needs
to find the newest run for a project and, when the simulator tab is closed, keep
that run advancing with wall-clock time. Both live in the same process, so the
registry lives here instead of inside a router — importing ``routers.simulation``
from the twin package would create an import cycle.

Threading: FastAPI runs sync endpoints in a worker thread. ``_LOCK`` guards the
dict, ``_STEP_LOCK`` serialises stepping so a simulator tick and a live scan
cannot integrate the same plant at the same time.
"""
from __future__ import annotations

import threading
import time

from .process import Plant

_LOCK = threading.Lock()
_STEP_LOCK = threading.Lock()
_RUNS: dict[str, Plant] = {}
_SEEN: dict[str, float] = {}
_MAX_RUNS = 12


def remember(plant: Plant) -> None:
    with _LOCK:
        _RUNS[plant.run.run_id] = plant
        _SEEN[plant.run.run_id] = time.monotonic()
        while len(_RUNS) > _MAX_RUNS:
            oldest = next(iter(_RUNS))
            _RUNS.pop(oldest, None)
            _SEEN.pop(oldest, None)


def touch(run_id: str) -> None:
    with _LOCK:
        if run_id in _RUNS:
            _SEEN[run_id] = time.monotonic()


def get(run_id: str) -> Plant | None:
    with _LOCK:
        return _RUNS.get(run_id)


def forget(run_id: str) -> None:
    with _LOCK:
        _RUNS.pop(run_id, None)
        _SEEN.pop(run_id, None)


def live_ids() -> list[str]:
    with _LOCK:
        return list(_RUNS.keys())


def latest_for_project(project_id: int) -> tuple[Plant | None, float]:
    """Newest *running* run for a project plus seconds since it was last driven.

    A running run always wins, so the live views follow the simulator the
    operator is watching. A paused run is deliberately skipped: holding the
    simulator must hold only the simulator scene, not freeze live telemetry on
    every other page, so the ambient wall-clock plant keeps ticking instead.
    """
    now = time.monotonic()
    with _LOCK:
        for run_id in reversed(_RUNS):
            plant = _RUNS[run_id]
            if plant.run.project_id != project_id or not plant.run.running:
                continue
            return plant, now - _SEEN.get(run_id, 0.0)
    return None, 0.0


def step_plant(plant: Plant, n: int = 1, speed: float = 1.0) -> dict:
    with _STEP_LOCK:
        return plant.step(n=n, speed=speed)
