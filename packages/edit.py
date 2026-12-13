"""Sprite revisions: manual pixel edits, AI effects and pixel density changes.

Every accepted change becomes a new version linked to its parent. Originals stay untouched.
"""
import json
from contextlib import closing
from hashlib import sha256
from io import BytesIO
from uuid import uuid4

from PIL import Image

from . import studio, turn
from .pixel import convert

EFFECTS = {
    "none": "",
    "glow": "Add a soft magical rim glow around the silhouette in one accent color.",
    "fire": "Add small stylized pixel-art flames rising around the silhouette.",
    "ice": "Add frost: ice crystals on the shoulders and edges, cold blue highlights.",
    "lightning": "Add crackling electric sparks arcing close around the body.",
    "shadow": "Add a dark purple shadow aura with wisps around the silhouette.",
    "poison": "Add toxic green drips and small bubbles around the character.",
    "holy": "Add warm golden holy light: bright rim light and a few small sparkles.",
    "worn": "Make the character battle-worn: scuffs, frayed cloth edges, small bandages. No gore.",
}
COLORS = 32


def size(text):
    try:
        value = tuple(int(n) for n in text.lower().split("x"))
    except ValueError:
        value = ()
    if value not in turn.SIZES:
        raise ValueError("Choose 64x96, 96x144 or 128x192")
    return value


def upscale(sprite):
    """Nearest-neighbour enlargement so image models can read each art pixel."""
    factor = max(1, 768 // sprite.height)
    out = BytesIO()
    sprite.resize((sprite.width * factor, sprite.height * factor),
                  Image.Resampling.NEAREST).save(out, "PNG")
    return out.getvalue()


def prompt(effect, notes, current, target):
    if effect not in EFFECTS:
        raise ValueError("Unknown effect")
    notes = " ".join(notes.split())[:300]
    if effect == "none" and target == current and not notes:
        raise ValueError("Choose an effect, a higher density or describe the change")
    (cw, ch), (tw, th) = current, target
    grid = (f"Redraw at a higher pixel density: {tw}x{th} pixels instead of {cw}x{ch}. "
            "Keep the same design and use the extra pixels for finer detail in the face, hair, "
            f"clothing folds and highlights. Every art pixel is a crisp square on a {tw}x{th} grid."
            if target != current else
            f"Keep the {cw}x{ch} pixel grid. Every art pixel stays a crisp square on that grid.")
    return "\n".join(line for line in [
        "Edit this pixel-art game sprite. The reference is enlarged with nearest-neighbour scaling.",
        EFFECTS[effect],
        f"Artist notes: {notes}" if notes else "",
        grid,
        "LOCKED: same character, identity, pose, facing, camera view, proportions and outfit. "
        "Do not turn, mirror, re-pose, crop or move the character.",
        f"One full-body character, transparent background, clear margin. At most {COLORS} colors, "
        "dark outlines. No text, ground shadow, frame or background.",
    ] if line)


def enhance(source, effect="none", target="", notes=""):
    """Request one candidate. Returns an unsaved PNG already sampled to the target grid."""
    record = studio.history(source)[0]
    sprite = turn.decode(studio.read(source))
    if record["name"].startswith("Turntable") or sprite.size not in turn.SIZES:
        raise ValueError("Choose a single 64x96, 96x144 or 128x192 sprite")
    goal = size(target) if target else sprite.size
    if goal[0] < sprite.width:
        raise ValueError("Pixel density can only increase")
    text = prompt(effect, notes, sprite.size, goal)
    data = turn.edit(upscale(sprite), text, "1024x1536")
    x, y, r, b = turn.bounds(turn.decode(data))
    png, _ = convert(data, width=goal[0], height=goal[1], colors=COLORS, crop=[x, y, r-x, b-y])
    return png


def reference(version):
    """Reference for turntable generation. Edited fronts send their pixels, not the old drawing."""
    record = studio.history(version)[0]
    if record.get("edit"):
        return upscale(turn.decode(studio.read(version)))
    return studio.read(record["asset_id"], original=True)


def revise(parent_id, data, kind="pixels", effect="none", *, layers=None):
    parent = studio.history(parent_id)[0]
    old = turn.decode(studio.read(parent_id))
    new = turn.decode(data)
    sheet = parent["name"].startswith("Turntable")
    if new.size != old.size:
        if sheet or old.size not in turn.SIZES or new.size not in turn.SIZES:
            raise ValueError("Keep the sprite size or choose a supported pixel density")
    alpha = set(new.getchannel("A").get_flattened_data())
    if not alpha <= {0, 255}:
        raise ValueError("Use fully opaque or fully transparent pixels")
    if 255 not in alpha:
        raise ValueError("No visible pixels")
    if sheet:
        w = old.width // 8
        if new.crop((0, 0, w, old.height)).tobytes() != old.crop((0, 0, w, old.height)).tobytes():
            raise ValueError("The approved front is locked. Edit the front sprite instead")
    # Hidden RGB is normalized so identical visible pixels hash identically.
    pixels = [p if p[3] else (0, 0, 0, 0) for p in new.get_flattened_data()]
    limit = parent.get("colors") or COLORS
    colors = {p[:3] for p in pixels if p[3]}
    if len(colors) > limit:
        raise ValueError(f"Use at most {limit} colors")
    new.putdata(pixels)
    out = BytesIO()
    new.save(out, "PNG")
    png = out.getvalue()
    keep = {k: v for k, v in parent.items() if k not in ("id", "asset_id", "name", "created")}
    report = dict(keep, algorithm="edit-v1", edit=kind, effect=effect if kind == "effect" else None,
                  width=new.width, height=new.height, crop=None, parent_id=parent_id,
                  input_sha256=sha256(data).hexdigest(), output_sha256=sha256(png).hexdigest(),
                  visible_colors=len(colors), warnings=None)
    report = {k: v for k, v in report.items() if v is not None}
    version = uuid4().hex
    with closing(studio.db()) as con, con:
        con.execute("INSERT INTO versions (id,asset,settings,png) VALUES (?,?,?,?)",
                    (version, parent["asset_id"], json.dumps(report), png))
        if layers is not None:
            view, document = layers
            con.execute("""INSERT INTO layer_documents(version,view,document)
                           SELECT ?,view,document FROM layer_documents WHERE version=? AND view<>?""",
                        (version, parent_id, view))
            con.execute("INSERT INTO layer_documents VALUES(?,?,?)", (version, view, document))
    return studio.history(version)[0]
