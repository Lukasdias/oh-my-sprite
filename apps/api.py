import os
import secrets
import socket
import threading
import webbrowser
from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from packages import studio
from apps.turn_api import router

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "testserver"])
app.include_router(router)
TOKEN = secrets.token_urlsafe(32)
WEB = Path(__file__).with_name("web")


@app.middleware("http")
async def guard(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin and origin != "http://" + request.headers["host"]:
        return Response(status_code=403)
    if request.url.path.startswith("/v1/") and not secrets.compare_digest(
            request.headers.get("authorization", "").encode(), f"Bearer {TOKEN}".encode()):
        return Response(status_code=401)
    response = await call_next(request)
    response.headers.update({"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
                             "Content-Security-Policy": "default-src 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"})
    return response


@app.get("/")
def index():
    return FileResponse(WEB / "turn.html")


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
def versions():
    return studio.history()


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
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > studio.LIMIT:
            raise HTTPException(413, "Image exceeds 20 MiB")
        body.extend(chunk)
    try:
        box = None
        if crop:
            parts = crop.split(",")
            if len(parts) != 4:
                raise ValueError("Crop requires x,y,width,height")
            box = [int(v) for v in parts]
        return await run_in_threadpool(studio.render, bytes(body) or None, name=name,
                                       asset_id=asset_id, width=width, height=height,
                                       colors=colors, alpha_cutoff=alpha_cutoff, crop=box)
    except KeyError:
        raise HTTPException(404, "Unknown source")
    except ValueError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=422)


if __name__ == "__main__":
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    url = f"http://127.0.0.1:{sock.getsockname()[1]}/#{TOKEN}"
    print("Private studio link (keep local):", url, flush=True)
    if not os.getenv("OMS_NO_BROWSER"):
        threading.Timer(1, webbrowser.open, args=(url,)).start()
    uvicorn.Server(uvicorn.Config(app, access_log=False)).run(sockets=[sock])
