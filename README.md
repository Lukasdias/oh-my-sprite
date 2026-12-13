# oh-my-sprite

A Windows-first workspace for turning concept art into editable Aseprite sprites.

**Milestone 1 ? local PNG conversion.** Fit existing artwork to a transparent canvas, apply an alpha cutoff and limit visible colors. AI redraw, background removal, native Aseprite export, the desktop UI, API and MCP server are planned.

## Convert a sprite

Run from the repository root in PowerShell with Python 3.11+ and Git. Replace artwork.png with your own static PNG or JPEG.

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
.venv/Scripts/python.exe -m packages.pixel artwork.png sprite.png --width 64 --height 96 --colors 32
```

Use a fresh output filename. The converter refuses overwrites. Add `--crop 10 20 80 120` for a source rectangle in x, y, width, height order after orientation correction. The default `--alpha-cutoff 128` makes lower values transparent. Nearest-neighbor scaling preserves aspect ratio to the nearest pixel and aligns the image at bottom center. Opaque backgrounds remain visible. The JSON report includes settings, hashes and actual color count.

## Project references

- [Product and acceptance criteria](docs/product.md)
- [Architecture and contracts](docs/architecture.md)
- [Instructions for coding agents](AGENTS.md)
- [Evidence register](evidence.json)

## Verify locally

No provider account or API key is required.

```powershell
.venv/Scripts/python.exe scripts/check.py
.venv/Scripts/python.exe -m unittest discover -v
```

The check validates the register, reruns registered automated checks for verified claims and checks skill metadata. In a Git checkout rooted here it also flags tracked environment files. It cannot assess artwork, prove arbitrary prose true or detect every secret. Review the staged diff before publication. Choose a distribution license before release.
