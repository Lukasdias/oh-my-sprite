from typing import Annotated, Literal

from fastapi import APIRouter, Request, Header, HTTPException, Query, Response

from apps.reliability import submit
from apps.turn_api import Upload, image_errors
from packages import animation, quality, turn

animations = APIRouter(prefix="/v1/animations")
Action = Literal["idle", "walk", "run", "jump", "attack", "hurt"]
Direction = Literal["S", "SE", "E", "NE", "N", "NW", "W", "SW"]
Intensity = Literal["subtle", "normal", "strong"]
Mode = Literal["loop", "pingpong", "once"]
FPS = Annotated[int, Query(ge=1, le=30)]
Notes = Annotated[str, Query(max_length=300)]
Holds = Annotated[list[int] | None, Query(max_length=8)]


@animations.get("")
def history(source: Annotated[str, Query(min_length=1)]):
    return animation.history(source)


@animations.get("/options")
def options():
    """Motion catalog for clients. Frame counts and defaults come from the server."""
    return {action: {"frames": len(poses), "playback": animation.PLAYBACK[action],
                     "styles": list(animation.STYLES[action]), "poses": list(poses)}
            for action, poses in animation.POSES.items()}


@animations.get("/prompt")
def prompt(action: Action, direction: Direction, style: str = "",
           intensity: Intensity = "normal", notes: Notes = ""):
    with image_errors():
        return {"prompt": animation.instructions(action, direction, style, intensity, notes)}


@animations.post("/check")
def check(body: Upload, source: str, action: Action, direction: Direction):
    with image_errors():
        return quality.analyze(body, animation.reference(source, direction), action)


@animations.post("/generate")
def generate(request: Request, body: Upload, source: str, action: Action, direction: Direction, style: str = "",
             intensity: Intensity = "normal", notes: Notes = "",
             frame: int | None = None, paid: Annotated[str | None, Header(alias="X-OMS-Paid")] = None):
    if paid != "confirmed":
        raise HTTPException(403, "Confirm the provider request first")

    def work():
        with image_errors():
            text = animation.instructions(action, direction, style, intensity, notes)
            sprite = animation.reference(source, direction)
            if frame is not None:
                updated = quality.replace(body, sprite, action, direction, frame, style, intensity, notes)
                return Response(updated, media_type="image/png")
            size = "1024x1536" if len(animation.POSES[action]) == 4 else "1536x1024"
            data = turn.edit(animation.png(sprite), text, size)
            return Response(data, media_type="image/png")

    return submit(request, body, work)


@animations.post("")
def create(body: Upload, source: str, action: Action, direction: Direction, fps: FPS,
           parent: str | None = None, playback: Mode | None = None, hold: Holds = None):
    with image_errors():
        sprite = animation.reference(source, direction)
        strip = animation.pack(body, sprite, len(animation.POSES[action]))
        return animation.save(source, action, direction, fps, strip, parent, playback, hold)


@animations.get("/{clip}")
def strip(clip: str):
    with image_errors():
        return Response(animation.read(clip)["png"], media_type="image/png")


@animations.post("/{clip}/revise")
def revise(clip: str, fps: FPS, order: Annotated[list[int], Query(max_length=8)],
           playback: Mode | None = None, hold: Holds = None):
    with image_errors():
        return animation.revise(clip, fps, order, playback, hold)
