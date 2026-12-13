"""Tilesets and tilemaps.

The image model draws one fixed 4 x 4 corner set. Code enforces the grid, alpha, shared
palette and autotile rules, scores seams for review, and exports Tiled files.

Tile index = nw*8 + ne*4 + sw*2 + se, where each corner is 0 (terrain A) or 1 (terrain B).
Top-down sets blend two ground terrains. Platformer sets treat A as empty air.
"""
import base64
import json
import random
import xml.etree.ElementTree as ET
import zipfile
from contextlib import closing
from io import BytesIO
from uuid import uuid4

from PIL import Image

from . import studio, turn

KINDS = ("topdown", "platformer")
SIZES = (16, 32)
COLORS = 32
SEAM_LIMIT = 0.35
MAX_MAP = 128
DEFAULTS = {
    "topdown": {"a": "grass", "b": "dirt path", "background": "opaque"},
    "platformer": {"a": "empty air", "b": "grassy earth", "background": "transparent"},
}
QUARTERS = ("top-left", "top-right", "bottom-left", "bottom-right")


def corners(index):
    """(nw, ne, sw, se) for a tile index."""
    return (index >> 3 & 1, index >> 2 & 1, index >> 1 & 1, index & 1)


def lookup(nw, ne, sw, se):
    return nw * 8 + ne * 4 + sw * 2 + se


def describe(index):
    c = corners(index)
    if not any(c):
        return "only terrain A"
    if all(c):
        return "only terrain B"
    covered = [q for q, v in zip(QUARTERS, c) if v]
    return f"terrain B in the {' and '.join(covered)} corner{'s' if len(covered) > 1 else ''}, A elsewhere"


def check_options(kind, size):
    if kind not in KINDS:
        raise ValueError("Choose top-down or platformer")
    if size not in SIZES:
        raise ValueError("Choose 16 or 32 px tiles")


def clean(text, limit):
    return " ".join(str(text).split())[:limit]


def instructions(kind, size, a="", b="", notes=""):
    check_options(kind, size)
    a = "empty air" if kind == "platformer" else clean(a, 40) or DEFAULTS[kind]["a"]
    b = clean(b, 40) or DEFAULTS[kind]["b"]
    notes = clean(notes, 300)
    view = {
        "topdown": "Top-down orthographic view, seen straight from above. Every tile is fully "
                   "opaque and filled edge to edge.",
        "platformer": "Side view for a 2D platformer. Terrain A is empty air and must be fully "
                      "transparent. Where solid ground faces air above, draw its walkable top "
                      "surface. Where it faces air at the side or below, draw its edge.",
    }[kind]
    cells = [f"Row {i // 4 + 1}, column {i % 4 + 1}: {describe(i)}." for i in range(16)]
    return "\n".join(line for line in [
        "A game tileset: exactly 16 square tiles in a 4 by 4 grid, filling the whole image. "
        "No gaps, borders, grid lines, labels or text.",
        view,
        f"Terrain A = {a}. Terrain B = {b}. Each tile mixes them by corner: a corner listed "
        "as B is covered by terrain B, and the boundary curves naturally between corners.",
        "Tiles connect seamlessly. Two tiles whose touching corners match continue each "
        "other's texture across the shared edge. Use the same texture for a terrain in every tile.",
        f"Crisp pixel art that reads at {size}x{size} pixels per tile, at most {COLORS} colors.",
        "Use the reference image only for style, palette and materials. No characters or objects.",
        *cells,
        f"Artist notes (never change the grid or corner layout): {notes}" if notes else "",
        "Check every tile against its corner list before returning the image.",
    ] if line)


def slice_sheet(data, kind, size):
    """Cut a 4 x 4 sheet into tiles sampled to the tile grid."""
    check_options(kind, size)
    sheet = turn.decode(data)
    if sheet.width % 4 or sheet.height % 4:
        raise ValueError("Use a sheet with 4 equal columns and 4 equal rows")
    w, h = sheet.width // 4, sheet.height // 4
    if not 0.9 <= w / h <= 1.1:
        raise ValueError("Tiles must be square")
    tiles = []
    for i in range(16):
        x, y = i % 4 * w, i // 4 * h
        cell = sheet.crop((x, y, x + w, y + h)).resize((size, size), Image.Resampling.NEAREST)
        pixels = list(cell.get_flattened_data())
        if kind == "topdown":
            if any(p[3] != 255 for p in pixels):
                raise ValueError("Top-down tiles must be fully opaque")
            pixels = [(*p[:3], 255) for p in pixels]
        else:
            pixels = [(*p[:3], 255) if p[3] >= 128 else (0, 0, 0, 0) for p in pixels]
            if i == 0:
                pixels = [(0, 0, 0, 0)] * len(pixels)
            elif not any(p[3] for p in pixels):
                raise ValueError(f"Tile {i + 1} is empty")
        cell.putdata(pixels)
        tiles.append(cell)
    return tiles


def unify(tiles, colors=COLORS):
    """Map every tile onto one shared palette of at most `colors` colors."""
    visible = [p[:3] for t in tiles for p in t.get_flattened_data() if p[3]]
    unique = sorted(set(visible))
    if len(unique) <= colors:
        return tiles, len(unique)
    strip = Image.new("RGB", (len(unique), 1))
    strip.putdata(unique)
    reduced = strip.quantize(colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    mapping = dict(zip(unique, reduced.convert("RGB").get_flattened_data()))
    out = []
    for t in tiles:
        t = t.copy()
        t.putdata([(*mapping[p[:3]], 255) if p[3] else p for p in t.get_flattened_data()])
        out.append(t)
    return out, len(set(mapping.values()))


def edge(tile, side):
    n = tile.width
    if side == "left":
        return [tile.getpixel((0, y)) for y in range(n)]
    if side == "right":
        return [tile.getpixel((n - 1, y)) for y in range(n)]
    if side == "top":
        return [tile.getpixel((x, 0)) for x in range(n)]
    return [tile.getpixel((x, n - 1)) for x in range(n)]


def difference(p, q):
    if bool(p[3]) != bool(q[3]):
        return 1.0
    if not p[3]:
        return 0.0
    return min(1.0, sum(abs(a - b) for a, b in zip(p[:3], q[:3])) / 384)


def seams(tiles, limit=SEAM_LIMIT):
    """Score every edge that autotiling can produce. 0 = continuous, 1 = broken.

    A heuristic: adjacent pixels of one texture differ a little, so only large jumps
    or alpha mismatches across an edge count. Returned for review, never auto-fixed.
    """
    found = []
    for a in range(16):
        ca = corners(a)
        for b in range(16):
            cb = corners(b)
            pairs = []
            if ca[1] == cb[0] and ca[3] == cb[2]:
                pairs.append(("right", edge(tiles[a], "right"), edge(tiles[b], "left")))
            if ca[2] == cb[0] and ca[3] == cb[1]:
                pairs.append(("bottom", edge(tiles[a], "bottom"), edge(tiles[b], "top")))
            for side, left, right in pairs:
                score = sum(difference(p, q) for p, q in zip(left, right)) / len(left)
                if score > limit:
                    found.append({"a": a, "b": b, "side": side, "score": round(score, 3)})
    found.sort(key=lambda s: (-s["score"], s["a"], s["b"]))
    return found


def atlas(tiles):
    size = tiles[0].width
    image = Image.new("RGBA", (size * 4, size * 4))
    for i, tile in enumerate(tiles):
        image.paste(tile, (i % 4 * size, i // 4 * size))
    out = BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def process(data, kind, size):
    tiles, colors = unify(slice_sheet(data, kind, size))
    return {"png": atlas(tiles), "seams": seams(tiles), "colors": colors}


def preview(data, kind, size):
    result = process(data, kind, size)
    return {"atlas": "data:image/png;base64," + base64.b64encode(result["png"]).decode("ascii"),
            "seams": result["seams"], "colors": result["colors"]}


SET_FIELDS = "id, parent, kind, size, terrains, seams, colors, created"
MAP_FIELDS = "id, tileset, parent, width, height, terrain, created"


def tileset_record(row):
    record = dict(row)
    record["terrains"] = json.loads(record["terrains"])
    record["seams"] = json.loads(record["seams"])
    return record


def save_tileset(data, kind, size, a="", b="", parent=None):
    result = process(data, kind, size)
    if parent:
        old = read_tileset(parent)
        if (old["kind"], old["size"]) != (kind, size):
            raise ValueError("Incompatible tileset revision")
    terrains = {"a": "empty air" if kind == "platformer" else clean(a, 40) or DEFAULTS[kind]["a"],
                "b": clean(b, 40) or DEFAULTS[kind]["b"]}
    key = uuid4().hex
    with closing(studio.db()) as con, con:
        con.execute("INSERT INTO tilesets(id,parent,kind,size,terrains,png,seams,colors) "
                    "VALUES(?,?,?,?,?,?,?,?)",
                    (key, parent, kind, size, json.dumps(terrains), result["png"],
                     json.dumps(result["seams"]), result["colors"]))
        return tileset_record(con.execute(f"SELECT {SET_FIELDS} FROM tilesets WHERE id=?",
                                          (key,)).fetchone())


def tilesets():
    with closing(studio.db()) as con:
        return [tileset_record(r) for r in con.execute(
            f"SELECT {SET_FIELDS} FROM tilesets ORDER BY rowid DESC")]


def read_tileset(key, png=False):
    with closing(studio.db()) as con:
        row = con.execute(f"SELECT {SET_FIELDS}{', png' if png else ''} FROM tilesets WHERE id=?",
                          (key,)).fetchone()
    if row is None:
        raise KeyError(key)
    record = tileset_record({k: row[k] for k in row.keys() if k != "png"})
    if png:
        record["png"] = row["png"]
    return record


def check_terrain(terrain, width, height):
    if not (1 <= width <= MAX_MAP and 1 <= height <= MAX_MAP):
        raise ValueError(f"Maps are 1 to {MAX_MAP} tiles per side")
    if (not isinstance(terrain, list) or len(terrain) != height + 1
            or any(not isinstance(r, str) or len(r) != width + 1 or set(r) - {"0", "1"}
                   for r in terrain)):
        raise ValueError("Terrain needs (height + 1) rows of (width + 1) corners")


def autotile(terrain):
    """Corner grid of '0'/'1' strings -> tile index per cell."""
    return [[lookup(*(int(terrain[y][x]), int(terrain[y][x + 1]),
                      int(terrain[y + 1][x]), int(terrain[y + 1][x + 1])))
             for x in range(len(terrain[0]) - 1)] for y in range(len(terrain) - 1)]


def sample(kind, width, height, seed=0):
    """Deterministic starter map. Same inputs, same map."""
    check_terrain(["0" * (width + 1)] * (height + 1), width, height)
    rng = random.Random(f"{kind}:{width}:{height}:{seed}")
    w, h = width + 1, height + 1
    if kind == "topdown":
        grid = [[rng.random() < 0.45 for _ in range(w)] for _ in range(h)]
        for _ in range(3):
            grid = [[sum(grid[j][i] for j in range(max(0, y - 1), min(h, y + 2))
                         for i in range(max(0, x - 1), min(w, x + 2))) >= 5
                     for x in range(w)] for y in range(h)]
    elif kind == "platformer":
        ground, heights = h * 0.6, []
        for _ in range(w):
            ground = min(h - 1, max(2, ground + rng.choice((-1, 0, 0, 1))))
            heights.append(int(ground))
        grid = [[y >= heights[x] for x in range(w)] for y in range(h)]
        top = min(heights) - 3
        if top >= 1 and w > 6:
            start = rng.randrange(0, w - 4)
            for x in range(start, min(w, start + rng.randrange(3, 6))):
                grid[top][x] = grid[top + 1][x] = True
    else:
        raise ValueError("Choose top-down or platformer")
    return ["".join("1" if v else "0" for v in row) for row in grid]


def map_record(row):
    record = dict(row)
    record["terrain"] = json.loads(record["terrain"])
    record["tiles"] = autotile(record["terrain"])
    return record


def save_map(tileset, width, height, terrain, parent=None):
    read_tileset(tileset)
    check_terrain(terrain, width, height)
    if parent and read_map(parent)["tileset"] != tileset:
        raise ValueError("Incompatible tilemap revision")
    key = uuid4().hex
    with closing(studio.db()) as con, con:
        con.execute("INSERT INTO tilemaps(id,tileset,parent,width,height,terrain) VALUES(?,?,?,?,?,?)",
                    (key, tileset, parent, width, height, json.dumps(terrain)))
        return map_record(con.execute(f"SELECT {MAP_FIELDS} FROM tilemaps WHERE id=?",
                                      (key,)).fetchone())


def tilemaps(tileset):
    with closing(studio.db()) as con:
        return [map_record(r) for r in con.execute(
            f"SELECT {MAP_FIELDS} FROM tilemaps WHERE tileset=? ORDER BY rowid DESC", (tileset,))]


def read_map(key):
    with closing(studio.db()) as con:
        row = con.execute(f"SELECT {MAP_FIELDS} FROM tilemaps WHERE id=?", (key,)).fetchone()
    if row is None:
        raise KeyError(key)
    return map_record(row)


# Tiled export. Format reference: https://doc.mapeditor.org/en/stable/reference/
TILED = {"version": "1.10", "tiledversion": "1.11.0"}


def names(tileset, tilemap=None):
    base = "tileset-" + tileset["id"][:8]
    return base, ("tilemap-" + tilemap["id"][:8]) if tilemap else None


def gids(tileset, tilemap):
    # Platformer tile 0 is empty air, exported as "no tile" (gid 0).
    empty = tileset["kind"] == "platformer"
    return [0 if empty and i == 0 else i + 1 for row in tilemap["tiles"] for i in row]


def tsx(tileset):
    base, _ = names(tileset)
    size = tileset["size"]
    root = ET.Element("tileset", dict(TILED, name=base, tilewidth=str(size), tileheight=str(size),
                                      tilecount="16", columns="4"))
    ET.SubElement(root, "image", source=base + ".png", width=str(size * 4), height=str(size * 4))
    # A corner Wang set lets Tiled's terrain brush paint with the same rules.
    wangsets = ET.SubElement(root, "wangsets")
    wang = ET.SubElement(wangsets, "wangset", name="terrain", type="corner", tile="-1")
    for name, color, tile in (("A", "#4f8f3a", "0"), ("B", "#8a5a2b", "15")):
        ET.SubElement(wang, "wangcolor", name=f"{name}: {tileset['terrains'][name.lower()]}",
                      color=color, tile=tile, probability="1")
    for i in range(16):
        nw, ne, sw, se = (v + 1 for v in corners(i))
        ET.SubElement(wang, "wangtile", tileid=str(i), wangid=f"0,{ne},0,{se},0,{sw},0,{nw}")
    ET.indent(root)
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding="unicode") + "\n"


def tmj(tileset, tilemap):
    base, name = names(tileset, tilemap)
    size = tileset["size"]
    return {
        "type": "map", **TILED, "orientation": "orthogonal", "renderorder": "right-down",
        "width": tilemap["width"], "height": tilemap["height"],
        "tilewidth": size, "tileheight": size, "infinite": False,
        "nextlayerid": 2, "nextobjectid": 1,
        "layers": [{"id": 1, "name": "terrain", "type": "tilelayer", "x": 0, "y": 0,
                    "width": tilemap["width"], "height": tilemap["height"],
                    "opacity": 1, "visible": True, "data": gids(tileset, tilemap)}],
        "tilesets": [{"firstgid": 1, "source": base + ".tsx"}],
    }


def tmx(tileset, tilemap):
    base, _ = names(tileset, tilemap)
    size = str(tileset["size"])
    w, h = tilemap["width"], tilemap["height"]
    root = ET.Element("map", dict(TILED, orientation="orthogonal", renderorder="right-down",
                                  width=str(w), height=str(h), tilewidth=size, tileheight=size,
                                  infinite="0", nextlayerid="2", nextobjectid="1"))
    ET.SubElement(root, "tileset", firstgid="1", source=base + ".tsx")
    layer = ET.SubElement(root, "layer", id="1", name="terrain", width=str(w), height=str(h))
    data = gids(tileset, tilemap)
    rows = [",".join(map(str, data[y * w:(y + 1) * w])) for y in range(h)]
    ET.SubElement(layer, "data", encoding="csv").text = "\n" + ",\n".join(rows) + "\n"
    ET.indent(root)
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding="unicode") + "\n"


def bundle(map_id):
    tilemap = read_map(map_id)
    tileset = read_tileset(tilemap["tileset"], png=True)
    base, name = names(tileset, tilemap)
    out = BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(base + ".png", tileset["png"])
        z.writestr(base + ".tsx", tsx(tileset))
        z.writestr(name + ".tmj", json.dumps(tmj(tileset, tilemap), indent=1))
        z.writestr(name + ".tmx", tmx(tileset, tilemap))
    return name + ".zip", out.getvalue()
