# oh-my-sprite

Build 64 × 96 pixel sprites, preview eight directions, and export idle, walk, and run animations as PNG strips with JSON frame data.

## Run locally

```sh
docker compose up -d --build studio
```

Open [Studio](http://127.0.0.1:8765/). Switch between English and Brazilian Portuguese in **Settings**. Saved work lives in `./data`.

**Keep Studio on localhost.** There’s no login. Other programs on your computer can access saved work and request paid generations.

## Create a sprite

Choose **New sprite** and open a PNG or JPEG. Import a transparent drawing or generate one, then approve the front view. For a full turn, import or generate a 4 × 2 sheet. Export one frame or the 512 × 96 strip.

![Sprite editor showing a robot, its palette, and eight directions](docs/studio.png)

## Animate

Select a direction and click **Animate**. Import a transparent sheet with poses in row order, or generate one and review it before saving.

| Motion | Frames | Columns × rows |
| --- | ---: | ---: |
| Idle | 4 | 2 × 2 |
| Walk or Run | 8 | 4 × 2 |

Check that the character faces the same way in every frame. Adjust playback speed and frame order, then **Save version**. Download the PNG and JSON separately.

![Animation editor showing a right-facing run at 12 fps](docs/animation.png)

## Optional image generation

Imports, editing, and exports work without a key. For generation, set one provider and its key in `.env` at the repository root.

| `OMS_IMAGE_PROVIDER` | Key |
| --- | --- |
| `openai` (default) | `OPENAI_API_KEY` |
| `gemini` (Nano Banana) | `GEMINI_API_KEY` |

Run `docker compose up -d studio` after changing `.env`. Each confirmed generation sends your reference and instructions to the selected service and can incur a charge. Studio never switches providers automatically.

## Development

- Watch frontend changes with `docker compose up --build --watch studio`.
- Run the stdio MCP server with `docker compose run --rm -T mcp` after building Studio.
- Stop the stack with `docker compose down`.

[API and MCP setup](docs/mvp.md) · [Development and tests](AGENTS.md) · [Pixel converter](http://127.0.0.1:8765/convert)
