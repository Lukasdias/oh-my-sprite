# Product specification · first release

## Outcome

An artist imports a concept, compares it with a small redraw and opens an editable sprite in Aseprite. A developer can perform the same operations from an MCP client with the desktop closed. The key artistic test is recognizability at native size.

The example suggests a white-haired character with amber goggles, an orange cape and oversized gloves. Keep those cues readable while simplifying clothing and exaggerating the head. Treat the example as a private visual reference. Use original synthetic fixtures in the public repo.

## Character studio

Create one front-facing master by default. Require approval before optional eight-view generation. Keep the approved front unchanged, allow individual non-front redraws and export a strip of eight frames. Edit pixels by hand, or request an AI effect or higher pixel density, and accept the result as a new version. The local demo uses pre-generated artwork. See [the current workflow](../README.md) for server-side image provider configuration.

## Acceptance cases

| ID | Observable result |
|---|---|
| GEN-01 | Generation uses only the configured service and key. A missing key or unknown provider disables generation. Mocked Gemini requests cover both image layouts and redacted failure without fallback. |
| ACCESS-01 | Local Studio accepts requests without credentials and rejects foreign hosts, cross-origin browser requests and unconfirmed generation. |
| BRAND-01 | Studio permits local WebAssembly without general script evaluation. Startup options return demo and provider flags without a login. |
| PIX-01 | A synthetic 2×2 sprite enlarged uniformly 4× recovers its original pixels with a 2×2 target and sufficient palette budget. |
| PIX-02 | A tall asymmetric figure fits the canvas without stretching or clipping. Alpha 127 becomes transparent and 128 becomes opaque at the default cutoff. Visible colors stay within budget. |
| ART-01 | At 1× a reviewer identifies the intended silhouette and defining cues. At 8× inspect stray pixels, jagged clusters and halos. Record findings per revision. |
| ASE-01 | Export to a Windows path containing spaces and accents. Reopen in Aseprite, confirm canvas, layer and frame count, edit one pixel in a copy and compare the original rendered RGBA with the PNG. |
| JOB-01 | Cancel during processing, restart the service and retry. No partial version appears, prior exports remain byte-identical and the retry has its own ID. |
| MCP-01 | With desktop closed and provider keys unset, a real MCP client imports a redraw, processes it, previews it and exports PNG. Desktop history later shows the same version ID. |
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
| TILE-09 | A map exported as zip opens in Tiled 1.11 with the tileset, terrain set and painted layout intact. |
| REV-01 | Approved redraws reference the original, which remains readable beyond the default history limit. |
| LOCAL-01 | Block outbound networking and complete import through PNG export. A corrupt image, blank sprite and out-of-project path each fail without creating a version. |

## Delivery order

1. Local deterministic processing and PNG fixtures.
2. Shared SQLite history, local API and MCP.
3. Browser studio with configured image generation, comparison and export.
4. Project isolation, durable jobs and desktop packaging. Evaluate optional providers separately.
5. Native Aseprite integration and Windows round trip when the editor is available.

See [the MVP contract](mvp.md) for implemented behavior. Automatic directional consistency, automatic body-part layers and account sync remain outside this release.
