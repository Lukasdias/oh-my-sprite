# oh-my-sprite

Turn a character concept into a newly drawn master sprite, then optionally build an eight-direction turntable. Windows-first browser app with FastAPI, SQLite and seven MCP tools.

## Start with Docker Compose

Run `docker compose up --build` from the repository root with Docker running.
Open the private link printed by Studio. Keep the fragment secret. It changes on restart.
The port is published only on 127.0.0.1:8765. History and imports stay in ./data.
Stop with Ctrl+C or `docker compose down`. After changing .env, rerun `docker compose up --build`.
For a stdio MCP client, run `docker compose run --rm -T mcp` from this directory
after building Studio. It uses the same image and data without the provider key.
On Windows, MCP hosts that filter environment variables should pass through
ProgramFiles, ProgramData, APPDATA and LOCALAPPDATA so Docker can find Compose.

## Try the studio

1. Start Docker Compose as above. Keep the console open.
2. Choose **Novo sprite** and import a concept. Choose **Só frente** for one sprite or **8 direções** for eight directions. Add optional details.
3. Open settings to choose **Meu agente** or **OpenAI API**. For manual use, choose **Copiar instruções**, attach the reference to your own image agent and import the returned transparent PNG. Paid requests require confirmation.
4. Choose **Aprovar e criar sprite** for a single view. For a paid rotation choose **Aprovar e gerar 8 vistas** and confirm the second image charge. For manual rotation use the approved front as the reference and import a landscape sheet with four columns and two rows and clear margins around each figure.
5. Play the rotation and inspect each direction. Choose **Exportar** to download a single 64×96 frame or a 512×96 strip ordered S, SE, E, NE, N, NW, W, SW.

The approved front replaces the first cell. Other views use its palette and baseline. Check poses, asymmetric accessories and clothing by eye. This is an eight-frame preview. History stores approved outputs locally. New approvals save the concept and redraw too. Use the step bar to revisit them. Choose Novo sprite to work in another tab while generation runs. Confirmed image jobs run one at a time within the page. Drafts, notes and queued work are lost on refresh. Check provider usage before retrying an interrupted request. Older sheets without a recorded master can still be previewed and exported.

### Optional paid generation

Set OPENAI_API_KEY in the server environment or in the ignored .env file at the repository root. Restart the studio after a change. The process environment takes precedence. The official OpenAI Python SDK runs on the server. Confirming sends the reference and notes to the [OpenAI Images API](https://developers.openai.com/api/docs/guides/image-generation) for one low-quality transparent PNG using gpt-image-2.5-flare. API billing is separate. This model configuration has mock coverage only. Paid requests are never retried automatically.

### Interface development

The editor uses TanStack Start in SPA mode, TanStack Router, TanStack Query, Tailwind CSS, Motion springs and clsx. FastAPI serves the built client and API from the same loopback port. In apps/studio run npm ci, npm run build and npm run check. Rebuild after source changes. For native use, install Node.js 22.12+ and Python 3.11+, build the client as above, then run `python -m pip install -r requirements.txt` and `python -m apps.api` from the root.

### Local examples

Optionally place concept.png, master.png and sheet.png under data/demo. Choose **Abrir exemplo** to load those pre-generated images locally. The folder is ignored by Git. The optional Chrome integration test (python -m tests.turn_smoke) uses a temporary database and a synthetic fixture when no demo exists. Keep test exports under ignored outputs.

[Studio, API, storage and MCP setup](docs/mvp.md) · [Product plan](docs/product.md) · [Architecture proposal](docs/architecture.md)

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
