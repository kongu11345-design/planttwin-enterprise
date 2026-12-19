#!/usr/bin/env python
"""MongoDB Atlas connectivity check for PlantTwin Enterprise.

Run from apps/api (or anywhere with PYTHONPATH pointing at apps/api):

    set MONGODB_URI=mongodb+srv://planttwin_app:...@cluster/planttwin?...
    python tools/mongo_check.py
    python tools/mongo_check.py --write-test

The script reads MONGODB_URI / MONGODB_DB from the environment (a local
apps/api/.env is loaded too when python-dotenv is available or the variables
are already exported by your shell). Secrets are masked in all output.

Exit codes:
    0  connection verified
    2  MONGODB_URI is not set
    3  pymongo is not installed (pip install -r requirements-mongo.txt)
    4  connection / authentication / permission check failed
"""
from __future__ import annotations

import argparse
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote_plus, urlsplit, urlunsplit

API_ROOT = Path(__file__).resolve().parents[1]
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))


def _load_dotenv() -> None:
    """Load apps/api/.env into os.environ without overriding real env vars."""
    env_path = API_ROOT / ".env"
    if not env_path.exists():
        return
    try:
        from dotenv import dotenv_values  # type: ignore[import-not-found]
        values = dotenv_values(env_path)
        for key, value in values.items():
            if value is not None and key not in os.environ:
                os.environ[key] = value
        return
    except Exception:
        pass
    # Minimal fallback parser for KEY=VALUE lines.
    try:
        for raw in env_path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value
    except Exception:
        pass


def mask_uri(uri: str) -> str:
    """Hide the password in a Mongo URI for safe logging."""
    if "://" not in uri:
        return uri
    try:
        parts = urlsplit(uri)
        if parts.password is None:
            return uri
        host = parts.hostname or ""
        port = f":{parts.port}" if parts.port else ""
        netloc = f"{parts.username}:***@{host}{port}"
        return urlunsplit((parts.scheme, netloc, parts.path, parts.query, parts.fragment))
    except Exception:
        return re.sub(r"://([^/:@]+):([^@]+)@", r"://\1:***@", uri)


def main() -> int:
    parser = argparse.ArgumentParser(description="Check a MongoDB connection for PlantTwin Enterprise.")
    # Defaults are resolved AFTER _load_dotenv(); evaluating os.environ here would
    # ignore MONGODB_URI / MONGODB_DB from apps/api/.env.
    parser.add_argument("--uri", default="",
                        help="MongoDB connection string (default: MONGODB_URI)")
    parser.add_argument("--db", default="",
                        help="Database name (default: MONGODB_DB or planttwin)")
    parser.add_argument("--write-test", action="store_true",
                        help="insert, read and delete a canary document in _healthcheck")
    parser.add_argument("--timeout-ms", type=int, default=6000,
                        help="server selection / connect timeout in ms (default 6000)")
    args = parser.parse_args()

    _load_dotenv()
    uri = (args.uri or os.environ.get("MONGODB_URI", "")).strip()
    db_name = (args.db or os.environ.get("MONGODB_DB", "planttwin")).strip() or "planttwin"

    if not uri:
        print("MONGODB_URI is not set.")
        print("Set it in apps/api/.env (see docs/mongodb-setup.md) or in this shell:")
        print('  $env:MONGODB_URI = "mongodb+srv://planttwin_app:PASSWORD@cluster/planttwin?retryWrites=true&w=majority"')
        print("For a local container: mongodb://127.0.0.1:27017/planttwin")
        return 2

    print("URI :", mask_uri(uri))
    print("DB  :", db_name)

    try:
        import pymongo  # type: ignore[import-not-found]
    except Exception:
        print("pymongo is not installed. From apps/api run:")
        print("  python -m pip install -r requirements-mongo.txt")
        return 3

    if uri.startswith("mongodb+srv://"):
        try:
            import dns.resolver  # noqa: F401  (dnspython is required for SRV lookup)
        except Exception:
            print("dnspython is missing; install pymongo[srv] instead of plain pymongo.")
            return 3

    client = None
    try:
        client = pymongo.MongoClient(
            uri,
            serverSelectionTimeoutMS=args.timeout_ms,
            connectTimeoutMS=args.timeout_ms,
            socketTimeoutMS=max(args.timeout_ms, 8000),
            appname="planttwin-mongo-check",
        )
        client.admin.command("ping")
        info = client.server_info()
        print("pymongo :", getattr(pymongo, "__version__", "?"))
        print("server  :", info.get("version", "?"))
        db = client[db_name]
        try:
            names = sorted(db.list_collection_names())
            print("collections:", ", ".join(names) if names else "(none yet)")
        except Exception as exc:
            print("collections: (not listable with this user's role:", type(exc).__name__ + ")")

        if args.write_test:
            collection = db["_healthcheck"]
            doc_id = "planttwin-connectivity-check"
            now = datetime.now(timezone.utc)
            collection.replace_one(
                {"_id": doc_id},
                {"_id": doc_id, "source": "tools/mongo_check.py", "checked_at": now},
                upsert=True,
            )
            found = collection.find_one({"_id": doc_id})
            if not found or found.get("source") != "tools/mongo_check.py":
                print("write-test: FAILED (document not found after upsert)")
                return 4
            collection.delete_one({"_id": doc_id})
            print("write-test: OK (upserted, read back and deleted _healthcheck canary)")
        print("RESULT: connection OK")
        return 0
    except Exception as exc:
        name = type(exc).__name__
        message = str(exc).splitlines()[0][:300] if str(exc) else ""
        print(f"RESULT: connection FAILED ({name}: {message})")
        low = (name + " " + message).lower()
        if "auth" in low or "credential" in low:
            print("Hint: check the database username/password. URL-encode special characters with urllib.parse.quote_plus.")
        elif "serverselectiontimeout" in low or "timeout" in low or "dns" in low or "srv" in low or "connection" in low:
            print("Hint: local MongoDB - is the service running? Get-Service MongoDB; Test-NetConnection 127.0.0.1 -Port 27017")
            print("      Atlas - Network Access IP allow-list, cluster paused/resuming, or DNS/SRV blocked on this network.")
        elif "tls" in low or "ssl" in low:
            print("Hint: mongodb+srv uses TLS by default; check the system clock and corporate TLS proxy.")
        return 4
    finally:
        if client is not None:
            try:
                client.close()
            except Exception:
                pass


if __name__ == "__main__":
    raise SystemExit(main())
