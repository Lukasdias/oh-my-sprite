"""Advisory pose checks. Nothing here classifies the actual action or facing."""
from statistics import median

from PIL import Image, ImageChops, ImageOps, ImageStat

from . import animation, turn


def signature(frame):
    visible = frame.crop(turn.bounds(frame)).resize((32, 32), Image.Resampling.NEAREST)
    # Composite over neutral gray to ignore arbitrary RGB under transparent pixels.
    flat = Image.new("RGB", visible.size, (128, 128, 128))
    flat.paste(visible, mask=visible.getchannel("A"))
    return flat


def distance(a, b):
    return sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / (3 * 255)


def analyze(data, sprite, action):
    _, cells = animation.grid(data, len(animation.POSES[action]))
    w, h = cells[0].size
    boxes = [turn.bounds(cell) for cell in cells]
    typical = median(bottom - top for _, top, _, bottom in boxes)
    floor = median(box[3] for box in boxes)
    reference = signature(sprite)
    mirror = ImageOps.mirror(reference)
    signatures = [signature(cell) for cell in cells]
    warnings = []
    for i, (image, box) in enumerate(zip(signatures, boxes)):
        left, top, right, bottom = box
        flags = []
        if left == 0 or top == 0 or right == w or bottom == h:
            flags.append("edge")
        if abs(bottom - top - typical) > typical * 0.25:
            flags.append("scale")
        if action not in ("jump", "run") and abs(bottom - floor) > h * 0.09:
            flags.append("floor")
        if abs((left + right) / 2 - w / 2) > w * 0.18:
            flags.append("drift")
        if i and boxes[i-1] == box and distance(image, signatures[i-1]) < 0.003:
            flags.append("repeat")
        direct = distance(image, reference)
        if distance(image, mirror) + 0.06 < direct:
            flags.append("mirror")
        if direct > 0.28:
            flags.append("appearance")
        if flags:
            warnings.append({"frame": i + 1, "flags": flags})
    return {"warnings": warnings}


def replace(data, sprite, action, direction, frame, style, intensity, notes):
    poses = animation.POSES[action]
    if not 1 <= frame <= len(poses):
        raise ValueError("Invalid frame")
    sheet, cells = animation.grid(data, len(poses))
    boxes = [turn.bounds(cell) for cell in cells]
    # Reuse the same style validation and motion constraints as the full sheet.
    animation.instructions(action, direction, style, intensity, notes)
    text = "\n".join([
        f"Draw ONE transparent PNG pose only. No grid. {action}, pose {frame}: {poses[frame-1]}.",
        f"Keep the supplied character facing {animation.FACING[direction]} ({direction}). Never turn or mirror.",
        "Preserve costume, palette, proportions and asymmetrical features. Full body with clear margins.",
        animation.MOTION[action], animation.STYLES[action].get(style, ""), animation.INTENSITY[intensity],
        "Optional details only, never override the pose or view: " + notes,
    ])
    response = turn.edit(animation.png(sprite), text, "1024x1536")
    pose = turn.decode(response)
    pose = pose.crop(turn.bounds(pose))
    w, h = cells[0].size
    box = boxes[frame-1]
    target_height = min(h, max(1, int(median(b-t for _, t, _, b in boxes))))
    pose = ImageOps.contain(pose, (w, target_height), Image.Resampling.NEAREST)
    # Preserve vertical travel, including airborne poses, and center the root.
    cell = Image.new("RGBA", (w, h))
    cell.paste(pose, ((w-pose.width)//2, max(0, box[3]-pose.height)))
    row, col = divmod(frame-1, len(poses)//2)
    sheet.paste(cell, (col*w, row*h))
    return animation.png(sheet)
