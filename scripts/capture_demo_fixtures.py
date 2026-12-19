"""Capture a static snapshot of the running PlantTwin API for the standalone
GitHub Pages live demo.

The public Pages site must open and keep ticking with no backend attached, so
it ships:

  * ``apps/web/public/demo/fixtures.json``      - every GET response the SPA
    asks for, keyed by canonical path + query;
  * ``apps/web/public/demo/live-baseline.json`` - one ``/twin/live`` scan that
    the browser-side 1 Hz generator continues from;
  * ``apps/web/public/demo/drawings/...``       - P&ID PDFs and page renders;
  * ``apps/web/public/demo/reports/...``        - one sample of each report kind;
  * ``apps/web/public/demo/manifest.json``      - asset paths and sizes.

Run it with the API up on 127.0.0.1:8000 (same workstation that serves the
prototype):

    python scripts/capture_demo_fixtures.py
"""
from __future__ import annotations

import json
import shutil
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit

API = "http://127.0.0.1:8000"
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "apps" / "web" / "public" / "demo"
REPORTS_DIR = ROOT / "apps" / "api" / "data" / "reports"

# Query parameters that the browser demo normalizes away before lookup, so a
# single captured response serves every slider/seconds value the UI can send.
DROP_PARAMS = {
    "run_id",
}
DROP_IF_SUFFIX = {
    "/twin/alarms": {"seconds"},
    "/twin/efficiency": {"seconds", "pump_efficiency", "tariff"},
    "/twin/efficiency/compare": {"seconds", "pump_efficiency", "tariff"},
    "/tags": {"q"},
    "/equipment": {"q"},
    "/catalog": {"q", "category"},
}


def canonical_key(url_path: str) -> str:
    """Same canonical key the static-demo fetch interceptor computes."""
    sp = urlsplit(url_path)
    p = sp.path
    if p.startswith("/api"):
        p = p[4:]
    drop = set(DROP_PARAMS)
    for suffix, extra in DROP_IF_SUFFIX.items():
        if p.endswith(suffix):
            drop |= extra
    if "/twin/replay/scenario/" in p:
        drop.add("seconds")
    pairs = sorted(
        (k, v) for k, v in parse_qsl(sp.query, keep_blank_values=True)
        if v != "" and k not in drop
    )
    q = urlencode(pairs)
    return f"{p}?{q}" if q else p


def fetch(path: str, timeout: float = 60.0) -> tuple[int, str, bytes]:
    req = urllib.request.Request(API + path, headers={"Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.headers.get("Content-Type", ""), r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get("Content-Type", ""), e.read()


def fetch_json(path: str):
    status, _, raw = fetch(path)
    if status != 200:
        raise RuntimeError(f"{path} -> HTTP {status}")
    return json.loads(raw)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    fixtures: dict[str, object] = {}
    skipped: list[str] = []
    total_bytes = 0

    def store(path: str):
        nonlocal total_bytes
        key = canonical_key(path)
        if key in fixtures:
            return
        status, _, raw = fetch(path)
        if status != 200:
            skipped.append(f"{key} ({status})")
            return
        try:
            value = json.loads(raw)
        except Exception:
            skipped.append(f"{key} (non-json)")
            return
        fixtures[key] = value
        total_bytes += len(raw)

    # ---- discover ids -----------------------------------------------------
    scenarios = [s["id"] for s in fetch_json("/api/projects/1/sim/scenarios")["scenarios"]]
    tags = [t["tag"] for t in fetch_json("/api/projects/1/tags")]
    instruments = fetch_json("/api/projects/1/twin/instruments")["instruments"]
    inst_tags = [i["tag"] for i in instruments]
    drawings = fetch_json("/api/projects/1/drawings")
    traces = fetch_json("/api/projects/1/twin/replay/traces")["traces"]
    topo_nodes = [
        n["tag"] for n in fetch_json("/api/projects/1/twin/topology?scenario=normal")["graph"]["nodes"]
    ]
    print(f"scenarios={len(scenarios)} tags={len(tags)} instruments={len(inst_tags)} "
          f"drawings={len(drawings)} traces={len(traces)} nodes={len(topo_nodes)}")

    # ---- fixed endpoints --------------------------------------------------
    for p in (
        "/api/projects", "/api/projects/1/dashboard", "/api/projects/1/drawings",
        "/api/projects/1/tags", "/api/projects/1/equipment", "/api/catalog",
        "/api/thread/1/coverage", "/api/projects/1/agents/runs",
        "/api/projects/1/findings", "/api/projects/1/audit?limit=200",
        "/api/projects/1/audit?limit=25", "/api/projects/1/revisions",
        "/api/projects/1/simulations", "/api/ops/metrics", "/api/health",
        "/api/projects/1/sim/scenarios", "/api/projects/1/sim/runs",
        "/api/projects/1/twin/instruments", "/api/projects/1/twin/cause-effect",
        "/api/projects/1/twin/loops", "/api/projects/1/twin/loops/configs",
        "/api/projects/1/twin/commissioning/workflow",
        "/api/projects/1/twin/commissioning/acceptance",
        "/api/projects/1/twin/commissioning/punch",
        "/api/projects/1/twin/calibration",
        "/api/projects/1/twin/sensor-health",
        "/api/projects/1/twin/work-orders",
        "/api/projects/1/twin/training",
        "/api/projects/1/twin/health",
        "/api/projects/1/twin/library",
        "/api/projects/1/twin/replay/traces",
        "/api/projects/1/twin/topology/validate",
        "/api/projects/1/twin/efficiency/compare?seconds=300",
        "/api/projects/1/twin/live",
    ):
        store(p)

    # ---- per-tag endpoints ------------------------------------------------
    for tag in sorted(set(tags) | set(inst_tags)):
        store(f"/api/thread/1/{tag}")

    for tag in inst_tags:
        for phase in ("as-found", "as-left"):
            store(f"/api/projects/1/twin/calibration/{tag}?phase={phase}")
        for kind in ("loop-check", "stroke", "pump"):
            store(f"/api/projects/1/twin/commissioning/{kind}?tag={tag}")

    # ---- per-scenario endpoints ------------------------------------------
    for sid in scenarios:
        store(f"/api/projects/1/twin/plc?scenario={sid}")
        store(f"/api/projects/1/twin/plc/sequences?scenario={sid}")
        store(f"/api/projects/1/twin/alarms?scenario={sid}&seconds=120")
        store(f"/api/projects/1/twin/topology?scenario={sid}")
        store(f"/api/projects/1/twin/replay/scenario/{sid}?seconds=240")
        store(f"/api/projects/1/twin/efficiency?scenario={sid}&seconds=300")

    # ---- topology traces (normal scenario, every node + direction) -------
    for node in topo_nodes:
        for direction in ("both", "upstream", "downstream"):
            store(f"/api/projects/1/twin/topology/trace?tag={node}&direction={direction}&scenario=normal")

    # ---- replay traces by id ---------------------------------------------
    for t in traces:
        store(f"/api/projects/1/twin/replay/traces/{t['id']}")

    # ---- per-drawing extractions -----------------------------------------
    for d in drawings:
        store(f"/api/drawings/{int(d['id'])}/extractions")

    # ---- canned POST responses for the loop lab --------------------------
    def store_post(path: str, payload: dict):
        key = "__post:" + canonical_key(path)
        req = urllib.request.Request(
            API + path, data=json.dumps(payload).encode(), method="POST",
            headers={"Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                fixtures[key] = json.loads(r.read())
        except Exception as exc:  # noqa: BLE001
            skipped.append(f"{key} ({exc})")

    store_post("/api/projects/1/twin/loops/simulate", {
        "loop": "FIC-101", "tuning": {"kp": 1.6, "ki": 0.18, "kd": 0.0},
        "step_to": 60.0, "seconds": 180,
    })
    store_post("/api/projects/1/twin/loops/compare", {
        "loop": "FIC-101",
        "a": {"kp": 1.6, "ki": 0.18, "kd": 0.0},
        "b": {"kp": 1.0, "ki": 0.08, "kd": 0.0},
        "step_to": 60.0, "seconds": 180,
    })

    # ---- binaries: drawings ----------------------------------------------
    assets: dict[str, object] = {"drawing_files": {}, "drawing_pages": {}, "reports": {}}
    drawings_root = OUT / "drawings"
    if drawings_root.exists():
        shutil.rmtree(drawings_root)
    for d in drawings:
        did = int(d["id"])
        sub = drawings_root / str(did)
        sub.mkdir(parents=True, exist_ok=True)
        status, ctype, raw = fetch(f"/api/drawings/{did}/file")
        if status == 200 and raw:
            ext = "pdf" if "pdf" in ctype else ("png" if "png" in ctype else "bin")
            name = f"file.{ext}"
            (sub / name).write_bytes(raw)
            assets["drawing_files"][str(did)] = f"demo/drawings/{did}/{name}"
        status, _, pages_raw = fetch(f"/api/drawings/{did}/pages")
        if status == 200:
            pages = json.loads(pages_raw)
            page_map: dict[str, str] = {}
            for pg in pages:
                n = int(pg["page_number"])
                st, ct, img = fetch(f"/api/drawings/{did}/pages/{n}/render")
                if st == 200 and img:
                    ext = "png" if "png" in ct else ("jpg" if "jpeg" in ct or "jpg" in ct else "bin")
                    name = f"page-{n}.{ext}"
                    (sub / name).write_bytes(img)
                    page_map[str(n)] = f"demo/drawings/{did}/{name}"
            assets["drawing_pages"][str(did)] = page_map

    # ---- binaries: sample report files (latest of each kind) -------------
    reports_out = OUT / "reports"
    if reports_out.exists():
        shutil.rmtree(reports_out)
    reports_out.mkdir(parents=True, exist_ok=True)
    for kind in ("pdf", "xlsx", "pptx"):
        if not REPORTS_DIR.exists():
            break
        candidates = sorted(REPORTS_DIR.glob(f"*.{kind}"), key=lambda p: p.stat().st_mtime, reverse=True)
        if not candidates:
            continue
        src = candidates[0]
        dst = reports_out / f"engineering-package.{kind}"
        shutil.copyfile(src, dst)
        assets["reports"][kind] = {
            "filename": src.name,
            "bytes": dst.stat().st_size,
            "path": f"demo/reports/engineering-package.{kind}",
        }

    # ---- write outputs ----------------------------------------------------
    baseline = fixtures.get("/projects/1/twin/live")
    assert isinstance(baseline, dict), "live baseline missing"
    (OUT / "live-baseline.json").write_text(json.dumps(baseline), encoding="utf-8")

    fixture_bytes = json.dumps(fixtures, separators=(",", ":")).encode("utf-8")
    (OUT / "fixtures.json").write_bytes(fixture_bytes)

    manifest = {
        "captured_at": datetime.now(timezone.utc).isoformat(),
        "fixture_count": len(fixtures),
        "fixture_bytes": len(fixture_bytes),
        "scenarios": scenarios,
        "assets": assets,
        "skipped": skipped,
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    print(f"fixtures: {len(fixtures)} keys, {len(fixture_bytes)/1024:.0f} KiB (raw responses {total_bytes/1024:.0f} KiB)")
    print(f"skipped: {len(skipped)}")
    for s in skipped[:20]:
        print("  skip", s)
    print("assets:", json.dumps({k: len(v) if hasattr(v, '__len__') else v for k, v in assets.items()}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
