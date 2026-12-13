"""Deterministic sprite conversion with no provider dependencies."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps


def convert(data: bytes, *, width=64, height=96, colors=32, alpha_cutoff=128, crop=None):
    """Return a PNG and provenance for a single PNG or JPEG input."""
    for name, value, minimum, maximum in (
        ("width", width, 1, 1024), ("height", height, 1, 512),
        ("colors", colors, 2, 256), ("alpha_cutoff", alpha_cutoff, 1, 255),
    ):
        if type(value) is not int or not minimum <= value <= maximum:
            raise ValueError(f"{name} must be an integer in {minimum}..{maximum}")
    if len(data) > 20 * 1024**2:
        raise ValueError("Input exceeds 20 MiB")
    with Image.open(BytesIO(data), formats=("PNG", "JPEG")) as source:
        if source.width * source.height > 32_000_000 or getattr(source, "n_frames", 1) != 1:
            raise ValueError("Expected one frame of at most 32 megapixels")
        image = ImageOps.exif_transpose(source).convert("RGBA")
    if crop is not None:
        x, y, w, h = crop
        if (any(type(v) is not int for v in crop) or min(x, y) < 0 or min(w, h) < 1
                or x + w > image.width or y + h > image.height):
            raise ValueError("Crop must be inside the oriented image")
        image = image.crop((x, y, x + w, y + h))

    opaque = image.getchannel("A").getextrema()[0] == 255
    scale = min(width / image.width, height / image.height)
    size = tuple(max(1, round(n * scale)) for n in image.size)
    sampled = image.resize(size, Image.Resampling.NEAREST)
    visible = [(i, p[:3]) for i, p in enumerate(sampled.get_flattened_data()) if p[3] >= alpha_cutoff]
    if not visible:
        raise ValueError("Empty result. Check crop, canvas size and alpha cutoff")

    # Pack visible samples so transparent pixels cannot consume palette entries.
    rgb = [color for _, color in visible]
    if len(set(rgb)) > colors:
        strip = Image.new("RGB", (len(rgb), 1))
        strip.putdata(rgb)
        reduced = strip.quantize(colors, method=Image.Quantize.MEDIANCUT,
                                 dither=Image.Dither.NONE)
        rgb = list(reduced.convert("RGB").get_flattened_data())

    canvas = Image.new("RGBA", (width, height))
    left, top = (width - sampled.width) // 2, height - sampled.height
    pixels = canvas.load()
    for (index, _), color in zip(visible, rgb, strict=True):
        row, col = divmod(index, sampled.width)
        pixels[left + col, top + row] = (*color, 255)

    buffer = BytesIO()
    canvas.save(buffer, format="PNG")
    png = buffer.getvalue()
    return png, {
        "algorithm": "nearest-v1", "input_sha256": sha256(data).hexdigest(),
        "output_sha256": sha256(png).hexdigest(), "visible_colors": len(set(rgb)),
        "opaque_source": opaque, "width": width, "height": height,
        "colors": colors, "alpha_cutoff": alpha_cutoff, "crop": crop,
    }


def export(source: Path, target: Path, **settings):
    if target.suffix.lower() != ".png":
        raise ValueError("Output must end in .png")
    with source.open("rb") as stream:
        png, report = convert(stream.read(20 * 1024**2 + 1), **settings)
    with target.open("xb") as stream:
        stream.write(png)
    return report
