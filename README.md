# oh-my-sprite

Local sprite conversion for Windows with a browser studio, FastAPI and an MCP server. No cloud account, provider key or Aseprite installation required.

![The studio comparing a mint robot with its converted PNG](docs/studio.png)

## Try it on Windows

1. Install Python 3.11+ (tested on 3.13) and double-click **Start Studio.cmd**. The first run creates a virtual environment and downloads dependencies. Keep the console open.
2. Choose **Try sample** or import a PNG or JPEG. Adjust dimensions, colors, alpha cutoff and optional crop.
3. Click **Convert sprite**, inspect at 1? or 8? and choose **Export PNG**. Reopen earlier conversions under Recent versions. Use Ctrl+C in the console to stop the service.

For concept art, expand **Working from concept art?** to pin a reference and copy a prompt. Attach the concept to your own image agent and import its transparent redraw. The studio handles pixel conversion. It does not call a generation provider or remove backgrounds automatically.

[Studio, API, storage and MCP setup](docs/mvp.md) ? [Product plan](docs/product.md) ? [Architecture proposal](docs/architecture.md)

The browser MVP uses one local workspace and synchronous renders. Native Aseprite integration is deferred. Keep the private launch link and data directory out of shared files.

## CLI conversion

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
