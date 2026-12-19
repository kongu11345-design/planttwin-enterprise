"""Optional MongoDB sidecar connection (PyMongo, fully guarded).

PlantTwin's primary store stays SQLAlchemy (``DATABASE_URL``). This module
adds a *lazy, optional* MongoDB client for document-shaped data such as the
1 Hz telemetry archive, simulation run snapshots and report metadata.

Design rules:
* Importing this module never requires ``pymongo`` — the import happens
  inside :func:`_driver` and a missing driver just reports ``driver_missing``.
* Nothing here raises into a request path. Connection errors are logged as a
  one-line warning and the caller gets ``False`` / ``None``.
* No network call happens at import time or in :func:`status`; use
  :func:`ping` or ``tools/mongo_check.py`` to actually test the connection.

Configuration (``apps/api/.env`` or process environment):
    MONGODB_URI=mongodb+srv://user:pass@cluster/planttwin?retryWrites=true&w=majority
    MONGODB_DB=planttwin
    MONGODB_TELEMETRY_ENABLED=true
    MONGODB_TTL_SECONDS=604800
"""
from __future__ import annotations

import logging
import threading
import time
from datetime import datetime, timezone
from typing import Any

from .config import get_settings

log = logging.getLogger("planttwin.mongo")

_LOCK = threading.Lock()
_CLIENT: Any = None
_INDEX_LOCK = threading.Lock()
_INDEX_STATE: dict[str, Any] = {"done": False, "next_try": 0.0}


def _uri() -> str:
    return (get_settings().mongodb_uri or "").strip()


def _driver() -> Any | None:
    """Return the ``pymongo`` module, or ``None`` when it is not installed."""
    try:
        import pymongo  # type: ignore[import-not-found]
        return pymongo
    except Exception:
        return None


def configured() -> bool:
    return bool(_uri())


def telemetry_enabled() -> bool:
    settings = get_settings()
    return bool(configured() and settings.mongodb_telemetry_enabled and _driver() is not None)


def get_client(driver: Any | None = None) -> Any | None:
    """Lazily build one shared MongoClient per process, or None if disabled."""
    global _CLIENT
    uri = _uri()
    if not uri:
        return None
    pymongo = driver or _driver()
    if pymongo is None:
        return None
    with _LOCK:
        if _CLIENT is None:
            _CLIENT = pymongo.MongoClient(
                uri,
                serverSelectionTimeoutMS=3000,
                connectTimeoutMS=3000,
                socketTimeoutMS=5000,
                appname="planttwin-enterprise",
            )
        return _CLIENT


def get_database(client: Any | None = None) -> Any | None:
    db_client = client or get_client()
    if db_client is None:
        return None
    name = (get_settings().mongodb_db or "planttwin").strip() or "planttwin"
    return db_client[name]


def ping(client: Any | None = None) -> bool:
    """Round-trip ``ping`` against the admin database. Never raises."""
    db_client = client or get_client()
    if db_client is None:
        return False
    try:
        db_client.admin.command("ping")
        return True
    except Exception as exc:  # network, auth, IP allow-list, timeout
        log.warning("mongodb ping failed: %s", type(exc).__name__)
        return False


def status() -> dict[str, Any]:
    """Offline configuration state for health endpoints / diagnostics.

    ``configured`` only means URI + driver are present. Call :func:`ping` (or
    ``tools/mongo_check.py``) for a live connectivity check.
    """
    settings = get_settings()
    has_uri = configured()
    has_driver = _driver() is not None
    if not has_uri:
        state = "not_configured"
    elif not has_driver:
        state = "driver_missing"
    else:
        state = "configured"
    return {
        "state": state,
        "configured": has_uri,
        "driver": has_driver,
        "database": (settings.mongodb_db or "planttwin") if has_uri else None,
        "telemetry_enabled": bool(has_uri and has_driver and settings.mongodb_telemetry_enabled),
    }


def ensure_indexes(client: Any | None = None) -> bool:
    """Create the sidecar collections' indexes. Idempotent; never raises.

    * ``live_scans``: compound (project_id, ts) for history queries and a TTL
      index on ``stored_at`` so a 1 Hz archive cannot fill a small cluster.
    * ``simulation_runs``: unique (project_id, run_id) for upserted run records.
    """
    db = get_database(client)
    if db is None:
        return False
    ttl = max(0, int(get_settings().mongodb_ttl_seconds))
    try:
        db.live_scans.create_index([("project_id", 1), ("ts", -1)], name="project_ts")
        if ttl:
            db.live_scans.create_index("stored_at", name="stored_at_ttl", expireAfterSeconds=ttl)
        db.simulation_runs.create_index(
            [("project_id", 1), ("run_id", 1)], name="project_run", unique=True)
        return True
    except Exception as exc:
        log.warning("mongodb index setup failed: %s", type(exc).__name__)
        return False


def _ensure_indexes_once(client: Any | None = None) -> None:
    """Create the sidecar indexes before the first write, once per process.

    A failed attempt (cluster unreachable) is retried at most every 5 minutes
    so the 1 Hz path never pays an index round-trip on every scan. Never raises.
    """
    if _INDEX_STATE["done"]:
        return
    with _INDEX_LOCK:
        if _INDEX_STATE["done"] or time.monotonic() < _INDEX_STATE["next_try"]:
            return
        if ensure_indexes(client):
            _INDEX_STATE["done"] = True
        else:
            _INDEX_STATE["next_try"] = time.monotonic() + 300.0


def record_live_scan(project_id: int, scan: dict[str, Any],
                     client: Any | None = None) -> bool:
    """Best-effort mirror of one 1 Hz scan into ``live_scans``. Never raises."""
    if not telemetry_enabled() and client is None:
        return False
    db = get_database(client)
    if db is None:
        return False
    try:
        _ensure_indexes_once(client)
        doc = dict(scan)
        doc["project_id"] = int(project_id)
        doc["stored_at"] = datetime.now(timezone.utc)
        db.live_scans.insert_one(doc)
        return True
    except Exception as exc:
        log.warning("mongodb live scan insert failed: %s", type(exc).__name__)
        return False


def record_simulation_run(project_id: int, run: dict[str, Any],
                          client: Any | None = None) -> bool:
    """Best-effort upsert of one simulation run snapshot into ``simulation_runs``.

    Keyed on ``(project_id, run_id)`` so recording the same run again updates the
    document instead of appending duplicates. Independent of
    ``MONGODB_TELEMETRY_ENABLED`` (which only gates the 1 Hz scan mirror): this
    runs whenever a URI and the driver are both present. Never raises.
    """
    if client is None and (not configured() or _driver() is None):
        return False
    db = get_database(client)
    if db is None:
        return False
    try:
        _ensure_indexes_once(client)
        doc = dict(run)
        run_id = str(doc.get("run_id") or "")
        if not run_id:
            return False
        doc["project_id"] = int(project_id)
        doc["run_id"] = run_id
        doc["updated_at"] = datetime.now(timezone.utc)
        db.simulation_runs.update_one(
            {"project_id": int(project_id), "run_id": run_id},
            {"$set": doc},
            upsert=True,
        )
        return True
    except Exception as exc:
        log.warning("mongodb simulation run upsert failed: %s", type(exc).__name__)
        return False


def close() -> None:
    """Close the cached client (useful on shutdown / in tests)."""
    global _CLIENT
    with _LOCK:
        if _CLIENT is not None:
            try:
                _CLIENT.close()
            except Exception:
                pass
            _CLIENT = None
