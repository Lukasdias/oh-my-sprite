# Proposed architecture and interface contract

All names and defaults below are design decisions for implementation. Inspect installed versions and upstream documentation before choosing SDK calls.

## Ownership

- **apps/desktop** uses Tauri, React and TypeScript. Render previews with nearest-neighbor sampling. Generate client types from FastAPI OpenAPI.
- **apps/mcp** is a Python stdio adapter. Keep stdout for protocol traffic. Translate tool arguments into the same API requests as desktop.
- **apps/api** runs FastAPI on loopback. The local Studio currently runs without authentication. Docker publishes only on 127.0.0.1. Reject cross-origin browser requests and keep paid generation behind explicit confirmation. Verify service identity and protocol version before reusing it. Reject unknown origins. Keep jobs alive when a client closes.
- **packages/engine** owns jobs and versioning. **packages/pixel** owns pure transforms. **packages/aseprite** owns CLI and Lua. **packages/storage** owns SQLite migrations and files. **packages/providers** owns optional generation adapters. Keep framework imports outside the processing core.

## Contract v1

| MCP tool | HTTP | Input → result |
|---|---|---|
| create_project | POST /v1/projects | name → project_id |
| import_asset | POST /v1/assets | project_id, role (concept or redraw), multipart image → asset_id, dimensions, sha256 |
| process_sprite | POST /v1/jobs | request below → 202 with job_id and queued state |
| get_job | GET /v1/jobs/{id} | job_id → state, stage, version_id on success or error on failure |
| cancel_job | POST /v1/jobs/{id}/cancel | job_id → current state |
| list_versions | GET /v1/projects/{id}/versions | project_id → newest first, settings and source IDs |
| preview_sprite | GET /v1/versions/{id}/preview | version_id → PNG bytes returned as MCP image content |
| export_sprite | POST /v1/exports | version_id, format (png or aseprite), open=false → export_id and local output path |

Example processing request with opaque illustrative IDs

```json
{
  "project_id": "p1",
  "concept_id": "a1",
  "redraw_id": "a2",
  "width": 64,
  "height": 96,
  "colors": 32,
  "alpha_cutoff": 128,
  "crop": null
}
```

For direct conversion omit concept_id and provide the working asset as redraw_id. Validate ownership, asset roles and integer ranges. Proposed bounds are 1–512 per side, 2–256 visible colors and cutoff 1–255. Crop uses source pixels [x,y,width,height] wholly inside the decoded image. Reject unknown fields. Return errors as {code, stage, message, retryable}. Distinguish invalid input (422), missing resource (404), state conflict (409) and unavailable dependency (503). Never expose raw provider responses.

## Processing and storage

Decode with orientation applied. Bound input to 20 MiB and 32 megapixels before allocating full buffers. Reject animated inputs. Apply crop, then sample uniform pixel blocks only when alignment is established. Otherwise fit with nearest-neighbor sampling, center horizontally and bottom-align on transparent padding. Warn on opaque backgrounds. Threshold alpha, zero hidden RGB, reject empty output and quantize visible RGB only with stable tie breaking and no dithering. Preserve already compliant colors. Record algorithm version and settings. Automatic background removal and grid inference are optional experiments.

Store projects, assets, jobs, versions and exports in SQLite under the user data directory. Use generated IDs as filenames. Each version references its parent if any, source hashes, settings, provenance and output hash. Write temporary files on the destination volume, validate, then publish under unique names before committing DB references. Reconcile orphan files on startup without deleting user files.

A single worker claims queued jobs. Running jobs transition to succeeded, failed or cancelled. Serialize cancellation against final commit. Terminal states are immutable. Mark interrupted running jobs failed on restart. Poll get_job in v1. Retries create new jobs.

## Trust boundaries

MCP imports may read only selected project import roots after resolving symlinks and Windows junctions. Reject traversal, device paths and network shares. Desktop uses an explicit file picker. API accepts bytes and IDs. Derive export destinations internally. Run a configured Aseprite executable with an argument array, bundled script, timeout and captured diagnostics. Check the resulting file independently of exit status.

Keep storage local with no Supabase. Each builder supplies their own configuration. Agent mode never reads host cookies or subscription tokens. External agents may process images remotely. Standalone cloud requests require an explicitly selected provider, disclosure of uploaded data and the user's key. Store keys in OS credential storage or local development environment. Never fall back to a paid provider. Keep credentials, prompts and image bytes out of logs. Use synthetic data and fake providers in CI.
