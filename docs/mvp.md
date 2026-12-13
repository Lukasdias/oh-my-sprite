# Implemented MVP contract

The first release runs a local browser studio. The longer-term architecture in architecture.md remains a proposal. The FastAPI service and stdio MCP server call packages/studio.py directly. Neither needs the other running. One SQLite transaction saves the original and processed PNG after successful synchronous conversion. This version has one shared workspace, a page-local TanStack Query queue for confirmed generations, no durable server queue and no project isolation.

## Character workflow

The root page handles character generation. The converter lives at /convert. Studio currently has no login or session token. Only run it on a trusted machine.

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

Only connect a trusted client. Tools can see the shared history and preview saved sprites. The imports folder accepts direct PNG and JPEG filenames only. export_sprite writes unique files under data/exports. Set OMS_DATA to the same absolute directory in both processes to relocate the workspace. The default data/studio.sqlite stores originals and versions indefinitely. The pinned comparison image stays in browser memory unless converted. Keep private data outside Git.

## Reproduce verification

From the project root after installing requirements, use the virtual environment Python.

```powershell
.venv/Scripts/python.exe -m unittest discover -v
.venv/Scripts/python.exe scripts/check.py
.venv/Scripts/python.exe -m pip install playwright==1.66.0
.venv/Scripts/python.exe -m tests.browser_smoke
```

The last two commands are optional and require local Chrome. Browser and MCP tests use temporary workspaces. TestClient may emit a Starlette deprecation warning about httpx. The mock-free MCP test starts a separate stdio process and reads its saved version through the API.

## Animation and revision API

The local browser API uses the same SQLite workspace. Existing records need no rewrite.
POST /v1/turn/save accepts an optional parent version ID for a redraw. Sheet replacements
use previous. Each returns a new sprite ID and parent_id when linked.

- GET /v1/animations?source=ID returns clip metadata newest first for that exact sprite version.
- GET /v1/animations/prompt takes action (idle, walk or run) and direction (turntable code).
  Each cell repeats the selected camera view. Idle has four poses. Walking and running
  have eight poses, with airborne phases on run frames 4 and 8.
- POST /v1/animations/generate also takes source and requires X-OMS-Paid set to confirmed.
  It returns a candidate PNG. The editor shows both rows for visual review. Accepting
  imports it, rejecting it creates no clip. Direction is reviewed by the artist.
  Rejection does not reverse a provider charge. Manual PNG imports save immediately.
- POST /v1/animations takes raw PNG bytes, source, action, direction, fps (1-30) and optional
  parent clip ID. A single sprite uses S. Other directions require a saved turntable.
  Returns id, source, parent, action, direction, fps and created (UTC).
- GET /v1/animations/{id} returns the immutable PNG strip.
- POST /v1/animations/{id}/revise takes fps and repeated order parameters containing
  a zero-based permutation. It creates a child clip. A prior revision can have multiple children.

Animation controls are browser-only. MCP retains its original tool set.
