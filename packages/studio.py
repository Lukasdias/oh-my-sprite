"""Single-user workspace shared by the web app and stdio clients."""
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


def db():
    DATA.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DATA / "studio.sqlite", timeout=10)
    connection.row_factory = sqlite3.Row
    connection.executescript("""
        CREATE TABLE IF NOT EXISTS assets (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, original BLOB NOT NULL
        );
        CREATE TABLE IF NOT EXISTS versions (
            id TEXT PRIMARY KEY, asset TEXT NOT NULL, settings TEXT NOT NULL,
            png BLOB NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP
        );
    """)
    return connection


def render(data=None, *, name="Artwork", asset_id=None, master_id=None, concept=None, **options):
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


def history(version=None):
    query = """SELECT v.id,v.asset AS asset_id,a.name,v.settings,v.created
               FROM versions v JOIN assets a ON a.id=v.asset"""
    if version:
        query += " WHERE v.id=?"
    with closing(db()) as con:
        rows = con.execute(query + " ORDER BY v.rowid DESC LIMIT 50",
                           (version,) if version else ()).fetchall()
    return [dict(id=r["id"], asset_id=r["asset_id"], name=r["name"],
                 created=r["created"], **json.loads(r["settings"])) for r in rows]


def read(key, original=False):
    sql = "SELECT original FROM assets WHERE id=?" if original else "SELECT png FROM versions WHERE id=?"
    with closing(db()) as con:
        row = con.execute(sql, (key,)).fetchone()
    if row is None:
        raise KeyError("Unknown image")
    return row[0]
