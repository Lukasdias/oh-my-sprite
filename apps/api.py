from contextlib import asynccontextmanager
import os
import secrets
import sqlite3
import socket
import threading
import webbrowser
from pathlib import Path

import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import http_exception_handler
from starlette.exceptions import HTTPException as StarletteError
from fastapi.responses import JSONResponse, HTMLResponse
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from packages import studio
from apps import reliability
from apps.turn_api import router
from apps.animation_api import animations
from apps.sprite_api import sprites
from apps.tiles_api import router as tiles

load_dotenv(studio.ROOT / ".env", override=False)

@asynccontextmanager
async def lifespan(app):
    await run_in_threadpool(reliability.recover)
    await run_in_threadpool(reliability.startup_backup)
    try:
        yield
    finally:
        await run_in_threadpool(reliability.stop_waiting)


app = FastAPI(lifespan=lifespan, max_body_size=studio.LIMIT, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "testserver"])
app.include_router(reliability.router)
app.include_router(router)
app.include_router(animations)
app.include_router(sprites)
app.include_router(tiles)

CLIENT = Path(__file__).parent / "studio" / "dist" / "client"
app.frontend("/assets", directory=CLIENT / "assets", fallback=None, check_dir=False)


@app.exception_handler(RequestValidationError)
async def invalid_input(request, exc):
    return JSONResponse({"code": "invalid_request", "detail": "Invalid request parameters",
                         "fields": [list(e["loc"]) for e in exc.errors()]}, 422)


@app.exception_handler(StarletteError)
async def error(request, exc):
    if not isinstance(exc.detail, str):
        return await http_exception_handler(request, exc)
    code = {403: "forbidden", 404: "missing", 409: "conflict", 413: "too_large",
            422: "invalid_request", 429: "busy"}.get(exc.status_code, "request_failed")
    return JSONResponse({"code": code, "detail": exc.detail}, exc.status_code, headers=exc.headers)


@app.middleware("http")
async def guard(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin and origin != "http://" + request.headers["host"]:
        return JSONResponse({"code": "forbidden", "detail": "Forbidden"}, 403)
    if request.url.path.startswith("/v1/") and request.headers.get("sec-fetch-site") in ("cross-site", "same-site"):
        return JSONResponse({"code": "forbidden", "detail": "Forbidden"}, 403)
    try:
        return await serve_project(request, call_next)
    except (sqlite3.Error, OSError):
        return JSONResponse({"code": "storage_unavailable", "detail": "Workspace unavailable"}, 503)


async def serve_project(request, call_next):
    project = request.headers.get("X-OMS-Project", "default")
    if project != "default" and not await run_in_threadpool(reliability.project_exists, project):
        return JSONResponse({"code": "project_missing", "detail": "Unknown project"}, 404)
    token = studio.PROJECT.set(project)
    request.state.nonce = secrets.token_urlsafe(20)
    try:
        response = await call_next(request)
    finally:
        studio.PROJECT.reset(token)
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
        raise HTTPException(422, str(exc)) from exc


class StudioServer(uvicorn.Server):
    async def startup(self, sockets: list[socket.socket] | None = None) -> None:
        await super().startup(sockets=sockets)
        if not self.started or not sockets:
            return
        # Smoke clients use this line as the signal to send their first request.
        host, port = sockets[0].getsockname()[:2]
        url = f"http://127.0.0.1:{port}/"
        print("Local Studio:", url, flush=True)
        if host == "127.0.0.1" and not os.getenv("OMS_NO_BROWSER"):
            threading.Thread(target=webbrowser.open, args=(url,), daemon=True).start()


if __name__ == "__main__":
    sock = socket.socket()
    container = os.getenv("OMS_CONTAINER") == "1"
    sock.bind(("0.0.0.0", 8765) if container else ("127.0.0.1", 0))
    StudioServer(uvicorn.Config(app, access_log=False)).run(sockets=[sock])
