"""Reference-driven sprite requests and deterministic turntable assembly."""
import base64
import re
from io import BytesIO
import os

import httpx
import openai
from PIL import Image

from . import studio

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


def image_provider():
    name = os.getenv("OMS_IMAGE_PROVIDER", "openai").strip().lower()
    variable = {"openai": "OPENAI_API_KEY", "gemini": "GEMINI_API_KEY"}.get(name)
    return name, os.getenv(variable, "").strip() if variable else ""


ASPECTS = {"1536x1024": "3:2", "1024x1536": "2:3", "1024x1024": "1:1"}


def gemini_edit(key, reference, mime, instructions, size, background="transparent"):
    payload = {
        "model": "gemini-nano-banana-3",
        "input": [
            {"type": "image", "mime_type": mime, "data": base64.b64encode(reference).decode("ascii")},
            {"type": "text", "text": instructions},
        ],
        "response_format": {
            "type": "image", "background": background, "mime_type": "image/png",
            "aspect_ratio": ASPECTS[size],
        },
    }
    try:
        response = httpx.post(
            "https://generativelanguage.googleapis.com/v1beta/interactions",
            headers={"x-goog-api-key": key, "Api-Revision": "2026-05-20"},
            json=payload, timeout=300, follow_redirects=False,
        )
        response.raise_for_status()
        data = next(part["data"] for step in response.json()["steps"]
                    if step["type"] == "model_output" for part in step["content"]
                    if part["type"] == "image")
        png = base64.b64decode(data, validate=True)
        image = decode(png)
        if background == "transparent":
            bounds(image)
        return png
    except httpx.HTTPStatusError as exc:
        raise ValueError(f"Gemini HTTP {exc.response.status_code}: Image request rejected.") from None
    except httpx.TimeoutException:
        raise ValueError("Gemini timed out. Check usage before retrying.") from None
    except httpx.HTTPError:
        raise ValueError("Unable to connect to Gemini.") from None
    except (AttributeError, KeyError, StopIteration, TypeError, ValueError, OSError, Image.DecompressionBombError):
        kind = "transparent PNG" if background == "transparent" else "PNG"
        raise ValueError(f"Gemini did not return a valid {kind}.") from None


def edit(reference, instructions, size, background="transparent"):
    """One confirmed image request. Square sheets serve tilesets; opaque suits top-down tiles."""
    if size not in ASPECTS or background not in ("transparent", "opaque"):
        raise ValueError("Unsupported image layout")
    name, key = image_provider()
    if not key:
        raise ValueError("Check OMS_IMAGE_PROVIDER and the selected API key in .env, then restart.")
    mime = "image/png" if reference.startswith(b"\x89PNG") else "image/jpeg"
    if mime == "image/jpeg" and not reference.startswith(b"\xff\xd8"):
        raise ValueError("Expected a PNG or JPEG reference")
    if name == "gemini":
        return gemini_edit(key, reference, mime, instructions, size, background)
    try:
        with openai.OpenAI(api_key=key, base_url="https://api.openai.com/v1",
                           max_retries=0, timeout=300) as client:
            response = client.images.edit(
                image=("reference.png" if mime == "image/png" else "reference.jpg", reference, mime),
                model="gpt-image-2.5-flare", prompt=instructions, background=background,
                quality="low", output_format="png", size=size)
        return base64.b64decode(response.data[0].b64_json, validate=True)
    except openai.APIStatusError as exc:
        status = exc.status_code
        error = exc.body if isinstance(exc.body, dict) else {}
        code = error.get("code")
        # Provider responses may contain private input. Only show known diagnostics.
        reason = {
            "credit_balance_exhausted": "No API credits left. Check API billing.",
            "insufficient_quota": "API quota exhausted. Check project limits and billing.",
            "billing_hard_limit_reached": "API spending limit reached. Check billing limits.",
            "model_not_found": "Image model unavailable to this project.",
        }.get(code if isinstance(code, str) else None) or {
            400: "Image request rejected. Check image format and model settings.",
            401: "API key rejected. Check the key and restart Studio.",
            403: "Access denied. Check project permissions and model access.",
            429: "API request limited. Check rate limits and quota.",
        }.get(status, "Image provider request failed.")
        if status == 400:
            param = error.get("param")
            hints = [v for v in (code,param) if isinstance(v,str)
                     and re.fullmatch(r"[a-z_][a-z_0-9.]{0,60}",v)]
            if hints:
                reason += " (" + ", ".join(hints) + ")"
            message = str(error.get("message","")).lower()
            if "does not exist" in message and param == "model":
                reason = "Modelo indisponivel para este projeto."
            if "verif" in message and "organization" in message:
                reason = "Verifique sua organiza??o na plataforma da OpenAI para usar este modelo."
        raise ValueError(f"OpenAI HTTP {status}: {reason}") from None
    except openai.APITimeoutError:
        raise ValueError("OpenAI timed out. Check usage before retrying.") from None
    except openai.APIConnectionError:
        raise ValueError("Unable to connect to OpenAI. Check your connection.") from None
    except (openai.OpenAIError, AttributeError, KeyError, IndexError, TypeError, ValueError):
        raise ValueError("No usable image returned. Check usage before retrying.") from None


def decode(data):
    if len(data) > studio.LIMIT:
        raise ValueError("PNG exceeds 20 MiB")
    with Image.open(BytesIO(data), formats=["PNG"]) as im:
        if im.width * im.height > 32_000_000 or im.n_frames != 1:
            raise ValueError("Expected one static PNG up to 32 megapixels")
        return im.convert("RGBA")


def bounds(frame):
    mask = frame.getchannel("A").point(lambda a: 255 if a >= 128 else 0)
    box = mask.getbbox()
    if not box:
        raise ValueError("Empty sprite. Check the sheet layout.")
    if mask.getextrema()[0] != 0:
        raise ValueError("Use a transparent PNG with space around the sprite.")
    return box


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
