# oh-my-sprite

Build pixel sprites at 64 × 96, 96 × 144 or 128 × 192. Edit them by hand or with AI, preview eight directions, and export animations as PNG strips with JSON frame data.

## Run locally

```sh
docker compose up -d --build studio
```

Open [Studio](http://127.0.0.1:8765/). Switch between English and Brazilian Portuguese in **Settings**. Saved work lives in `./data`.

**Keep Studio on localhost.** There’s no login. Other programs on your computer can access saved work and request paid generations.

## Projects and recovery

Open **Settings** to switch projects, create a backup or restore a copy. **Generation history** lets you download completed images after a reload. Studio keeps seven daily startup snapshots for each active project. Save work before switching browsers or ports. [Recovery details](docs/product.md#projects-and-recovery).

## Create a sprite

Choose **New concept** or drop a PNG or JPEG into Studio. Select **Sprite**. Import a transparent drawing or generate one, then approve the front view. For a full turn, import or generate a 4 × 2 sheet. Export one frame or the 512 × 96 strip.

![Sprite editor showing a robot, its palette, and eight directions](docs/studio.png)

## Edit a sprite

Open a sprite and use **Edit sprite** in the right panel. Each save creates a new version. The previous one stays in **Versions**.

- **Pixel editor**: pencil (B), eraser (E or right click), fill (G), eyedropper (I or Alt), mirror (M), 1–3 px brushes, 1 px outline, undo (Ctrl+Z) and redo (Ctrl+Shift+Z). Sprites stay within 32 colors.
- **AI enhance**: add an effect such as fire, ice or glow, raise the pixel density to 96 × 144 or 128 × 192, or both. Compare before and after, then accept or reject.
- **Double pixels**: enlarge 64 × 96 to 128 × 192 without AI, then add detail by hand.

Use the layer bar to add, duplicate, hide, reorder, flip or delete a layer. Save up to 12 layers per view. Reopen the saved version in **Pixel editor** to keep editing them. PNG exports and AI requests use the visible composite.

Press **S** and drag a rectangle on the active layer. Use the arrow keys to move pixels, Ctrl+X/C/V to cut, copy or paste within the editor, Delete to clear and Esc to deselect. The bookmark button saves the current color in this browser for the project.

In a turn, edit any view except the front. Edit the front sprite itself, then rebuild the turn.

## Animate

Select a direction and click **Animate**. Import a transparent sheet with poses in row order, or generate one and review it before saving.

| Motion | Frames | Columns × rows | Plays |
| --- | ---: | ---: | --- |
| Idle | 4 | 2 × 2 | Loop |
| Walk, Run | 8 | 4 × 2 | Loop |
| Jump, Attack | 8 | 4 × 2 | Once |
| Hurt | 4 | 2 × 2 | Once |

Before generating, choose a motion style, an intensity and optional notes. **Instructions sent to the image service** shows the exact prompt. Notes can't change the facing or frame layout.

Expand **Motion plan** to see each pose. During review, select a numbered frame and choose **Regenerate frame** to replace it with one paid request. Undo restores the previous sheet. Warnings highlight possible flips, repeated frames, clipping and changes in alignment or appearance.

Check that the character faces the same way in every frame. Set the speed, frame order, loop, ping-pong or once, and how long each frame holds. Use onion skin to compare frames, then **Save version**. The JSON export includes per-frame durations and the playback mode.

![Animation editor showing a right-facing run at 12 fps](docs/animation.png)

## Tiles

Choose **New concept**, open an image, and select **Tilemap**. To reuse the current concept, click **Tiles** in the header. The concept sets the style and palette only.

1. Pick **Top-down** (two blended terrains such as grass and a dirt path) or **Platformer** (solid ground against transparent air), a tile size of 16 or 32 px and the terrain names.
2. **Generate tileset** makes one paid request for a 4 × 4 corner tileset, or **Import sheet** uses your own. Highlighted tiles have edges that may not connect. Accept or reject.
3. Paint the map by corner with terrain A or B, resize it or roll a random layout, then **Save map**.
4. **Export for Tiled** downloads a zip with `.tmj`, `.tmx`, `.tsx` and the tileset PNG. The `.tsx` includes a terrain set, so Tiled's terrain brush works on the same tiles.

Isometric tiles are not supported yet.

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

[API and MCP setup](docs/mvp.md) · [Development and tests](AGENTS.md)
