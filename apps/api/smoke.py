"""Live smoke test against the FastAPI app with a fresh temp database."""
import os
import sys
import tempfile
from pathlib import Path

API_ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(API_ROOT))

tmp = Path(tempfile.mkdtemp())
os.environ["DATABASE_URL"] = f"sqlite:///{tmp/'test.db'}"
os.environ["UPLOAD_DIR"] = str(tmp / "uploads")
os.environ["REPORT_DIR"] = str(tmp / "reports")

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402

with TestClient(app) as client:
    h = client.get("/api/health")
    print("health", h.status_code, h.json())
    projects = client.get("/api/projects").json()
    print("projects", [(p["id"], p["code"]) for p in projects])
    pid = projects[0]["id"]
    dash = client.get(f"/api/projects/{pid}/dashboard").json()
    print("dashboard metrics", dash["metrics"])
    drawings = client.get(f"/api/projects/{pid}/drawings").json()
    print("drawings", [(d["id"], d["revision"], d["page_count"]) for d in drawings])
    rev_a = next(d for d in drawings if d["revision"] == "A")
    exts = client.get(f"/api/drawings/{rev_a['id']}/extractions").json()
    print("extractions", len(exts), sorted({e['tag'] for e in exts})[:8])
    tags = client.get(f"/api/projects/{pid}/tags").json()
    print("tags", len(tags))
    findings = client.get(f"/api/projects/{pid}/findings").json()
    print("findings", len(findings), sorted({f['issue_category'] for f in findings}))
    runs = client.get(f"/api/projects/{pid}/agents/runs").json()
    print("agent runs", [(r["status"], len(r["steps"] or [])) for r in runs])
    thread = client.get(f"/api/thread/{pid}/PT-101").json()
    print("thread nodes", len(thread["nodes"]), "edges", len(thread["edges"]))
    sim = client.post(f"/api/projects/{pid}/simulate", json={"scenario": "pump_trip", "steps": 40}).json()
    print("sim alarms", [a["code"] for a in sim["alarms"]])
    cat = client.get("/api/catalog").json()
    print("catalog items", len(cat))
    for kind in ("pdf", "xlsx", "pptx"):
        r = client.post(f"/api/projects/{pid}/reports/{kind}")
        print("report", kind, r.status_code, r.json().get("bytes"))
    ops = client.get("/api/ops/metrics").json()
    print("ops data", ops["data"])
print("SMOKE OK")
