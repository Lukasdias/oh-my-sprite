# How Studio runs

Studio is a React application served by FastAPI. A separate Python process exposes seven sprite tools over MCP. MCP opens the default project when configured with the same data directory as the browser server. Either can run alone.

## Start the browser editor

From the repository root, run `docker compose up -d --build studio` and open [127.0.0.1:8765](http://127.0.0.1:8765/). [Compose](../compose.yaml) publishes the container port on loopback and mounts `./data` at `/app/data`.

For frontend work, run `docker compose up --build --watch studio`. Changes under `apps/studio` trigger a rebuild. The watch excludes dependencies, build outputs and the Rive source directory. Save drafts before reloading. Rebuild manually after Python changes.

For a native launch, activate a Python virtual environment and run these commands from the root.

```sh
python -m pip install -r requirements.txt
npm --prefix apps/studio ci
npm --prefix apps/studio run build
python -m apps.api
```

[The launcher](../apps/api.py) prints a random loopback port and opens a browser unless `OMS_NO_BROWSER` is set. It serves `apps/studio/dist/client/_shell.html` at `/` and compiled files under `/assets`. A 503 at the root means the shell is missing. Build the client before restarting.

## From a tab to disk

1. [Studio.tsx](../apps/studio/src/Studio.tsx) holds a newly selected file until the artist chooses Sprite or Tilemap. [Workspace.tsx](../apps/studio/src/Workspace.tsx) manages tabs. Switching views can preserve drafts in memory. The browser stores pixel, clip timing and map drafts in local storage keyed by project and asset. Pending review screens and unsaved concepts remain in memory.
2. The client sends HTTP requests to the same origin. TanStack Query serializes mutations that share the `paid-images` scope within the page. The client also sends an idempotency key. [The server](../apps/reliability.py) records accepted jobs in SQLite and dispatches them to a single worker thread. The browser polls for completion. Job inputs stay in process memory. A restart marks unfinished jobs interrupted and never automatically repeats a paid request. Run one server process per data directory.
3. The route calls a Python module. For example, approving a drawing sends the concept and drawing to `POST /v1/turn/save`. [turn.master](../packages/turn.py) prepares the front, then [studio.render](../packages/studio.py) calls [the pixel converter](../packages/pixel/__init__.py) and saves the assets and version in one transaction.
4. The client receives metadata. It uses the version ID for processed pixels and the asset ID for original bytes. Clips reference the exact sprite version used to make them. Editing that sprite leaves older clips attached to their original source.

| Feature | Browser | HTTP | Processing |
|---|---|---|---|
| Front and eight views | [Studio](../apps/studio/src/Studio.tsx) | [turn_api](../apps/turn_api.py) | [turn](../packages/turn.py) |
| Pixel revisions and enhancements | [Edit](../apps/studio/src/Edit.tsx) | [sprite_api](../apps/sprite_api.py) | [edit](../packages/edit.py) |
| Clips | [Animation](../apps/studio/src/Animation.tsx) | [animation_api](../apps/animation_api.py) | [animation](../packages/animation.py) |
| Tilesets and maps | [Tiles](../apps/studio/src/Tiles.tsx) | [tiles_api](../apps/tiles_api.py) | [tiles](../packages/tiles.py) |

## Workspace

[studio.db()](../packages/studio.py) creates `data/studio.sqlite` and missing tables on first use. Set `OMS_DATA` in the process environment **before launch** to change the native path. The storage module resolves it before the API loads the repository .env file.

| Table | Stored data |
|---|---|
| `assets` | Original bytes and name. A saved concept and its redraw have separate IDs. |
| `versions` | Asset ID, processed PNG, timestamp and JSON settings including applicable parent, concept and master IDs. |
| `layer_documents` | Compressed JSON layer stacks keyed by version and view. Saved in the same transaction as the flattened PNG. |
| `clips` | Source version, optional parent clip, action, direction, strip PNG, FPS, playback and holds. Opening an older database adds missing playback columns and defaults existing clips to loop. |
| `tilesets` | Kind, tile size, terrain names, atlas PNG, seam report, color count and optional parent. |
| `tilemaps` | Tileset ID, dimensions, corner rows and optional parent. Tile indices can be derived from the corners. |

[The MCP server](../apps/mcp_server.py) calls Python directly over stdio. It reads files from `imports/` and writes PNG copies to `exports/` under the data directory. The browser downloads files through HTTP or builds them in the client. MCP uses the default history. Project selection organizes data locally and offers no user access control.

The API stores project metadata, snapshots and job results in `data/catalog.sqlite`. The original workspace remains at `data/studio.sqlite`. Additional projects use `data/projects/<id>/studio.sqlite`. A request-scoped project selection also follows generation work into the worker thread. The project database sets SQLite user version 2 after upgrading clip columns and creating the layer table. Existing sprites open as a single base layer. Browser drafts and color bookmarks stay in local storage.

On startup, Studio takes one online SQLite backup per UTC day for each existing active database and keeps seven daily copies per project. Manual copies persist separately. The service checks each copy before registering it. Restoring copies saved artwork into a new project. Backups exclude the job catalog, browser drafts and external files. Monitor disk usage, especially for generated PNGs and manual backups.

## Network and cost

Keep the service on a trusted machine. There is no login. FastAPI checks the Host header, rejects mismatched browser origins and blocks same-site and cross-site fetches to `/v1/`. Local programs can read saved work and supply the paid-request header themselves.

Configure one provider in [the root environment](../.env.example). The [provider registry](../packages/providers.py) uses `OPENAI_API_KEY` for `OMS_IMAGE_PROVIDER=openai` (default) or `GEMINI_API_KEY` for `gemini`. Restart the native process or recreate the Compose service after changes. The options endpoint checks configuration only. It cannot establish model access or available credit.

For queued jobs, the dispatch record includes the configured provider, model and optional `OMS_ESTIMATED_USD_PER_IMAGE` value. This is a user-supplied estimate per attempt, including attempts that later fail. The service does not fetch actual invoices. The history panel counts attempts within the most recent 100 jobs of the current project.

Generation sends the applicable reference image and instructions to that provider. Local conversion, manual edits, sheet imports, map painting and exports require no provider key. Requests have no automatic provider fallback. If a request times out, check usage before retrying. Closing the tab or rejecting a result cannot undo a provider charge.

See [HTTP and MCP reference](mvp.md) for request formats and [workflows and evidence](product.md) for coverage.
