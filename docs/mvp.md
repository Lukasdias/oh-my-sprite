# Implemented MVP contract

The first release runs a local browser studio. The longer-term architecture in architecture.md remains a proposal. The FastAPI service and stdio MCP server call packages/studio.py directly. Neither needs the other running. One SQLite transaction saves the original and processed PNG after successful synchronous conversion. This version has one shared workspace, a page-local TanStack Query queue for confirmed generations, no durable server queue and no project isolation.

## Character workflow

The root page handles character generation. Studio currently has no login or session token. Only run it on a trusted machine.

- GET /v1/turn/options reports demo and provider booleans. The provider flag means the server has a key for the configured service, without validating live access. Both generation routes use the same server configuration. Prompt endpoints remain available for API compatibility. GET /v1/turn/prompt takes view and notes. GET /v1/turn/demo/{name} reads one of three fixed local example images.
- POST /v1/turn/approve receives a raw transparent PNG and returns a saved master record.
- POST /v1/turn/assemble takes master (version ID), view=sheet and raw PNG bytes. For a replacement supply previous (sheet version ID) and view from SE, E, NE, N, NW, W, SW. Returns a new version with direction order and geometric warnings.
- POST /v1/turn/generate is an optional paid image request. Pass view, notes and raw concept bytes for master generation or master ID for other views. Requires X-OMS-Paid set to confirmed and an environment key. Returns a candidate PNG. No automatic retries.

MCP hosts can call sprite_prompt with view master, sheet or a replacement code. Use host image generation and put returned files under data/imports. After the user approves the drawing, call approve_master(filename), then assemble_turntable(master_id, filename). For replacement also pass view and previous_id. Use preview_sprite and export_sprite with each result ID. MCP invokes no paid provider.

## Local API

Run python -m apps.api from the repository virtual environment. The launcher prints a loopback URL with a random port. Docker uses http://127.0.0.1:8765/. Never expose the server through a public tunnel.

| Endpoint | Contract |
|---|---|
| POST /v1/render | Raw PNG/JPEG body or empty body with asset_id from an earlier version. Query parameters name, width, height, colors, alpha_cutoff and crop (comma-delimited x,y,w,h). Returns 201 with id, asset_id, settings, timestamp in UTC, hashes and color count. |
| GET /v1/versions | Newest first, default limit=50. Increase limit to retrieve older records. |
| GET /v1/images/{id} | Version PNG. Use asset_id with ?original=true for the original. |

Expect 403 for foreign origins, 404 for missing IDs, 413 for oversized bodies and 422 for invalid settings or image data.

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

## Reproduce verification

From the project root after installing requirements, use the virtual environment Python.

```powershell
.venv/Scripts/python.exe -m unittest discover -v
.venv/Scripts/python.exe scripts/check.py
.venv/Scripts/python.exe -m pip install playwright==1.66.0
.venv/Scripts/python.exe -m tests.turn_smoke
```

The last two commands are optional. Build Studio first and install Chrome for the browser test. Browser and MCP tests use temporary workspaces. TestClient may emit a Starlette deprecation warning about httpx. The mock-free MCP test starts a separate stdio process and reads its saved version through the API.

## Animation and revision API

The local browser API uses the same SQLite workspace. Existing records need no rewrite.
POST /v1/turn/save accepts an optional parent version ID for a redraw. Sheet replacements
use previous. Each returns a new sprite ID and parent_id when linked.

- GET /v1/animations?source=ID returns clip metadata newest first for that exact sprite version.
- GET /v1/animations/options lists each action with its frame count, default playback and
  motion styles. Idle and hurt have four poses. Walk, run, jump and attack have eight.
- GET /v1/animations/prompt takes action (idle, walk, run, jump, attack or hurt) and direction
  (turntable code), plus optional style, intensity (subtle, normal or strong) and notes (up to
  300 characters). Each cell repeats the selected camera view. Running has airborne phases on
  frames 4 and 8. Options add lines but never change the per-cell facing rows.
- POST /v1/animations/generate takes the same parameters plus source and requires X-OMS-Paid set to confirmed.
  It returns a candidate PNG. The editor shows both rows for visual review. Accepting
  imports it, rejecting it creates no clip. Direction is reviewed by the artist.
  Rejection does not reverse a provider charge. Manual PNG imports save immediately.
- POST /v1/animations takes raw PNG bytes, source, action, direction, fps (1-30), optional
  parent clip ID, playback (loop, pingpong or once) and one repeated hold (1-8) per frame.
  A single sprite uses S. Other directions require a saved turntable. Frames use the source
  cell size. Returns id, source, parent, action, direction, fps, playback, holds and created
  (UTC). Holds is null when every frame lasts one tick. Jump, attack and hurt default to once.
- GET /v1/animations/{id} returns the immutable PNG strip.
- POST /v1/animations/{id}/revise takes fps, repeated order parameters containing
  a zero-based permutation, and optional playback and holds. Holds follow the new order.
  It creates a child clip. A prior revision can have multiple children.

Animation controls are browser-only. MCP retains its original tool set.

## Sprite editing API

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

- GET /v1/tiles/options lists kinds, sizes and default terrains.
- GET /v1/tiles/prompt takes kind, size, a, b (each up to 40 characters) and notes (up to
  300). It returns the exact instructions, with one corner line per tile.
- POST /v1/tiles/generate takes the concept PNG as the body plus the same parameters and
  requires X-OMS-Paid set to confirmed. It sends one 1024×1024 request (opaque background for
  top-down, transparent for platformer) and returns the provider's sheet as an unsaved PNG.
  The concept is used for style only.
- POST /v1/tiles/check takes a generated or imported 4 × 4 sheet without a request. It returns
  the cleaned atlas as a data URL, the color count and a seam report. Top-down sheets must be
  fully opaque. Platformer alpha is thresholded at 128.
- POST /v1/tilesets saves an accepted sheet as a new record. Tiles share one palette of at most
  32 colors with hard alpha. GET /v1/tilesets lists them. /png and /tsx return the atlas and a
  Tiled tileset with a corner Wang set.
- Seams are scored on every edge that autotiling can place side by side. The score is a
  heuristic for review. It never edits the tiles.
- GET /v1/tilemaps/sample returns a seeded terrain grid. POST /v1/tilemaps saves a map of up
  to 128 × 128 tiles as corner terrain, (width + 1) × (height + 1) strings of 0 and 1, linked
  to its parent map. GET /v1/tilemaps?tileset= lists maps.
- GET /v1/tilemaps/{id}/export?format=tmj|tmx|zip returns Tiled 1.10 JSON, TMX with CSV data,
  or a zip of both with the TSX and PNG. Platformer air exports as an empty cell (gid 0).
