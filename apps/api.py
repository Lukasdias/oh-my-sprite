import os
import secrets
import socket
import threading
import webbrowser
from pathlib import Path

import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse, HTMLResponse
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from packages import studio
from apps.turn_api import router
from apps.animation_api import animations

load_dotenv(studio.ROOT / ".env", override=False)

app = FastAPI(max_body_size=studio.LIMIT, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "testserver"])
app.include_router(router)
app.include_router(animations)

WEB = Path(__file__).with_name("web")
CLIENT = WEB.parent / "studio" / "dist" / "client"
app.frontend("/assets", directory=CLIENT / "assets", fallback=None, check_dir=False)


@app.middleware("http")
async def guard(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin and origin != "http://" + request.headers["host"]:
        return Response(status_code=403)
    if request.url.path.startswith("/v1/") and request.headers.get("sec-fetch-site") in ("cross-site", "same-site"):
        return Response(status_code=403)
    request.state.nonce = secrets.token_urlsafe(20)
    response = await call_next(request)
    response.headers.update({"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
                             "Content-Security-Policy": f"default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'nonce-{request.state.nonce}'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"})
    return response


@app.get("/")
def index(request: Request):
    page = CLIENT / "_shell.html"
    if not page.exists():
        return HTMLResponse("Build the Studio client with npm run build in apps/studio.", status_code=503)
    return HTMLResponse(page.read_text(encoding="utf8").replace(
        "<script", f'<script nonce="{request.state.nonce}"'))


@app.get("/turn.js")
def turn_js():
    return FileResponse(WEB / "turn.js", media_type="text/javascript")


@app.get("/convert")
def conversion():
    return FileResponse(WEB / "index.html")


@app.get("/studio.js")
def javascript():
    return FileResponse(WEB / "studio.js", media_type="text/javascript")


@app.get("/v1/versions")
def versions(limit: int = 50):
    if limit < 1:
        raise HTTPException(422, "Invalid history limit")
    return studio.history(limit=limit)


@app.get("/v1/images/{key}")
def image(key: str, original: bool = False):
    try:
        data = studio.read(key, original)
    except KeyError:
        raise HTTPException(404, "Unknown image")
    return Response(data, media_type="image/jpeg" if data.startswith(b"\xff\xd8") else "image/png")


@app.post("/v1/render", status_code=201)
async def render(request: Request, width: int = 64, height: int = 96, colors: int = 32,
                 alpha_cutoff: int = 128, asset_id: str | None = None, name: str = "Artwork",
                 crop: str | None = None):
    if set(request.query_params) - {"width","height","colors","alpha_cutoff","asset_id","name","crop"}:
        raise HTTPException(422, "Unknown setting")
    body = await request.body()
    try:
        box = None
        if crop:
            parts = crop.split(",")
            if len(parts) != 4:
                raise ValueError("Crop requires x,y,width,height")
            box = [int(v) for v in parts]
        return await run_in_threadpool(studio.render, body or None, name=name,
                                       asset_id=asset_id, width=width, height=height,
                                       colors=colors, alpha_cutoff=alpha_cutoff, crop=box)
    except KeyError:
        raise HTTPException(404, "Unknown source")
    except ValueError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=422)


if __name__ == "__main__":
    sock = socket.socket()
    container = os.getenv("OMS_CONTAINER") == "1"
    sock.bind(("0.0.0.0", 8765) if container else ("127.0.0.1", 0))
    url = f"http://127.0.0.1:{sock.getsockname()[1]}/"
    print("Local Studio:", url, flush=True)
    if not container and not os.getenv("OMS_NO_BROWSER"):
        threading.Timer(1, webbrowser.open, args=(url,)).start()
    uvicorn.Server(uvicorn.Config(app, access_log=False)).run(sockets=[sock])
