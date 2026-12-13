from typing import Annotated, Literal

from fastapi import APIRouter, Header, HTTPException, Query, Response

from apps.turn_api import Upload, image_errors
from packages import animation, turn

animations = APIRouter(prefix="/v1/animations")
Action = Literal["idle", "walk", "run"]
Direction = Literal["S", "SE", "E", "NE", "N", "NW", "W", "SW"]
FPS = Annotated[int, Query(ge=1, le=30)]


@animations.get("")
def history(source: Annotated[str, Query(min_length=1)]):
    return animation.history(source)


@animations.get("/prompt")
def prompt(action: Action, direction: Direction):
    return {"prompt": animation.instructions(action, direction)}


@animations.post("/generate")
def generate(source: str, action: Action, direction: Direction,
             paid: Annotated[str | None, Header(alias="X-OMS-Paid")] = None):
    if paid != "confirmed":
        raise HTTPException(403, "Confirm the provider request first")
    with image_errors():
        sprite = animation.reference(source, direction)
        size = "1024x1536" if action == "idle" else "1536x1024"
        data = turn.edit(animation.png(sprite), animation.instructions(action, direction), size)
        return Response(data, media_type="image/png")


@animations.post("")
def create(body: Upload, source: str, action: Action, direction: Direction, fps: FPS,
           parent: str | None = None):
    with image_errors():
        sprite = animation.reference(source, direction)
        strip = animation.pack(body, sprite, len(animation.POSES[action]))
        return animation.save(source, action, direction, fps, strip, parent)


@animations.get("/{clip}")
def strip(clip: str):
    with image_errors():
        return Response(animation.read(clip)["png"], media_type="image/png")


@animations.post("/{clip}/revise")
def revise(clip: str, fps: FPS, order: Annotated[list[int], Query(max_length=8)]):
    with image_errors():
        return animation.revise(clip, fps, order)
