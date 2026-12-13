# Product specification · first release

## Outcome

An artist imports a concept, compares it with a small redraw and opens an editable sprite in Aseprite. A developer can perform the same operations from an MCP client with the desktop closed. The key artistic test is recognizability at native size.

The example suggests a white-haired character with amber goggles, an orange cape and oversized gloves. Keep those cues readable while simplifying clothing and exaggerating the head. Treat the example as a private visual reference. Use original synthetic fixtures in the public repo.

## Character studio

Create one front-facing master by default. Require approval before optional eight-view generation. Keep the approved front unchanged, allow individual non-front redraws and export a strip of eight frames. The local demo uses pre-generated artwork. See [the current workflow](../README.md) for server-side image provider configuration.

## Original converter plan

1. Create a local project and drop in a PNG or JPEG. Show dimensions and a thumbnail. Keep the original immutable.
2. Use the configured server key for generation. Local conversion and PNG import need no key.
3. Choose a canvas, visible color limit, alpha cutoff and optional crop. Proposed defaults are 64 × 96, 32 colors and cutoff 128. Preview the crop without clipping the original.
4. Process a copy. Show concept and result side by side, a true 1× view, integer zoom, checkerboard, light and dark backgrounds, and actual visible color count. Zoom never alters saved pixels.
5. Save each revision separately. Switching versions restores settings and preview. Retry from the same input after failure. Show the failed stage and an actionable remedy.
6. Export PNG or a single-frame RGBA .aseprite file with one editable character layer. Open in Aseprite only when requested. If Aseprite is missing, keep PNG export available and offer executable selection.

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
| REV-01 | Approved redraws reference the original, which remains readable beyond the default history limit. |
| LOCAL-01 | Block outbound networking and complete import through PNG export. A corrupt image, blank sprite and out-of-project path each fail without creating a version. |

## Delivery order

1. Local deterministic processing and PNG fixtures.
2. Shared SQLite history, local API and MCP.
3. Browser studio with configured image generation, comparison and export.
4. Project isolation, durable jobs and desktop packaging. Evaluate optional providers separately.
5. Native Aseprite integration and Windows round trip when the editor is available.

See [the MVP contract](mvp.md) for implemented behavior. Automatic directional consistency, automatic body-part layers and account sync remain outside this release.
