"""Request timing + structured logging middleware and in-process metrics."""
from __future__ import annotations

import json
import logging
import time
import uuid
from collections import deque
from threading import Lock

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

log = logging.getLogger("planttwin")
logging.basicConfig(level=logging.INFO, format="%(message)s")

_lock = Lock()
_latencies: deque[float] = deque(maxlen=500)
_path_counts: dict[str, int] = {}
_errors = 0
_requests = 0


class ObservabilityMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        global _errors, _requests
        rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
        start = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception as exc:  # noqa: BLE001
            elapsed = (time.perf_counter() - start) * 1000
            with _lock:
                _errors += 1
                _requests += 1
                _latencies.append(elapsed)
            log.error(json.dumps({"event": "error", "request_id": rid, "path": request.url.path,
                                  "ms": round(elapsed, 2), "error": type(exc).__name__}))
            raise
        elapsed = (time.perf_counter() - start) * 1000
        with _lock:
            _requests += 1
            _latencies.append(elapsed)
            _path_counts[request.url.path] = _path_counts.get(request.url.path, 0) + 1
            if response.status_code >= 500:
                _errors += 1
        response.headers["x-request-id"] = rid
        log.info(json.dumps({"event": "request", "request_id": rid, "method": request.method,
                             "path": request.url.path, "status": response.status_code,
                             "ms": round(elapsed, 2)}))
        return response


def snapshot() -> dict:
    with _lock:
        vals = sorted(_latencies)
        n = len(vals)
        def pct(p: float) -> float:
            if not n:
                return 0.0
            idx = min(n - 1, int(round((p / 100.0) * (n - 1))))
            return round(vals[idx], 2)
        return {
            "requests_total": _requests,
            "errors_total": _errors,
            "latency_ms_p50": pct(50),
            "latency_ms_p95": pct(95),
            "latency_ms_max": round(vals[-1], 2) if vals else 0.0,
            "top_paths": sorted(_path_counts.items(), key=lambda kv: kv[1], reverse=True)[:10],
            "samples": n,
        }
