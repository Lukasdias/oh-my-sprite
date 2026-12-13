# Implemented MVP contract

The first release runs a local browser studio. The longer-term architecture in architecture.md remains a proposal. The FastAPI service and stdio MCP server call packages/studio.py directly. Neither needs the other running. One SQLite transaction saves the original and processed PNG after successful synchronous conversion. This version has one shared workspace, no background job queue and no project isolation.

## Local API

Run python -m apps.api from the repository virtual environment. The launcher prints a private link using a random loopback port and a fragment token. The studio removes the fragment and sends the token as a Bearer credential. Keep the link private. Restarting generates a fresh token and port. Never expose the server through a public tunnel.

| Endpoint | Contract |
|---|---|
| POST /v1/render | Raw PNG/JPEG body or empty body with asset_id from an earlier version. Query parameters name, width, height, colors, alpha_cutoff and crop (comma-delimited x,y,w,h). Returns 201 with id, asset_id, settings, timestamp in UTC, hashes and color count. |
| GET /v1/versions | Latest 50 versions, newest first. |
| GET /v1/images/{id} | Version PNG. Use asset_id with ?original=true for the original. |

Expect 401 for missing credentials, 403 for foreign origins, 404 for missing IDs, 413 for oversized bodies and 422 for invalid settings or image data.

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
