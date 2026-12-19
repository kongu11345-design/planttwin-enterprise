"""Publish apps/web/dist (built with `npm run build:static`) to the orphan
``gh-pages`` branch of kongu11345-design/planttwin-enterprise and enable GitHub
Pages for it.

Usage (after `npm run build:static` in apps/web):

    python scripts/publish_gh_pages.py            # publish dist + enable Pages
    python scripts/publish_gh_pages.py --no-push  # just report Pages status
    python scripts/publish_gh_pages.py --update-api-base https://xxx.trycloudflare.com

The token is read from %LOCALAPPDATA%\\planttwin-live\\config.json (githubToken)
or GITHUB_TOKEN and is never printed. Only the temp staging git repo receives
the build output; the working tree is untouched.
"""
from __future__ import annotations

import base64
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

OWNER = "kongu11345-design"
REPO = "planttwin-enterprise"
BRANCH = "gh-pages"
ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "apps" / "web" / "dist-static"


def load_token() -> str:
    cfg = Path(os.environ.get("LOCALAPPDATA", "")) / "planttwin-live" / "config.json"
    if cfg.exists():
        try:
            tok = json.loads(cfg.read_text(encoding="utf-8-sig")).get("githubToken")
            if tok:
                return str(tok)
        except Exception:
            pass
    tok = os.environ.get("GITHUB_TOKEN")
    if not tok:
        raise SystemExit("no GitHub token in config.json or GITHUB_TOKEN")
    return tok


def api(method: str, path: str, token: str, body: dict | None = None) -> tuple[int, object]:
    url = f"https://api.github.com{path}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("User-Agent", "planttwin-pages-publisher")
    req.add_header("Accept", "application/vnd.github+json")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=45) as r:
            raw = r.read().decode("utf-8")
            return r.status, (json.loads(raw) if raw.strip() else {})
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw


def run_git(args: list[str], cwd: Path, env: dict[str, str] | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["git", *args], cwd=str(cwd), env=env, text=True,
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
    )


# SPA routes from apps/web/src/App.tsx. GitHub Pages answers an unknown path
# with 404.html, which boots the app but with HTTP 404 (and some link previews,
# proxies and in-app browsers refuse to render it). Publishing each route as a
# real directory with a copy of index.html makes /dashboard, /live-data, ...
# return 200 (via a trailing-slash redirect) on a direct open.
ROUTES = (
    "landing", "login", "dashboard", "live-data", "plant", "simulator", "loops",
    "alarms", "pid", "registers", "library", "thread", "revisions", "documents",
    "commissioning", "plc", "calibration", "sensor-health", "cause-effect", "flow",
    "replay", "efficiency", "agents", "audit", "maintenance", "training",
    "reports", "ops", "settings",
)


def add_route_dirs(stage: Path) -> int:
    index = stage / "index.html"
    for route in ROUTES:
        target = stage / route / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(index, target)
    return len(ROUTES)


def publish_dist(token: str) -> None:
    if not (DIST / "index.html").exists():
        raise SystemExit(f"{DIST}/index.html missing - run `npm run build:static` in apps/web first")
    stage = Path(tempfile.gettempdir()) / "opencode" / "ghpages-stage"
    if stage.exists():
        shutil.rmtree(stage)
    shutil.copytree(DIST, stage)
    n_routes = add_route_dirs(stage)
    # Make sure git does not skip the dotfiles we need on Pages.
    for args in (
        ["init", "-b", BRANCH],
        ["config", "user.name", "kongu11345-design"],
        ["config", "user.email", "kongu11345@gmail.com"],
        ["add", "-A", "--force"],
        ["commit", "-m", "deploy: standalone GitHub Pages live demo (static build + in-tab 1 Hz telemetry engine)"],
    ):
        res = run_git(args, stage)
        if res.returncode != 0:
            raise SystemExit(f"git {' '.join(args)} failed:\n{res.stdout[-2000:]}")
    pair = base64.b64encode(f"x-access-token:{token}".encode()).decode()
    env = dict(os.environ)
    env["GIT_TERMINAL_PROMPT"] = "0"
    # Push with the auth header passed on the command line only (never stored in
    # the staging repo config or printed).
    res = run_git(
        ["-c", "credential.helper=", "-c", f"http.extraHeader=Authorization: basic {pair}",
         "push", "--force", f"https://github.com/{OWNER}/{REPO}.git", f"HEAD:refs/heads/{BRANCH}"],
        stage, env=env,
    )
    if res.returncode != 0:
        raise SystemExit(f"git push failed:\n{res.stdout[-2000:]}")
    head = run_git(["rev-parse", "--short", "HEAD"], stage).stdout.strip()
    files = sum(1 for _ in stage.rglob("*") if _.is_file())
    print(f"pushed {files} files ({n_routes} SPA route dirs + 404.html) to {OWNER}/{REPO}:{BRANCH} at {head}")


def update_api_base(token: str, url: str) -> None:
    """Update api-base.json on gh-pages via the Contents API (no rebuild)."""
    path = f"/repos/{OWNER}/{REPO}/contents/api-base.json?ref={BRANCH}"
    status, cur = api("GET", path, token)
    sha = cur.get("sha") if isinstance(cur, dict) else None
    content = json.dumps({"url": url.rstrip("/")}) + "\n"
    body = {
        "message": f"chore: point demo backend at current tunnel {url}",
        "content": base64.b64encode(content.encode()).decode(),
        "branch": BRANCH,
    }
    if sha:
        body["sha"] = sha
    st, out = api("PUT", f"/repos/{OWNER}/{REPO}/contents/api-base.json", token, body)
    if st not in (200, 201):
        raise SystemExit(f"api-base.json update failed: HTTP {st} {str(out)[:300]}")
    print(f"api-base.json updated on {BRANCH}: {url}")


def ensure_pages(token: str) -> dict:
    st, pages = api("GET", f"/repos/{OWNER}/{REPO}/pages", token)
    want = {"source": {"branch": BRANCH, "path": "/"}}
    if st == 200 and isinstance(pages, dict):
        src = pages.get("source") or {}
        if src.get("branch") != BRANCH or src.get("path") != "/":
            st2, out = api("PUT", f"/repos/{OWNER}/{REPO}/pages", token, want)
            print(f"pages update -> HTTP {st2}")
            if st2 == 200 and isinstance(out, dict):
                pages = out
        else:
            print(f"pages already configured on {BRANCH}/ (status={pages.get('status')})")
    elif st == 404:
        st2, out = api("POST", f"/repos/{OWNER}/{REPO}/pages", token, want)
        print(f"pages create -> HTTP {st2}")
        if st2 not in (200, 201):
            raise SystemExit(f"pages create failed: HTTP {st2} {str(out)[:400]}")
        pages = out if isinstance(out, dict) else {}
    else:
        raise SystemExit(f"pages GET failed: HTTP {st} {str(pages)[:300]}")
    # Trigger a fresh build if one is not already running.
    stb, outb = api("POST", f"/repos/{OWNER}/{REPO}/pages/builds", token, {})
    print(f"pages build request -> HTTP {stb}")
    return pages


def wait_built(token: str, timeout_s: float = 240.0) -> dict:
    deadline = time.time() + timeout_s
    last = ""
    while time.time() < deadline:
        st, pages = api("GET", f"/repos/{OWNER}/{REPO}/pages", token)
        if st == 200 and isinstance(pages, dict):
            status = str(pages.get("status") or "")
            if status != last:
                print(f"pages status: {status}  url={pages.get('html_url')}")
                last = status
            if status == "built":
                return pages
        time.sleep(6)
    print("pages build still not reported 'built' before timeout")
    st, pages = api("GET", f"/repos/{OWNER}/{REPO}/pages", token)
    return pages if isinstance(pages, dict) else {}


def main() -> int:
    token = load_token()
    args = sys.argv[1:]
    if "--no-push" not in args:
        publish_dist(token)
    if "--update-api-base" in args:
        idx = args.index("--update-api-base")
        update_api_base(token, args[idx + 1])
    if "--no-push" not in args or "--ensure" in args:
        ensure_pages(token)
    if "--no-wait" not in args:
        pages = wait_built(token)
        print(json.dumps({
            "html_url": pages.get("html_url"),
            "status": pages.get("status"),
            "source": pages.get("source"),
            "https_enforced": pages.get("https_enforced"),
            "build_type": pages.get("build_type"),
        }, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
