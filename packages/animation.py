"""Fixed-grid clips. All poses use one transform and the source palette."""
import json
from contextlib import closing
from io import BytesIO
from uuid import uuid4

from PIL import Image

from . import studio, turn

POSES = {
    "idle": ("neutral", "inhale", "raised shoulders", "exhale"),
    "walk": ("foot A contacts", "weight on A", "B passes A", "A heel lifts",
             "foot B contacts", "weight on B", "A passes B", "B heel lifts"),
    "run": ("foot A lands, B trailing", "A compresses, B knee drives",
            "A pushes off, B knee high", "airborne, B reaches ahead",
            "foot B lands, A trailing", "B compresses, A knee drives",
            "B pushes off, A knee high", "airborne, A reaches ahead"),
    "jump": ("anticipation crouch, knees bent, arms back", "push off, legs extend, arms swing up",
             "rising, knees tuck", "apex, highest point", "falling, legs reach down",
             "landing contact on the original floor line", "absorb impact, deepest crouch",
             "recover to neutral stance"),
    "attack": ("ready guard", "anticipation, wind up", "full wind-up, weight back",
               "strike starts, weight shifts forward", "impact, full extension",
               "follow-through", "recoil", "return to ready guard"),
    "hurt": ("neutral", "hit reaction, torso recoils without turning",
             "staggered, off balance", "recover toward neutral"),
}

# Looping actions repeat. One-shot actions play once and hold the last frame.
PLAYBACK = {"idle": "loop", "walk": "loop", "run": "loop",
            "jump": "once", "attack": "once", "hurt": "once"}
MODES = ("loop", "pingpong", "once")

MOTION = {
    "idle": "Only animate gentle breathing. Feet planted, arms relaxed.",
    "walk": "Walk in place. At least one foot stays planted. Swing opposite arms.",
    "run": "Sprint in place. Bent elbows, opposing arm drive, high knees, two flight phases.",
    "jump": "Vertical jump in place. Leave and return to the same floor line. No forward travel.",
    "attack": "One strike with the weapon or hands shown in the reference. No new weapons, "
              "projectiles or effects.",
    "hurt": "Brief flinch from a hit in front. Keep both feet near their original spot.",
}

STYLES = {
    "idle": {"calm": "relaxed and calm", "alert": "alert, ready stance, slight bounce",
             "tired": "tired, shoulders drooping, slow breaths"},
    "walk": {"casual": "casual relaxed stride", "brisk": "brisk purposeful stride",
             "sneak": "sneaking, crouched, careful steps"},
    "run": {"jog": "light jog, moderate knee lift", "sprint": "full sprint, strong lean into the run"},
    "jump": {"hop": "small hop, low height", "high": "high powerful jump"},
    "attack": {"slash": "horizontal slash", "thrust": "forward thrust or punch",
               "overhead": "overhead downward strike"},
    "hurt": {"light": "light hit, small recoil", "heavy": "heavy hit, strong recoil"},
}

INTENSITY = {
    "subtle": "Keep movement subtle, small pose changes.",
    "normal": "Use clear readable movement.",
    "strong": "Exaggerate the key poses for readability, without changing proportions.",
}

FACING = {
    "S": "front view, facing the viewer",
    "SE": "front three-quarter view toward screen right",
    "E": "profile facing screen right",
    "NE": "rear three-quarter view toward screen right",
    "N": "back view, facing away from the viewer",
    "NW": "rear three-quarter view toward screen left",
    "W": "profile facing screen left",
    "SW": "front three-quarter view toward screen left",
}


def instructions(action, direction, style="", intensity="normal", notes=""):
    poses = POSES[action]
    facing = FACING[direction]
    columns = len(poses) // 2
    if style and style not in STYLES[action]:
        raise ValueError("Unknown motion style")
    if intensity not in INTENSITY:
        raise ValueError("Unknown intensity")
    notes = " ".join(notes.split())[:300]
    floor = ("The floor line stays fixed; only airborne frames leave it."
             if action in ("run", "jump") else "Keep the floor line fixed.")
    cells = [
        f"Row {i//columns+1}, column {i%columns+1}: {facing}; {pose}."
        for i, pose in enumerate(poses)
    ]
    kind = "seamless loop" if PLAYBACK[action] == "loop" else "one-shot animation"
    return "\n".join(line for line in [
        f"One {action} {kind}, {len(poses)} consecutive frames. {MOTION[action]}",
        f"Motion style: {STYLES[action][style]}." if style else "",
        INTENSITY[intensity],
        f"LOCKED CAMERA AND FACING: {direction} = {facing}. Copy the supplied view in EVERY cell.",
        "Keep head, gaze, chest, hips and feet oriented as in the reference. No turns, "
        "mirroring, direction changes, camera moves or spin. Row 2 continues row 1.",
        "A and B identify the same two anatomical feet throughout, never camera angles.",
        "Keep the silhouette proportions, costume, asymmetrical details, palette and scale. "
        f"Keep the root horizontally centered. {floor} No travel across or down the grid.",
        f"Transparent pixel-art PNG, {columns} equal columns by 2 equal rows. "
        "One full body per cell, clear margins. No text, lines, labels or shadows.",
        *cells,
        f"Artist notes (never override facing, frame count or layout): {notes}" if notes else "",
        "Check each frame against the reference facing, including the row break"
        + (" and loop seam." if kind == "seamless loop" else ".")
        + " Correct any changed view before returning the sheet.",
    ] if line)


def reference(source, direction):
    sprite = turn.decode(studio.read(source))
    if sprite.size in turn.SIZES and direction == "S":
        return sprite
    w, h = sprite.width // 8, sprite.height
    if ((w, h) in turn.SIZES and sprite.width == 8 * w
            and studio.history(source)[0]["name"].startswith("Turntable")):
        x = turn.DIRECTIONS.index(direction) * w
        return sprite.crop((x, 0, x + w, h))
    raise ValueError("Choose a 64x96, 96x144 or 128x192 sprite or a turntable direction")


def png(image):
    out = BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def grid(data, count):
    sheet = turn.decode(data)
    columns = count // 2
    if sheet.width % columns or sheet.height % 2:
        raise ValueError("Uneven animation grid")
    w, h = sheet.width // columns, sheet.height // 2
    cells = []
    for i in range(count):
        x, y = i % columns * w, i // columns * h
        cells.append(sheet.crop((x, y, x + w, y + h)))
    return sheet, cells


def pack(data, sprite, count):
    _, cells = grid(data, count)
    w, h = cells[0].size
    cw, ch = sprite.size
    boxes = [turn.bounds(cell) for cell in cells]
    box = (min(b[0] for b in boxes), min(b[1] for b in boxes),
           max(b[2] for b in boxes), max(b[3] for b in boxes))
    if (w, h) == (cw, ch):
        box = (0, 0, w, h)
    width, height = box[2]-box[0], box[3]-box[1]
    scale = min(cw/width, ch/height)
    size = (max(1, round(width*scale)), max(1, round(height*scale)))
    palette = sorted({p[:3] for p in sprite.get_flattened_data() if p[3]})
    if not 1 <= len(palette) <= 32:
        raise ValueError("Expected 1-32 sprite colors")
    cache = {}
    strip = Image.new("RGBA", (cw*count, ch))
    for i, cell in enumerate(cells):
        tile = cell.crop(box).resize(size, Image.Resampling.NEAREST)
        pixels = []
        for r, g, b, a in tile.get_flattened_data():
            if a < 128:
                pixels.append((0, 0, 0, 0))
                continue
            key = (r, g, b)
            if key not in cache:
                cache[key] = min(palette, key=lambda c: sum((x-y)**2 for x,y in zip(c,key)))
            pixels.append((*cache[key], 255))
        tile.putdata(pixels)
        if not tile.getbbox():
            raise ValueError("Empty animation frame")
        strip.paste(tile, (cw*i + (cw-size[0])//2, ch-size[1]))
    return png(strip)


FIELDS = "id, source, parent, action, direction, fps, playback, holds, created"


def playback(mode, holds, count):
    """Validate playback settings. Holds repeat a frame for 1-8 ticks of 1/fps."""
    if mode not in MODES:
        raise ValueError("Unknown playback mode")
    if holds is None or all(n == 1 for n in holds):
        if holds is not None and len(holds) != count:
            raise ValueError("Expected one hold per frame")
        return mode, None
    if len(holds) != count or any(type(n) is not int or not 1 <= n <= 8 for n in holds):
        raise ValueError("Expected one hold from 1 to 8 per frame")
    return mode, json.dumps(holds)


def record(row):
    clip = dict(row)
    clip["holds"] = json.loads(clip["holds"]) if clip["holds"] else None
    return clip


def history(source):
    with closing(studio.db()) as con:
        return [record(r) for r in con.execute(
            f"SELECT {FIELDS} FROM clips WHERE source=? ORDER BY rowid DESC", (source,))]


def read(clip):
    with closing(studio.db()) as con:
        row = con.execute("SELECT * FROM clips WHERE id=?", (clip,)).fetchone()
    if row is None:
        raise KeyError(clip)
    return row


def save(source, action, direction, fps, data, parent=None, mode=None, holds=None):
    if parent:
        old = read(parent)
        if (old["source"], old["action"], old["direction"]) != (source, action, direction):
            raise ValueError("Incompatible animation revision")
    mode, holds = playback(mode or PLAYBACK[action], holds, len(POSES[action]))
    key = uuid4().hex
    with closing(studio.db()) as con, con:
        con.execute("INSERT INTO clips(id,source,parent,action,direction,fps,png,playback,holds) "
                    "VALUES(?,?,?,?,?,?,?,?,?)",
                    (key, source, parent, action, direction, fps, data, mode, holds))
        return record(con.execute(f"SELECT {FIELDS} FROM clips WHERE id=?", (key,)).fetchone())


def revise(clip, fps, order, mode=None, holds=None):
    old = read(clip)
    count = len(POSES[old["action"]])
    if sorted(order) != list(range(count)):
        raise ValueError("Expected each frame once")
    original = turn.decode(old["png"])
    w, h = original.width // count, original.height
    strip = Image.new("RGBA", original.size)
    for i, index in enumerate(order):
        strip.paste(original.crop((w*index, 0, w*(index+1), h)), (w*i, 0))
    return save(old["source"], old["action"], old["direction"], fps, png(strip), clip,
                mode or old["playback"], holds)
