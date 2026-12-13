"""Reference-driven sprite requests and deterministic turntable assembly."""
from io import BytesIO
from PIL import Image

from . import studio
from .images import bounds, decode
from .providers import edit, image_provider

DIRECTIONS = ("S", "SE", "E", "NE", "N", "NW", "W", "SW")
SIZE = (64, 96)
# Pixel densities share the 2:3 cell. Turntables and clips use the source cell size.
SIZES = ((64, 96), (96, 144), (128, 192))


def prompt(view, notes=""):
    if view == "master":
        task = ("Use the concept as design reference. Redesign the proportions for readability. "
                "Draw one new full-body RPG sprite standing idle facing straight forward, "
                "looking at the viewer. Large head, compact body, simplified details. "
                "One centered character only. Ignore any comparison panels or text.")
    elif view == "sheet":
        task = ("Draw exactly eight full-body sprites of this same approved character, equally spaced "
                "in a regular 4 column by 2 row turntable. Each figure centered in its own cell. "
                "Top row: front, front facing screen right, right profile, rear facing right. "
                "Bottom row: back, rear facing left, left profile, front facing left. "
                "Use 45 degree increments, never repeat a pose. Rotate head, torso and feet together. Preserve the anatomical side of accessories.")
    elif view in DIRECTIONS[1:]:
        angle = ("front right", "right profile", "back right", "straight back", "back left",
                 "left profile", "front left")[DIRECTIONS.index(view)-1]
        task = f"Draw just one full-body {angle} view (screen directions) of this character. Rotate the whole body."
    else:
        raise ValueError("Unknown view")
    return (task + " Keep the original identity, silhouette, hair, outfit and colors. "
            "Crisp chunky pixel clusters for 64x96 pixels per sprite, 32 colors, dark outlines. "
            "Transparent PNG, clear margin around every figure. No shadows, text, grid or labels. " + notes[:800])


def generate(reference, view, notes):
    return edit(reference, prompt(view, notes), "1536x1024" if view == "sheet" else "1024x1536")


def master(data, *, concept=None, parent_id=None):
    if concept is not None:
        if len(concept) > studio.LIMIT:
            raise ValueError("Concept exceeds 20 MiB")
        with Image.open(BytesIO(concept), formats=("PNG", "JPEG")) as original:
            if original.width * original.height > 32_000_000 or getattr(original, "n_frames", 1) != 1:
                raise ValueError("Expected a static concept up to 32 megapixels")
            original.load()
    frame = decode(data)
    x,y,r,b = bounds(frame)
    # A redraw keeps the pixel density of the front it replaces.
    width, height = SIZE
    if parent_id:
        old = studio.history(parent_id)[0]
        if (old["width"], old["height"]) in SIZES:
            width, height = old["width"], old["height"]
    return studio.render(data, name="Approved master", concept=concept, parent_id=parent_id,
                         crop=[x,y,r-x,b-y], width=width, height=height)


def assemble(version, data, view="sheet", previous=None):
    front = decode(studio.read(version))
    if front.size not in SIZES:
        raise ValueError("Expected a 64x96, 96x144 or 128x192 master")
    cw, ch = front.size
    if not front.getbbox():
        raise ValueError("Master has no visible pixels")
    source = decode(data)
    frames = [front]
    if view == "sheet":
        if source.width <= source.height or source.width % 4 or source.height % 2:
            raise ValueError("Use a landscape sheet with four equal columns and two equal rows")
        w,h = source.width//4,source.height//2
        bounds(source.crop((0,0,w,h)))
        for i in range(1,8):
            x,y = i%4*w,i//4*h
            frames.append(source.crop((x,y,x+w,y+h)))
    else:
        if view not in DIRECTIONS[1:] or not previous:
            raise ValueError("Choose a non-front direction on an existing sheet")
        old = decode(studio.read(previous))
        if old.size != (8*cw,ch) or old.crop((0,0,cw,ch)).tobytes()!=front.tobytes():
            raise ValueError("Sheet does not match this master")
        frames.extend(old.crop((i*cw,0,i*cw+cw,ch)) for i in range(1,8))
        frames[DIRECTIONS.index(view)] = source
    # Preserve the approved front exactly. Match the other frames to its visible colors.
    palette = sorted({p[:3] for p in front.get_flattened_data() if p[3]})
    if len(palette)>32:
        raise ValueError("Expected at most 32 master colors")
    cache = {}
    atlas = Image.new("RGBA",(8*cw,ch))
    atlas.paste(front,(0,0))
    warnings = []
    for i,frame in enumerate(frames[1:],1):
        if view != "sheet" and DIRECTIONS[i]!=view:
            atlas.paste(frame,(i*cw,0))
            continue
        box = bounds(frame)
        if min(box[:2])==0 or box[2]==frame.width or box[3]==frame.height:
            warnings.append(DIRECTIONS[i]+" touches a cell edge")
        trim = frame.crop(box)
        scale = min(cw/trim.width,(ch-front.getbbox()[1])/trim.height)
        tile = trim.resize(tuple(max(1,round(n*scale)) for n in trim.size),Image.Resampling.NEAREST)
        pixels = []
        for *rgb,a in tile.get_flattened_data():
            if a<128:
                pixels.append((0,0,0,0))
                continue
            key = tuple(rgb)
            if key not in cache:
                cache[key] = min(palette,key=lambda c:sum((v-u)**2 for v,u in zip(c,key)))
            pixels.append((*cache[key],255))
        tile.putdata(pixels)
        if not tile.getbbox():
            raise ValueError("Empty direction after sampling")
        atlas.paste(tile,(cw*i+(cw-tile.width)//2,ch-tile.height))
    if view == "sheet":
        poses = {atlas.crop((cw*i, 0, cw*(i+1), ch)).tobytes() for i in range(1, 8)}
        if len(poses) == 1:
            raise ValueError("The seven extra views are identical. Use a sheet with different directions.")
    stream = BytesIO()
    atlas.save(stream,"PNG")
    result = studio.render(stream.getvalue(),name="Turntable · 8 directions",width=8*cw,height=ch,master_id=version,
                         parent_id=previous if previous and previous != version else None)
    return dict(result, directions=list(DIRECTIONS), warnings=warnings)
