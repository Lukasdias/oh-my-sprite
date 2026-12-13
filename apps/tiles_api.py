import json
from typing import Annotated, Literal

from fastapi import APIRouter, Request, Header, HTTPException, Query, Response
from pydantic import BaseModel, Field

from apps.reliability import submit
from apps.turn_api import Upload, image_errors
from packages import studio, tiles, turn

router = APIRouter(prefix="/v1", tags=["tiles"], max_body_size=studio.LIMIT)
Kind = Literal["topdown", "platformer"]
Size = Annotated[int, Query()]
Terrain = Annotated[str, Query(max_length=40)]
Notes = Annotated[str, Query(max_length=300)]


@router.get("/tiles/options")
def options():
    return {"kinds": tiles.DEFAULTS, "sizes": list(tiles.SIZES),
            "corners": [tiles.corners(i) for i in range(16)], "max_map": tiles.MAX_MAP}


@router.get("/tiles/prompt")
def prompt(kind: Kind, size: Size = 16, a: Terrain = "", b: Terrain = "", notes: Notes = ""):
    with image_errors():
        return {"prompt": tiles.instructions(kind, size, a, b, notes)}


@router.post("/tiles/generate")
def generate(request: Request, body: Upload, kind: Kind, size: Size = 16, a: Terrain = "", b: Terrain = "",
             notes: Notes = "", paid: Annotated[str | None, Header(alias="X-OMS-Paid")] = None):
    """Paid. Sends the concept and returns an unsaved sheet for review."""
    if paid != "confirmed":
        raise HTTPException(403, "Confirm the provider request first")

    def work():
        with image_errors():
            text = tiles.instructions(kind, size, a, b, notes)
            if not body:
                raise ValueError("Choose a concept image")
            data = turn.edit(body, text, "1024x1024", tiles.DEFAULTS[kind]["background"])
            return Response(data, media_type="image/png")

    return submit(request, body, work)


@router.post("/tiles/check")
def check(body: Upload, kind: Kind, size: Size = 16):
    """Process a sheet without saving: atlas preview, seam warnings and color count."""
    with image_errors():
        return tiles.preview(body, kind, size)


@router.post("/tilesets")
def create_tileset(body: Upload, kind: Kind, size: Size = 16, a: Terrain = "", b: Terrain = "",
                   parent: str | None = None):
    with image_errors():
        return tiles.save_tileset(body, kind, size, a, b, parent)


@router.get("/tilesets")
def list_tilesets():
    return tiles.tilesets()


@router.get("/tilesets/{key}/png")
def tileset_png(key: str):
    with image_errors():
        return Response(tiles.read_tileset(key, png=True)["png"], media_type="image/png")


@router.get("/tilesets/{key}/tsx")
def tileset_tsx(key: str):
    with image_errors():
        return Response(tiles.tsx(tiles.read_tileset(key)), media_type="application/xml")


@router.get("/tilemaps/sample")
def sample(tileset: str, width: Annotated[int, Query(ge=1, le=tiles.MAX_MAP)] = 24,
           height: Annotated[int, Query(ge=1, le=tiles.MAX_MAP)] = 14, seed: int = 0):
    with image_errors():
        terrain = tiles.sample(tiles.read_tileset(tileset)["kind"], width, height, seed)
        return {"terrain": terrain, "tiles": tiles.autotile(terrain)}


class Map(BaseModel):
    tileset: str
    width: int = Field(ge=1, le=tiles.MAX_MAP)
    height: int = Field(ge=1, le=tiles.MAX_MAP)
    terrain: list[str] = Field(max_length=tiles.MAX_MAP + 1)
    parent: str | None = None


@router.post("/tilemaps")
def create_map(body: Map):
    with image_errors():
        return tiles.save_map(body.tileset, body.width, body.height, body.terrain, body.parent)


@router.get("/tilemaps")
def list_maps(tileset: Annotated[str, Query(min_length=1)]):
    return tiles.tilemaps(tileset)


@router.get("/tilemaps/{key}")
def read_map(key: str):
    with image_errors():
        return tiles.read_map(key)


@router.get("/tilemaps/{key}/export")
def export(key: str, format: Literal["tmj", "tmx", "zip"] = "zip"):
    with image_errors():
        if format == "zip":
            name, data = tiles.bundle(key)
            return Response(data, media_type="application/zip",
                            headers={"Content-Disposition": f'attachment; filename="{name}"'})
        tilemap = tiles.read_map(key)
        tileset = tiles.read_tileset(tilemap["tileset"])
        if format == "tmj":
            return Response(json.dumps(tiles.tmj(tileset, tilemap), indent=1),
                            media_type="application/json")
        return Response(tiles.tmx(tileset, tilemap), media_type="application/xml")
