# oh-my-sprite

Turn a character concept into a newly drawn master sprite, then optionally build an eight-direction turntable. Windows-first browser app with FastAPI, SQLite and seven MCP tools.

## Try it on Windows

1. Install Python 3.11+ (tested on 3.13). Double-click **Start Studio.cmd**. First launch installs dependencies. Keep the console open.
2. Import concept art. Select **Single sprite** or **360? ? 8 directions**. Describe important colors, gear and anatomical sides in Design notes.
3. With **My image agent**, copy the prompt and attach the concept to your agent. Return its transparent PNG using **Import master PNG**. Alternatively configure your own paid API key as described below.
4. Review the candidate, approve it and export the 64?96 front PNG. For eight directions, attach the approved front to the next prompt and import the returned landscape 4?2 PNG. Keep clear margins around each character.
5. Preview the rotation. Select a non-front direction to replace it, or front to rebuild the set. Export a frame or a horizontal 512?96 strip ordered S, SE, E, NE, N, NW, W, SW.

The studio replaces the sheet's first cell with the approved front. Other views snap to its palette and baseline. Inspect the result for drift, reversed accessories or incorrect poses. The preview cycles eight drawings. There is no 3D geometry or automatic semantic validation. Revisions are saved locally in Pixel converter history. The active approval session resets on reload.

### Optional paid generation

Set OPENAI_API_KEY in the server process environment before launching. Choose OpenAI API and confirm each request. The server sends the concept for the master, or the original approved redraw for additional views, with your design notes to the [OpenAI Images API](https://developers.openai.com/api/docs/guides/image-generation). This adapter uses gpt-image-1.5 with transparent PNG output. It requires separate billing and model access. The provider contract has mock coverage only. No credentials are needed for manual agent handoff or local processing.

### Local examples

Optionally place concept.png, master.png and sheet.png under data/demo. Restart and choose **Load local example**. This pre-generated shortcut skips review and never calls a provider. The folder is ignored by Git. Run the optional browser test with Playwright and Chrome using python -m tests.turn_smoke. The test saves versions and writes exports under outputs.

[Studio, API, storage and MCP setup](docs/mvp.md) ? [Product plan](docs/product.md) ? [Architecture proposal](docs/architecture.md)

## Pixel converter

The separate Pixel converter page processes existing art and lists saved versions. Aseprite integration remains deferred.

![Converter with a synthetic example](docs/studio.png)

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
