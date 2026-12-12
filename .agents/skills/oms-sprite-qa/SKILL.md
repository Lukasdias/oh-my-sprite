---
name: oms-sprite-qa
description: Evaluate oh-my-sprite pixel output, visual fidelity and Aseprite round trips when changing image processing or reviewing generated sprites.
---

Read PIX-01 through ASE-01 in docs/product.md. Record input hash, settings, provenance and application build. Use a small asymmetric synthetic fixture with known corners, transparent padding and colors near the cutoff to detect flips, shifts and alpha errors.

Decode the saved PNG independently. Compare dimensions, visible palette, alpha and bounding box. Compare decoded RGBA for repeated local runs, normalizing hidden RGB. Keep generated redraw variability separate.

Inspect actual output at 1× and nearest-neighbor 8× against both light and dark backgrounds. Name lost character cues and visible artifacts. Without a viewable result leave visual quality unreviewed.

For native claims record Aseprite version and reopen the exported project. Inspect layers and frames, export a fresh PNG and compare pixels. Edit a copy and reopen it to check persistence. When Aseprite is unavailable, report PNG checks separately and mark the native round trip untested.
