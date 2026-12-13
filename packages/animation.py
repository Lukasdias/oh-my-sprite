"""Fixed-grid clips. All poses use one transform and the source palette."""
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


def instructions(action, direction):
    poses = POSES[action]
    facing = FACING[direction]
    columns = len(poses) // 2
    motion = {
        "idle": "Only animate gentle breathing. Feet planted, arms relaxed.",
        "walk": "Walk in place. At least one foot stays planted. Swing opposite arms.",
        "run": "Sprint in place. Bent elbows, opposing arm drive, high knees, two flight phases.",
    }[action]
    cells = [
        f"Row {i//columns+1}, column {i%columns+1}: {facing}; {pose}."
        for i, pose in enumerate(poses)
    ]
    return "\n".join([
        f"One seamless {action} loop, {len(poses)} consecutive frames. {motion}",
        f"LOCKED CAMERA AND FACING: {direction} = {facing}. Copy the supplied view in EVERY cell.",
        "Keep head, gaze, chest, hips and feet oriented as in the reference. No turns, "
        "mirroring, direction changes, camera moves or spin. Row 2 continues row 1.",
        "A and B identify the same two anatomical feet throughout, never camera angles.",
        "Keep the silhouette proportions, costume, asymmetrical details, palette and scale. "
        "Keep the root horizontally centered and floor fixed. No travel across or down the grid.",
        f"Transparent pixel-art PNG, {columns} equal columns by 2 equal rows. "
        "One full body per cell, clear margins. No text, lines, labels or shadows.",
        *cells,
        "Check each frame against the reference facing, including the row break and loop seam. "
        "Correct any changed view before returning the sheet.",
    ])


def reference(source, direction):
    sprite = turn.decode(studio.read(source))
    if sprite.size == turn.SIZE and direction == "S":
        return sprite
    if sprite.size == (512, 96) and studio.history(source)[0]["name"].startswith("Turntable"):
        x = turn.DIRECTIONS.index(direction) * 64
        return sprite.crop((x, 0, x + 64, 96))
    raise ValueError("Choose a 64x96 sprite or a turntable direction")


def png(image):
    out = BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def pack(data, sprite, count):
    sheet = turn.decode(data)
    columns = count // 2
    if sheet.width % columns or sheet.height % 2:
        raise ValueError("Uneven animation grid")
    w, h = sheet.width // columns, sheet.height // 2
    cells = []
    for i in range(count):
        x, y = i % columns * w, i // columns * h
        cells.append(sheet.crop((x, y, x + w, y + h)))
    boxes = [turn.bounds(cell) for cell in cells]
    box = (min(b[0] for b in boxes), min(b[1] for b in boxes),
           max(b[2] for b in boxes), max(b[3] for b in boxes))
    if (w, h) == turn.SIZE:
        box = (0, 0, w, h)
    width, height = box[2]-box[0], box[3]-box[1]
    scale = min(64/width, 96/height)
    size = (max(1, round(width*scale)), max(1, round(height*scale)))
    palette = sorted({p[:3] for p in sprite.get_flattened_data() if p[3]})
    if not 1 <= len(palette) <= 32:
        raise ValueError("Expected 1-32 sprite colors")
    cache = {}
    strip = Image.new("RGBA", (64*count, 96))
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
        strip.paste(tile, (64*i + (64-size[0])//2, 96-size[1]))
    return png(strip)


FIELDS = "id, source, parent, action, direction, fps, created"


def history(source):
    with closing(studio.db()) as con:
        return [dict(r) for r in con.execute(
            f"SELECT {FIELDS} FROM clips WHERE source=? ORDER BY rowid DESC", (source,))]


def read(clip):
    with closing(studio.db()) as con:
        row = con.execute("SELECT * FROM clips WHERE id=?", (clip,)).fetchone()
    if row is None:
        raise KeyError(clip)
    return row


def save(source, action, direction, fps, data, parent=None):
    if parent:
        old = read(parent)
        if (old["source"], old["action"], old["direction"]) != (source, action, direction):
            raise ValueError("Incompatible animation revision")
    key = uuid4().hex
    with closing(studio.db()) as con, con:
        con.execute("INSERT INTO clips(id,source,parent,action,direction,fps,png) VALUES(?,?,?,?,?,?,?)",
                    (key, source, parent, action, direction, fps, data))
        return dict(con.execute(f"SELECT {FIELDS} FROM clips WHERE id=?", (key,)).fetchone())


def revise(clip, fps, order):
    old = read(clip)
    count = len(POSES[old["action"]])
    if sorted(order) != list(range(count)):
        raise ValueError("Expected each frame once")
    original = turn.decode(old["png"])
    strip = Image.new("RGBA", original.size)
    for i, index in enumerate(order):
        strip.paste(original.crop((64*index, 0, 64*(index+1), 96)), (64*i, 0))
    return save(old["source"], old["action"], old["direction"], fps, png(strip), clip)
