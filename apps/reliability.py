"""Local project catalog, online snapshots and a single-process generation queue."""
import hashlib
import math
import os
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
from contextvars import copy_context
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import JSONResponse

from packages import providers, studio

router = APIRouter(prefix="/v1")
worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="generation")


@contextmanager
def catalog():
    studio.DATA.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(studio.DATA / "catalog.sqlite", timeout=10)) as db, db:
        db.row_factory = sqlite3.Row
        db.executescript("""
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, archived INTEGER DEFAULT 0);
            INSERT OR IGNORE INTO projects(id,name) VALUES ('default','Studio');
            CREATE TABLE IF NOT EXISTS snapshots (
                id TEXT PRIMARY KEY, project TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY, project TEXT, operation TEXT, fingerprint TEXT,
                status TEXT, error TEXT, result BLOB, created TEXT DEFAULT CURRENT_TIMESTAMP);
            CREATE TABLE IF NOT EXISTS job_usage (
                job TEXT PRIMARY KEY, provider TEXT, model TEXT, estimate_usd REAL);
            CREATE INDEX IF NOT EXISTS by_project ON jobs(project, created);
        """)
        yield db


def project_exists(key):
    if key != "default":
        with catalog() as db:
            if not db.execute("SELECT 1 FROM projects WHERE id=? AND archived=0", (key,)).fetchone():
                return False
    return True


@router.get("/projects")
def projects():
    with catalog() as db:
        return [dict(r) for r in db.execute("SELECT * FROM projects ORDER BY rowid")]


def title(name):
    if not 1 <= len(name.strip()) <= 80:
        raise HTTPException(422, "Invalid project name")
    return name.strip()


def snapshot(key):
    return studio.DATA / "backups" / (key + ".sqlite")


def copy_db(source, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(destination)) as dest:
        source.backup(dest)
        if dest.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise HTTPException(409, "Backup verification failed")


@router.post("/projects")
def create(name: str, backup: str = "", duplicate: bool = False):
    name = title(name)
    key = uuid4().hex
    path = studio.DATA / "projects" / key / "studio.sqlite"
    with catalog() as db:
        if backup:
            if not db.execute("SELECT 1 FROM snapshots WHERE id=? AND project=?",
                              (backup, studio.PROJECT.get())).fetchone() or not snapshot(backup).is_file():
                raise HTTPException(404, "Unknown backup")
            with closing(sqlite3.connect(snapshot(backup))) as source:
                copy_db(source, path)
        elif duplicate:
            with closing(studio.db()) as source:
                copy_db(source, path)
        db.execute("INSERT INTO projects(id,name) VALUES (?,?)", (key, name))
    return {"id": key, "name": name}


@router.post("/projects/{key}")
def update(key: str, name: str | None = None, archived: bool | None = None):
    if archived and key in ("default", studio.PROJECT.get()):
        raise HTTPException(409, "Switch projects before archiving")
    with catalog() as db:
        if not db.execute("UPDATE projects SET name=coalesce(?,name), archived=coalesce(?,archived) WHERE id=?",
                          (title(name) if name is not None else None, archived, key)).rowcount:
            raise HTTPException(404, "Unknown project")
    return {"id": key}


@router.get("/backups")
def backups():
    with catalog() as db:
        return [dict(r) for r in db.execute(
            "SELECT id,created FROM snapshots WHERE project=? ORDER BY rowid DESC", (studio.PROJECT.get(),))]


@router.post("/backups")
def backup():
    key = uuid4().hex
    with closing(studio.db()) as source:
        copy_db(source, snapshot(key))
    with catalog() as db:
        db.execute("INSERT INTO snapshots(id,project) VALUES (?,?)", (key, studio.PROJECT.get()))
    return {"id": key}


def startup_backup():
    """Keep seven daily startup copies per project, independent of manual snapshots."""
    with catalog() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS daily (
            project TEXT, day TEXT, id TEXT, PRIMARY KEY(project, day))""")
        day = db.execute("SELECT date('now')").fetchone()[0]
        active = list(db.execute("SELECT id FROM projects WHERE archived=0"))
    for (project,) in active:
        file = (studio.DATA if project == "default" else studio.DATA / "projects" / project) / "studio.sqlite"
        if not file.is_file():
            continue
        with catalog() as db:
            if db.execute("SELECT 1 FROM daily WHERE project=? AND day=?", (project, day)).fetchone():
                continue
            key = uuid4().hex
            with closing(sqlite3.connect(file)) as source:
                copy_db(source, snapshot(key))
            db.execute("INSERT INTO snapshots(id,project) VALUES (?,?)", (key, project))
            db.execute("INSERT INTO daily VALUES (?,?,?)", (project, day, key))
            expired = list(db.execute("SELECT id FROM daily WHERE project=? ORDER BY day DESC LIMIT -1 OFFSET 7",
                                      (project,)))
            for (old,) in expired:
                db.execute("DELETE FROM snapshots WHERE id=?", (old,))
                db.execute("DELETE FROM daily WHERE id=?", (old,))
        for (old,) in expired:
            snapshot(old).unlink(missing_ok=True)


def stop_waiting():
    with catalog() as db:
        db.execute("UPDATE jobs SET status='interrupted',error='interrupted' WHERE status='queued'")


def recover():
    # Never replay a potentially billed operation after a process restart.
    with catalog() as db:
        db.execute("UPDATE jobs SET status='interrupted',error='interrupted' WHERE status IN ('queued','running')")


def execute(key, work):
    with catalog() as db:
        if not db.execute("UPDATE jobs SET status='running' WHERE id=? AND status='queued'", (key,)).rowcount:
            return
    def record(provider, model):
        try:
            estimate = float(os.getenv("OMS_ESTIMATED_USD_PER_IMAGE", ""))
        except ValueError:
            estimate = None
        if estimate is not None and (not math.isfinite(estimate) or estimate < 0):
            estimate = None
        with catalog() as db:
            db.execute("INSERT INTO job_usage VALUES (?,?,?,?)", (key, provider, model, estimate))

    token = providers.on_dispatch.set(record)
    try:
        result = work().body
        status, error = "completed", None
    except HTTPException as exc:
        result, status, error = None, "failed", str(exc.detail)
    except Exception:
        result, status, error = None, "failed", "generation_failed"
    finally:
        providers.on_dispatch.reset(token)
    with catalog() as db:
        db.execute("UPDATE jobs SET status=?,error=?,result=? WHERE id=? AND status='running'",
                   (status, error, result, key))


def submit(request: Request, body: bytes, work):
    key = request.headers.get("Idempotency-Key")
    if key is None:
        return work()
    if len(key) != 32 or any(c not in "0123456789abcdef" for c in key):
        raise HTTPException(422, "Invalid job ID")
    fingerprint = hashlib.sha256(str(request.url).encode() + b"\0" + body).hexdigest()
    project = studio.PROJECT.get()
    with catalog() as db:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute("SELECT project,fingerprint FROM jobs WHERE id=?", (key,)).fetchone()
        if existing:
            if tuple(existing) != (project, fingerprint):
                raise HTTPException(409, "Job ID already used")
        else:
            if db.execute("SELECT count(*) FROM jobs WHERE status='queued'").fetchone()[0] >= 16:
                raise HTTPException(429, "Queue full")
            db.execute("INSERT INTO jobs(id,project,operation,fingerprint,status) VALUES (?,?,?,?,'queued')",
                       (key, project, request.url.path, fingerprint))
    if not existing:
        worker.submit(copy_context().run, execute, key, work)
    return JSONResponse({"id": key}, status_code=202)


@router.get("/jobs")
def jobs():
    with catalog() as db:
        return [dict(r) for r in db.execute(
            """SELECT id,operation,status,error,created,provider,model,estimate_usd FROM jobs
               LEFT JOIN job_usage ON job=id WHERE project=? ORDER BY jobs.rowid DESC LIMIT 100""",
            (studio.PROJECT.get(),))]


@router.get("/jobs/{key}")
def job(key: str, result: bool = False):
    with catalog() as db:
        row = db.execute("SELECT id,status,error FROM jobs WHERE id=? AND project=?",
                         (key, studio.PROJECT.get())).fetchone()
        if not row:
            raise HTTPException(404, "Unknown job")
        if result:
            if row["status"] != "completed":
                raise HTTPException(409, "Result unavailable")
            return Response(db.execute("SELECT result FROM jobs WHERE id=?", (key,)).fetchone()[0],
                            media_type="image/png")
        return dict(row)


@router.post("/jobs/{key}/cancel")
def cancel(key: str):
    with catalog() as db:
        if not db.execute("UPDATE jobs SET status='cancelled' WHERE id=? AND project=? AND status='queued'",
                          (key, studio.PROJECT.get())).rowcount:
            raise HTTPException(409, "Job already started")
    return {"id": key, "status": "cancelled"}
