from typing import Annotated, Literal

from fastapi import APIRouter, Request, Header, HTTPException, Query, Response

from apps.reliability import submit
from apps.turn_api import Upload, image_errors
from pydantic import BaseModel, Field, StrictBool
from packages import edit, layers, studio, turn

sprites = APIRouter(prefix="/v1/sprites")
Notes = Annotated[str, Query(max_length=300)]
Kind = Literal["pixels", "effect", "density"]


@sprites.get("/effects")
def effects():
    return {"effects": list(edit.EFFECTS), "sizes": ["%dx%d" % s for s in turn.SIZES]}


@sprites.get("/{version}/prompt")
def prompt(version: str, effect: str = "none", size: str = "", notes: Notes = ""):
    with image_errors():
        current = turn.decode(studio.read(version)).size
        return {"prompt": edit.prompt(effect, notes, current, edit.size(size) if size else current)}


@sprites.post("/{version}/enhance")
def enhance(request: Request, version: str, effect: str = "none", size: str = "", notes: Notes = "",
            paid: Annotated[str | None, Header(alias="X-OMS-Paid")] = None):
    """Paid. Returns an unsaved candidate PNG for review."""
    if paid != "confirmed":
        raise HTTPException(403, "Confirm the provider request first")

    def work():
        with image_errors():
            return Response(edit.enhance(version, effect, size, notes), media_type="image/png")

    return submit(request, b"", work)


@sprites.post("/{version}/revise")
def revise(body: Upload, version: str, kind: Kind = "pixels", effect: str = "none"):
    if effect not in edit.EFFECTS:
        raise HTTPException(422, "Unknown effect")
    with image_errors():
        return edit.revise(version, body, kind, effect)


class Layer(BaseModel):
    name: str = Field(min_length=1, max_length=48)
    visible: StrictBool
    rgba: str = Field(max_length=131072)


@sprites.get("/{version}/layers")
def read_layers(version: str, view: int = 0):
    with image_errors():
        return {"layers": layers.read(version, view)}


@sprites.post("/{version}/layers")
def save_layers(version: str, body: list[Layer], view: int = 0):
    with image_errors():
        return layers.save(version, view, [layer.model_dump() for layer in body])
