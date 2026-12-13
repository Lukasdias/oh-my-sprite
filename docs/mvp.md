# HTTP and MCP reference

See [setup and storage](architecture.md) for launch instructions and [the editor workflow](product.md) for the UI. MCP shares the default browser project. Studio uses background generation. Direct generation requests without an idempotency key remain synchronous.

## Request conventions

Use the origin printed by the launcher or `http://127.0.0.1:8765` under Compose. Parameters below go in the query string unless marked as body fields. Send raw image bytes for image uploads. Front approval uses multipart files. Maps and layer stacks use JSON.

The normal request limit is 20 MiB. Missing resources generally return 404, invalid images or settings 422, and oversized bodies 413. Foreign browser origins and unconfirmed generation return 403. A provider failure can also return 422. Check the response detail before resubmitting.

All four paid operations require `X-OMS-Paid: confirmed` and a configured server key. They are turn generation, sprite enhancement, animation generation and tileset generation. Each produces an image. Saving it as artwork is a separate operation.

## Projects, backups and generation jobs

Send `X-OMS-Project` with an active project ID. Omitting it selects `default`. Validation errors include a machine-readable `code` and `detail`. Parameter errors also include field locations.

| Request | Behavior |
|---|---|
| `GET /v1/projects` | Lists projects including archived entries. |
| `POST /v1/projects` | Supply `name` and optionally `duplicate=true` or `backup=<id>` to copy the selected project or restore its snapshot. |
| `POST /v1/projects/{id}` | Set `name` or `archived`. Switch away before archiving. |
| `GET /v1/backups`, `POST /v1/backups` | List snapshots or take a verified online copy of the current project database. |
| `GET /v1/jobs` | Latest 100 generation records in this project. |
| `GET /v1/jobs/{id}` | Poll status or add `result=true` to download a completed PNG. |
| `POST /v1/jobs/{id}/cancel` | Cancel a queued request. Returns 409 after the worker claims it. |

To queue a paid operation send `Idempotency-Key` with 32 lowercase hexadecimal characters. The server returns 202 and the key as `id`. Repeat the same URL, bytes and key to retrieve that job. Changing the project or inputs with the same key returns 409. The worker accepts up to 16 waiting jobs. Status is `queued`, `running`, `completed`, `failed`, `cancelled` or `interrupted`. Completed PNGs remain available after a restart. Check provider usage before manually resubmitting interrupted jobs.

## Front and turntable

| Request | Input and result |
|---|---|
| `GET /v1/turn/options` | Returns `provider` for a configured key and `demo` when all three demo files exist. |
| `GET /v1/turn/demo/{name}` | Reads `concept.png`, `master.png` or `sheet.png` under the workspace demo directory. Pass the name without the extension. |
| `GET /v1/turn/prompt` | Pass `view` and optional `notes` up to 800 characters to get the instructions. |
| `POST /v1/turn/generate` | For `view=master` send the concept bytes. For `sheet` or a replacement direction pass the saved front ID as `master`. Accepts optional `notes`. |
| `POST /v1/turn/save` | Studio approval. Send multipart files `concept` and `drawing` (20 MiB each). Optional query parameter `parent` links a redraw. Returns the saved front version. |
| `POST /v1/turn/approve` | Send a transparent drawing PNG alone to save a front without a concept. |
| `GET /v1/turn/front/{version}` | Fetch a version by its ID even when it falls outside recent history. Use the sheet’s `master_id` to get its front. |
| `POST /v1/turn/assemble` | Send a PNG and `master`. Use `view=sheet` for a full turn or supply a non-front `view` and `previous` sheet ID for a replacement. Returns a saved version and warnings. |

The input grid reads left to right, first S, SE, E, NE and then N, NW, W, SW. Assembly uses the saved front for S. Studio submits sheet and replacement results directly to assembly. A front drawing waits for approval.

## Conversion and history

| Endpoint | Contract |
|---|---|
| POST /v1/render | Raw PNG/JPEG body or empty body with asset_id from an earlier version. Query parameters name, width, height, colors, alpha_cutoff and crop (comma-delimited x,y,w,h). Returns 201 with id, asset_id, settings, timestamp in UTC, hashes and color count. |
| GET /v1/versions | Newest first, default limit=50. Increase limit to retrieve older records. |
| GET /v1/images/{id} | Version PNG. Use asset_id with ?original=true for the original. |

The general converter accepts a single static PNG or JPEG up to 32 million pixels. Width ranges from 1 to 1024, height from 1 to 512, colors from 2 to 256 and alpha cutoff from 1 to 255. Defaults are 64 × 96, 32 colors and cutoff 128. These ranges apply to conversion. The sprite editor supports the three cell sizes below.

For a local conversion in PowerShell, put a synthetic image named `bot.png` in the working directory. This writes a version to the running Studio workspace.

```powershell
$base = 'http://127.0.0.1:8765'
$v = Invoke-RestMethod -Method Post -Uri "$base/v1/render?name=bot" -InFile ./bot.png -ContentType image/png
Invoke-WebRequest -Uri "$base/v1/images/$($v.id)" -OutFile ./bot-preview.png
```

## MCP setup

In your client, use stdio with the repository as working directory. For example, adapt these paths to the checkout.

```json
{
  "mcpServers": {
    "oh-my-sprite": {
      "command": "C:/projects/oh-my-sprite/.venv/Scripts/python.exe",
      "args": ["-m", "apps.mcp_server"],
      "cwd": "C:/projects/oh-my-sprite"
    }
  }
}
```

Create data/imports and put a transparent PNG named bot.png there. Ask the client to call process_sprite with filename bot.png, width 64, height 96 and colors 32. Use the returned id as version_id for preview_sprite or export_sprite. list_versions returns recent metadata. Press Refresh in the studio to see new entries.

Only connect a trusted client. Tools can see the shared history and preview saved sprites. The imports folder accepts direct PNG and JPEG filenames only. export_sprite writes unique files under data/exports. Set OMS_DATA to the same absolute directory in both processes to relocate the workspace. The default data/studio.sqlite stores originals and versions indefinitely. Keep private data outside Git.

The remaining tools use a supplied drawing. Call `sprite_prompt(view, notes)` to obtain instructions, `approve_master(filename)` to save a front, then `assemble_turntable(master_id, filename)` for a sheet. To replace one direction include `view` and `previous_id`. None of these tools calls an image provider. MCP has no clip, enhancement or tilemap tools.

## Animation and revision API

`GET /v1/animations/options` includes the ordered `poses` for each action. To inspect a candidate without saving, send the raw PNG to `POST /v1/animations/check` with `source`, `action` and `direction`. The response groups advisory flags by one-based frame number. Checks compare bounds, alignment, neighboring poses and the appearance of the supplied reference and its reflection. They cannot determine actual facing or verify that an action is correct.

To redo one pose, use the confirmed `POST /v1/animations/generate` operation with the original generation parameters, a one-based `frame` and the candidate sheet as the request body. Only the selected character view and pose instructions go to the provider. The server fits the replacement into the chosen cell and returns a fresh unsaved sheet. The editor retains one previous candidate for undo.


- GET /v1/animations?source=ID returns clip metadata newest first for that exact sprite version.
- GET /v1/animations/options lists each action with its frame count, default playback and
  motion styles. Idle and hurt have four poses. Walk, run, jump and attack have eight.
- GET /v1/animations/prompt takes action (idle, walk, run, jump, attack or hurt) and direction
  (turntable code), plus optional style, intensity (subtle, normal or strong) and notes (up to
  300 characters). Each cell repeats the selected camera view. Running has airborne phases on
  frames 4 and 8. Options add lines but never change the per-cell facing rows.
- POST /v1/animations/generate takes the same parameters plus source and requires X-OMS-Paid set to confirmed.
  It returns a candidate PNG. Use two equal rows with two columns for four poses or four columns for eight poses. The editor shows both rows for visual review. Accepting
  imports it, rejecting it creates no clip. Direction is reviewed by the artist.
  Rejection does not reverse a provider charge. Manual PNG imports save immediately.
- POST /v1/animations takes raw PNG bytes, source, action, direction, fps (1-30), optional
  parent clip ID, playback (loop, pingpong or once) and optionally one repeated hold (1-8) per frame.
  A single sprite uses S. Other directions require a saved turntable. Frames use the source
  cell size. Returns id, source, parent, action, direction, fps, playback, holds and created
  (UTC). Holds is null when every frame lasts one tick. Jump, attack and hurt default to once.
- GET /v1/animations/{id} returns the immutable PNG strip.
- POST /v1/animations/{id}/revise takes fps, repeated order parameters containing
  a zero-based permutation, and optional playback and repeated hold parameters. Holds follow the new order.
  It creates a child clip. A prior revision can have multiple children.

Studio builds the timing JSON download in the browser. The strip endpoint returns PNG bytes only.

## Sprite editing API

`GET /v1/sprites/{id}/layers?view=0` returns a `layers` array in bottom-to-top order or null for a flat source. Use view 0 for single sprites and 1 through 7 for editable turntable cells.

`POST /v1/sprites/{id}/layers?view=0` takes a JSON array of 1–12 objects. Each has a `name` (1–48 characters), a boolean `visible` and `rgba` (base64 of row-major RGBA bytes for one source cell). Alpha must be 0 or 255. The server composites visible layers, validates the palette, and saves a child version with the other views intact. Ordinary PNG revisions and AI enhancements start a flat version. Prior layered versions remain available.


Sprites use 2:3 cells at 64×96, 96×144 or 128×192. Turntables hold eight cells of the
front's size, and clips use the cell of their source.

- GET /v1/sprites/effects lists effect names and supported sizes.
- GET /v1/sprites/{id}/prompt takes effect, size (for example 128x192) and notes (up to 300
  characters). It returns the exact enhancement instructions.
- POST /v1/sprites/{id}/enhance takes the same parameters and requires X-OMS-Paid set to
  confirmed. It sends the sprite, enlarged with nearest-neighbour scaling, to the configured
  service and returns an unsaved candidate PNG. The candidate is cropped, fitted to the target
  grid and reduced to 32 colors. Density can only increase. Choose an effect, a larger size or
  notes. Turntables are rejected.
- POST /v1/sprites/{id}/revise takes raw PNG bytes and kind (pixels, effect or density), plus
  effect for provenance. It saves a new version linked by parent_id. The asset, name,
  master_id and concept_id are kept, so an edited front stays a front. Pixels must be fully
  opaque or transparent and stay within the parent's color budget. A single sprite may move to
  another supported density. A turntable keeps its size, and its front cell must not change.

POST /v1/turn/generate sends an edited front's pixels instead of the earlier drawing. A redraw
saved with a parent keeps the parent's density. Older workspaces gain the playback columns
when opened. Existing clips become loops.

## Tileset and tilemap API

A tileset holds 16 square tiles in a 4 × 4 grid at 16 or 32 px. Tile index
nw·8 + ne·4 + sw·2 + se encodes which corners show terrain B. Top-down sets blend two
opaque terrains. Platformer sets use transparent air as terrain A and always clear tile 0.
Isometric sets are not supported yet.

- GET /v1/tiles/options lists kinds (topdown and platformer), sizes and default terrains.
- GET /v1/tiles/prompt takes kind, size, a, b (each up to 40 characters) and notes (up to
  300). It returns the exact instructions, with one corner line per tile.
- POST /v1/tiles/generate takes the concept PNG or JPEG as the body plus the same parameters and
  requires X-OMS-Paid set to confirmed. It requests a square image (1024 × 1024 for OpenAI, 1:1 for Gemini) (opaque background for
  top-down, transparent for platformer) and returns the provider's sheet as an unsaved PNG.
  The concept is used for style only.
- POST /v1/tiles/check takes a generated or imported 4 × 4 sheet without calling a provider. It returns
  the cleaned atlas as a data URL, the color count and a seam report. Top-down sheets must be
  fully opaque. Platformer alpha is thresholded at 128.
- POST /v1/tilesets takes the raw sheet, kind, size, a, b and optional parent tileset ID. Tiles share one palette of at most
  32 colors with hard alpha. GET /v1/tilesets lists them. GET /v1/tilesets/{id}/png and GET /v1/tilesets/{id}/tsx return the atlas and a
  Tiled tileset with a corner Wang set.
- Seams are scored on every edge that autotiling can place side by side. The score is a
  heuristic for review. It never edits the tiles.
- GET /v1/tilemaps/sample takes tileset, width (24), height (14) and seed (0). It returns terrain and tile indices. POST /v1/tilemaps takes JSON with tileset, width, height, terrain and optional parent. It saves a map of up
  to 128 × 128 tiles as corner terrain, (width + 1) × (height + 1) strings of 0 and 1, linked
  to its parent map. GET /v1/tilemaps?tileset=ID lists maps. GET /v1/tilemaps/{id} reads a saved map.
- GET /v1/tilemaps/{id}/export?format=tmj|tmx|zip returns Tiled 1.10 JSON, TMX with CSV data,
  or a zip of both with the TSX and PNG. Platformer air exports as an empty cell (gid 0).

## Reproduce verification

From the project root after installing requirements, use the virtual environment Python.

```powershell
.venv/Scripts/python.exe -m unittest discover -s tests -v
.venv/Scripts/python.exe scripts/check.py
.venv/Scripts/python.exe -m pip install playwright==1.66.0
.venv/Scripts/python.exe -m tests.turn_smoke
.venv/Scripts/python.exe -m tests.edit_smoke
.venv/Scripts/python.exe -m tests.tiles_smoke
```

The last four commands are optional. Build Studio first and install Chrome for the browser test. Browser and MCP tests use temporary workspaces. TestClient may emit a Starlette deprecation warning about httpx. The mock-free MCP test starts a separate stdio process and reads its saved version through the API.
