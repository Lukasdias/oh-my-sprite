"""Per-view editable layers. Render the export from validated pixels on save."""
import base64
import json
import zlib
from contextlib import closing
from io import BytesIO

from PIL import Image

from . import edit, studio, turn


def source(version, view):
    parent = studio.history(version)[0]
    sheet = parent["name"].startswith("Turntable")
    size = (parent["width"] // 8 if sheet else parent["width"], parent["height"])
    if size not in turn.SIZES or view not in (range(1, 8) if sheet else (0,)):
        raise ValueError("Choose an editable sprite view")
    return size


def read(version, view):
    source(version, view)
    with closing(studio.db()) as db:
        row = db.execute("SELECT document FROM layer_documents WHERE version=? AND view=?",
                         (version, view)).fetchone()
    return json.loads(zlib.decompress(row[0])) if row else None


def save(version, view, layers):
    w, h = source(version, view)
    if not 1 <= len(layers) <= 12:
        raise ValueError("Use 1 to 12 layers")
    merged = Image.new("RGBA", (w, h))
    for layer in layers:
        data = base64.b64decode(layer["rgba"], validate=True)
        if len(data) != w * h * 4 or not set(data[3::4]) <= {0, 255}:
            raise ValueError("Use fully opaque or fully transparent pixels at the original size")
        if layer["visible"]:
            merged.alpha_composite(Image.frombytes("RGBA", (w, h), data))
    if not merged.getbbox():
        raise ValueError("No visible pixels")
    output = turn.decode(studio.read(version))
    output.paste(merged, (view * w, 0))
    png = BytesIO()
    output.save(png, "PNG")
    document = zlib.compress(json.dumps(layers).encode())
    return edit.revise(version, png.getvalue(), layers=(view, document))
