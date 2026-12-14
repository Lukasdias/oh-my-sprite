"""Single-user workspace shared by the web app and stdio clients."""
from contextvars import ContextVar
import json
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from uuid import uuid4

from PIL import Image
from .pixel import convert

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.getenv("OMS_DATA", ROOT / "data")).resolve()
LIMIT = 20 * 1024**2


PROJECT = ContextVar("project", default="default")


def folder():
    key = PROJECT.get()
    return DATA if key == "default" else DATA / "projects" / key


SCHEMA_VERSION = 2


def db():
    folder().mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(folder() / "studio.sqlite", timeout=10)
    connection.row_factory = sqlite3.Row
    version = connection.execute("PRAGMA user_version").fetchone()[0]
    if version > SCHEMA_VERSION:
        connection.close()
        raise sqlite3.DatabaseError("Newer workspace schema")
    if version == SCHEMA_VERSION:
        columns = {row[1] for row in connection.execute("PRAGMA table_info(clips)")}
        if {"playback", "holds"} <= columns:
            return connection
    connection.executescript("""
        CREATE TABLE IF NOT EXISTS assets (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, original BLOB NOT NULL
        );
        CREATE TABLE IF NOT EXISTS versions (
            id TEXT PRIMARY KEY, asset TEXT NOT NULL, settings TEXT NOT NULL,
            png BLOB NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS layer_documents (
            version TEXT NOT NULL, view INTEGER NOT NULL, document BLOB NOT NULL,
            PRIMARY KEY (version, view)
        );
        CREATE TABLE IF NOT EXISTS clips (
            id TEXT PRIMARY KEY, source TEXT NOT NULL, parent TEXT,
            action TEXT NOT NULL, direction TEXT NOT NULL, fps INTEGER NOT NULL,
            png BLOB NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS clip_source ON clips(source);
        CREATE TABLE IF NOT EXISTS tilesets (
            id TEXT PRIMARY KEY, parent TEXT, kind TEXT NOT NULL, size INTEGER NOT NULL,
            terrains TEXT NOT NULL, png BLOB NOT NULL, seams TEXT NOT NULL,
            colors INTEGER NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS tilemaps (
            id TEXT PRIMARY KEY, tileset TEXT NOT NULL, parent TEXT,
            width INTEGER NOT NULL, height INTEGER NOT NULL, terrain TEXT NOT NULL,
            created TEXT DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS tilemap_set ON tilemaps(tileset);
    """)
    # Serialize upgrades even when MCP and HTTP open the same old file.
    connection.execute("BEGIN IMMEDIATE")
    # Workspaces created before playback settings keep their clips as loops.
    columns = {row[1] for row in connection.execute("PRAGMA table_info(clips)")}
    with connection:
        if "playback" not in columns:
            connection.execute("ALTER TABLE clips ADD COLUMN playback TEXT NOT NULL DEFAULT 'loop'")
        if "holds" not in columns:
            connection.execute("ALTER TABLE clips ADD COLUMN holds TEXT")
        if connection.execute("PRAGMA user_version").fetchone()[0] < SCHEMA_VERSION:
            connection.execute(f"PRAGMA user_version={SCHEMA_VERSION}")
    return connection


def render(data=None, *, name="Artwork", asset_id=None, master_id=None, concept=None, parent_id=None, **options):
    if asset_id is not None:
        if data is not None:
            raise ValueError("Choose one source")
        data = read(asset_id, original=True)
    if not data:
        raise ValueError("Choose a PNG or JPEG")
    try:
        png, report = convert(data, **options)
    except (OSError, SyntaxError, Image.DecompressionBombError) as exc:
        raise ValueError("Cannot decode image. Choose a valid static PNG or JPEG.") from exc

    if parent_id:
        parent = history(parent_id)[0]
        if (parent["width"], parent["height"], parent["name"]) != (report["width"], report["height"], name):
            raise ValueError("Incompatible sprite revision")
        if master_id and parent.get("master_id") not in (None, master_id):
            raise ValueError("Different approved front")
        report["parent_id"] = parent_id
    if master_id:
        report["master_id"] = master_id
    version = uuid4().hex
    with closing(db()) as con, con:
        if concept is not None:
            report["concept_id"] = uuid4().hex
            con.execute("INSERT INTO assets VALUES (?,?,?)",
                        (report["concept_id"], "Concept", concept))
        if asset_id is None:
            asset_id = uuid4().hex
            con.execute("INSERT INTO assets VALUES (?,?,?)",
                        (asset_id, name.strip()[:100] or "Artwork", data))
        con.execute("INSERT INTO versions (id,asset,settings,png) VALUES (?,?,?,?)",
                    (version, asset_id, json.dumps(report), png))
    return history(version)[0]


def history(version=None, limit=50):
    query = """SELECT v.id,v.asset AS asset_id,a.name,v.settings,v.created
               FROM versions v JOIN assets a ON a.id=v.asset"""
    if version:
        query += " WHERE v.id=?"
    with closing(db()) as con:
        rows = con.execute(query + " ORDER BY v.rowid DESC LIMIT ?",
                           (version, 1) if version else (limit,)).fetchall()
    return [dict(id=r["id"], asset_id=r["asset_id"], name=r["name"],
                 created=r["created"], **json.loads(r["settings"])) for r in rows]


def read(key, original=False):
    sql = "SELECT original FROM assets WHERE id=?" if original else "SELECT png FROM versions WHERE id=?"
    with closing(db()) as con:
        row = con.execute(sql, (key,)).fetchone()
    if row is None:
        raise KeyError("Unknown image")
    return row[0]
