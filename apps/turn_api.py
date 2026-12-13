import os
from fastapi import APIRouter, Request, Response, HTTPException
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool
from PIL import Image

from packages import studio, turn

router = APIRouter(prefix="/v1/turn")


@router.get("/options")
def options():
    return {"demo":all((studio.DATA/"demo"/(name+".png")).is_file()
                       for name in ("concept","master","sheet")),
            "provider":bool(os.getenv("OPENAI_API_KEY"))}


@router.get("/demo/{name}")
def demo(name: str):
    path = studio.DATA/"demo"/(name+".png")
    if name not in ("concept","master","sheet") or not path.is_file():
        raise HTTPException(404,"Demo unavailable")
    return FileResponse(path)


@router.get("/prompt")
def instructions(view: str, notes: str=""):
    try:
        return {"prompt":turn.prompt(view,notes)}
    except ValueError as exc:
        raise HTTPException(422,str(exc))


@router.post("/{action}")
async def process(action: str, request: Request, view: str="master", master: str="",
                  previous: str="", notes: str=""):
    body = bytearray()
    async for part in request.stream():
        if len(body)+len(part)>studio.LIMIT:
            raise HTTPException(413,"Maximum size is 20 MiB")
        body.extend(part)
    try:
        if action == "generate":
            if request.headers.get("x-oms-paid") != "confirmed":
                raise HTTPException(403,"Confirm the provider request first")
            turn.prompt(view,notes)
            if view!="master":
                if not master:
                    raise ValueError("Approve a master first")
                reference = studio.read(studio.history(master)[0]["asset_id"],original=True)
            else:
                reference = bytes(body)
            png = await run_in_threadpool(turn.generate,reference,view,notes)
            return Response(png,media_type="image/png")
        if action == "approve":
            return await run_in_threadpool(turn.master,bytes(body))
        if action == "assemble":
            return await run_in_threadpool(turn.assemble,master,bytes(body),view,previous)
        raise HTTPException(404,"Unknown operation")
    except (KeyError,IndexError):
        raise HTTPException(404,"Missing master or sheet")
    except (OSError,Image.DecompressionBombError,SyntaxError):
        raise HTTPException(422,"Use a valid transparent PNG")
    except ValueError as exc:
        raise HTTPException(422,str(exc))
