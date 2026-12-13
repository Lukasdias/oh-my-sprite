# Working in Studio

Choose **New concept** or drop a PNG or JPEG onto the editor. Choose **Sprite** for a character or **Tilemap** for terrain. Choosing a destination alone makes no paid request. Use **Tiles** to reuse a concept already open in the sprite editor.

## Projects and recovery

Open **Settings → Manage projects** to create, rename or duplicate a project. Switch with the Project selector. To archive a project, switch away from it first. The default Studio stays available and holds existing artwork.

**Settings → Backups** takes a snapshot of the current project. **Restore copy** opens a new project and leaves the source alone. Keep an external copy of the data directory as well. Local snapshots cannot protect against losing the drive.

**Settings → Generation history** lists recent requests for the current project. Download a completed PNG after closing the original tab. Import it into the appropriate editor for review. Only jobs still waiting on the server can be cancelled. Check usage before retrying interrupted work.

Reopen the same sprite version and direction, clip or tileset in the same browser profile and origin to recover pixel, playback or map drafts. Save important work before clearing site data, changing ports or switching devices. Drafts, unsaved concepts and review screens are outside project snapshots.

## Sprite and animation

1. Import a transparent front drawing or generate one from the concept. Compare it with the concept and approve it to save the first 64 × 96 front.
2. Use **Edit sprite** for pencil, eraser, fill, eyedropper, mirror and outline tools. **Double pixels** enlarges a 64 × 96 sprite to 128 × 192 locally. **AI enhance** can add an effect or request more detail at a higher density. Accepting an enhancement or saving a pixel edit creates a version.
3. For eight views, import or generate a landscape sheet with four columns and two rows. Studio keeps the approved front in the first cell and assembles the other seven views in row order. The saved strip is eight cells wide. To change the front, edit the source and rebuild the turn.
4. Choose **Animate** on a saved sprite. A single front uses S. A turntable gives eight directions. Import a two-row sheet or generate one with an action, style, intensity and notes. Review generated poses for unwanted changes of facing. Prompt instructions cannot guarantee consistent direction.
5. Adjust frame order, FPS, playback and holds. Save a revision before leaving. The PNG strip contains the pixels. Export the JSON as well to retain playback timing.

## Terrain and maps

Choose **Top-down** for two opaque terrains or **Platformer** for ground against air. Pick 16 or 32 px tiles. The concept guides the generated artwork. It does not define the map layout.

Import a 4 × 4 sheet or generate one. Inspect the seam warnings before accepting the tileset. Paint the corners of the map and Studio selects the tile for each surrounding cell. Save the map before exporting. Choose ZIP to keep the TMJ, TMX, external TSX and PNG together.

## What has been checked

[The evidence register](../evidence.json) maps each case to its status and automated test where available. Provider tests use simulated responses. The [API reference](mvp.md) includes commands to rerun checks. Dated review notes document particular builds and fixtures.

### Automated cases

| ID | Observable result |
|---|---|
| DB-01 | A newer database schema blocks writes without changing the version or inserting artwork. Invalid parameters return field locations. |
| QA-01 | Local sheet checks flag duplicate, edge-touching and strongly mirrored synthetic poses without a provider call. |
| FRAME-01 | Only the requested grid cell changes on replacement. Invalid frames and missing confirmation make no paid call. No clip is saved before approval. |
| USAGE-01 | Two identical submissions with the same job key produce a single provider attempt and preserve the configured estimate. |
| LAYER-01 | Visible layers compose into the exported PNG. Hidden layers reopen with their data intact. Invalid stacks create no version. |
| LAYER-02 | Editing one turntable cell preserves previously saved layer stacks in other cells. The approved front stays locked. |
| PROJ-01 | Projects isolate image IDs and histories. Archiving blocks access until restored. |
| BACKUP-01 | Restoring a snapshot creates a separate historical copy. Daily startup backups run once per day. |
| QUEUE-01 | Duplicate submissions share one provider call. Queued work can be cancelled. A running request cannot be cancelled and completed results survive recovery. |
| GEN-01 | Generation uses only the configured service and key. A missing key or unknown provider disables generation. Mocked Gemini requests cover both image layouts and redacted failure without fallback. |
| ACCESS-01 | Local Studio accepts requests without credentials and rejects foreign hosts, cross-origin browser requests and unconfirmed generation. |
| BRAND-01 | Studio permits local WebAssembly without general script evaluation. Startup options return demo and provider flags without a login. |
| PIX-01 | A synthetic 2×2 sprite enlarged uniformly 4× recovers its original pixels with a 2×2 target and sufficient palette budget. |
| PIX-02 | A tall asymmetric figure fits the canvas without stretching or clipping. Alpha 127 becomes transparent and 128 becomes opaque at the default cutoff. Visible colors stay within budget. |
| MCP-01 | With the browser server stopped and provider keys unset, a real MCP client imports a redraw, processes it, previews it and exports PNG. The API later returns the same version ID. |
| API-01 | Confirmed sheet edits use the SDK with the approved reference and expected settings. Missing confirmation or key makes no request. |
| API-02 | A simulated exhausted balance produces one request and a safe diagnostic. |
| ANIM-01 | Idle, walk and run grids preserve native offsets, threshold alpha and use the sprite palette deterministically. |
| ANIM-04 | Each prompt specifies a fixed facing per cell. Running includes two flight poses. Generation returns an unsaved sheet for review and rejects an unavailable view. |
| LANG-01 | English and Brazilian Portuguese Studio catalogs cover literal translation calls and motion names, with matching interpolation fields. |
| ANIM-02 | Reordering and timing create a linked revision. Invalid imports, foreign parents and duplicate indices create none. |
| ANIM-03 | Generation requires confirmation and passes the selected sprite to a fake image provider. |
| EDIT-01 | A pixel edit saves a new version linked to its parent, which stays unchanged. Partial alpha, colors over budget, a changed size, an empty or corrupt image and an unknown parent create none. |
| EDIT-02 | A turntable accepts edits to non-front views and rejects any change to the approved front or the strip size. |
| EDIT-03 | Enhancement requires confirmation and sends the nearest-enlarged sprite with locked pose instructions. It returns an unsaved candidate at the target density with at most 32 colors and hard alpha. Invalid effects, sizes and empty requests make no request. |
| EDIT-04 | With no key for the configured provider, enhancement fails with a key diagnostic and sends no provider request. |
| EDIT-05 | Turntable generation from an edited front sends the edited pixels, not the older drawing. |
| DENS-01 | A 128×192 front produces 128×192 clips, a 1024×192 turntable and redraws at the same density. |
| ANIM-05 | Jump, attack and hurt join idle, walk and run. Style, intensity and notes add instructions without changing the per-cell facing rows. Unknown styles, unknown intensities and oversized notes are rejected. |
| ANIM-06 | Playback mode and per-frame holds persist on imports and revisions. Invalid modes or holds create no clip. |
| ANIM-07 | A workspace created before playback settings opens with its clips as loops. |
| TILE-01 | Corner autotiling maps each cell to the tile whose four corners match, and platformer air exports as an empty cell. |
| TILE-02 | A 4×4 sheet is cut into square tiles at 16 or 32 px. Partial alpha in a top-down sheet, an uneven grid and an empty platformer tile are rejected. Platformer tile 0 is always transparent. |
| TILE-03 | Tiles share one palette of at most 32 colors with hard alpha. |
| TILE-04 | The seam check flags a broken edge between tiles whose corners match and passes a continuous sheet. |
| TILE-05 | Tilesets and maps save as new linked records. Out-of-range corners, oversized maps and unknown tilesets create none. |
| TILE-06 | Export produces a Tiled TMJ, TMX and TSX with a corner Wang set, plus the tileset PNG, in one zip. |
| TILE-07 | Tileset generation requires confirmation and sends the concept image with corner-by-corner instructions as a square request, opaque for top-down and transparent for platformer. It returns an unsaved candidate. |
| TILE-08 | With no provider key, tileset generation makes no request. Gemini requests use a 1:1 aspect. |
| REV-01 | Approved redraws reference the original, which remains readable beyond the default history limit. |

### Requires visual review

| ID | Observable result |
|---|---|
| ART-01 | At 1× a reviewer identifies the intended silhouette and defining cues. At 8× inspect stray pixels, jagged clusters and halos. Record findings per revision. |

### Planned checks and features

Native Aseprite export and cancellation of already running requests remain outside this release. The full offline workflow and reopening an export in Tiled remain unverified.

| ID | Observable result |
|---|---|
| ASE-01 | Export to a Windows path containing spaces and accents. Reopen in Aseprite, confirm canvas, layer and frame count, edit one pixel in a copy and compare the original rendered RGBA with the PNG. |
| JOB-01 | Cancel during processing, restart the service and retry. No partial version appears, prior exports remain byte-identical and the retry has its own ID. |
| TILE-09 | A map exported as zip opens in Tiled 1.11 with the tileset, terrain set and painted layout intact. |
| LOCAL-01 | Block outbound networking and complete import through PNG export. A corrupt image, blank sprite and out-of-project path each fail without creating a version. |
