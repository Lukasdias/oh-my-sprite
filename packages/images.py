"""Shared transparent PNG validation for provider and editor inputs."""
from io import BytesIO

from PIL import Image

from . import studio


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
