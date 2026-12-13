from contextlib import contextmanager
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, Query, Request, UploadFile, Response, HTTPException
from fastapi.responses import FileResponse
from PIL import Image

from apps.reliability import submit
from packages import edit, studio, turn

router = APIRouter(prefix="/v1/turn", tags=["sprites"], max_body_size=studio.LIMIT)


@router.get("/options")
def options() -> dict[str, bool]:
    return {"demo":all((studio.DATA/"demo"/(name+".png")).is_file()
                       for name in ("concept","master","sheet")),
            "provider":bool(turn.image_provider()[1])}


@router.get("/demo/{name}")
def demo(name: str) -> FileResponse:
    path = studio.DATA/"demo"/(name+".png")
    if name not in ("concept","master","sheet") or not path.is_file():
        raise HTTPException(404,"Demo unavailable")
    return FileResponse(path)


@router.get("/prompt")
def instructions(view: str, notes: Annotated[str, Query(max_length=800)] = "") -> dict[str, str]:
    try:
        return {"prompt":turn.prompt(view,notes)}
    except ValueError as exc:
        raise HTTPException(422,str(exc))


async def uploaded_bytes(request: Request) -> bytes:
    return await request.body()


Upload = Annotated[bytes, Depends(uploaded_bytes)]


@contextmanager
def image_errors():
    try:
        yield
    except (KeyError, IndexError):
        raise HTTPException(404, "Missing master or sheet") from None
    except (OSError, Image.DecompressionBombError, SyntaxError):
        raise HTTPException(422, "Use a valid transparent PNG") from None
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.post("/generate")
def generate(request: Request, body: Upload,
    paid: Annotated[str | None, Header(alias="X-OMS-Paid")] = None,
    view: str = "master",
    master: str = "",
    notes: Annotated[str, Query(max_length=800)] = "",
) -> Response:
    if paid != "confirmed":
        raise HTTPException(403, "Confirm the provider request first")

    def work():
        with image_errors():
            if view != "master":
                if not master:
                    raise ValueError("Approve a master first")
                reference = edit.reference(master)
            else:
                reference = body
            return Response(turn.generate(reference, view, notes), media_type="image/png")

    return submit(request, body, work)


@router.post("/approve")
def approve(body: Upload) -> dict[str, Any]:
    with image_errors():
        return turn.master(body)


@router.post("/assemble")
def assemble(
    body: Upload, master: Annotated[str, Query(min_length=1)], view: str = "sheet",
    previous: str = "",
) -> dict[str, Any]:
    with image_errors():
        return turn.assemble(master, body, view, previous)

@router.post("/save", max_body_size=2 * studio.LIMIT + 65536)
def save(concept: UploadFile, drawing: UploadFile, parent: str = "") -> dict[str, Any]:
    """Store the concept, redraw and processed front as one local transaction."""
    if any(image.size is not None and image.size > studio.LIMIT for image in (concept, drawing)):
        raise HTTPException(413, "Maximum size is 20 MiB per image")
    with image_errors():
        return turn.master(drawing.file.read(studio.LIMIT + 1),
                           concept=concept.file.read(studio.LIMIT + 1), parent_id=parent)


@router.get("/front/{version}")
def front(version: str) -> dict[str, Any]:
    """Resolve the approved front even when it has left the recent history list."""
    with image_errors():
        return studio.history(version)[0]
