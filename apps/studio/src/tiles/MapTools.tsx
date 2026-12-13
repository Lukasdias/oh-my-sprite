import { Dices, Grid3x3, Minus, Plus, Redo2, Undo2 } from "lucide-react";
import { motion } from "motion/react";
import { tr } from "../i18n";
import { MAX_ZOOM } from "./useMapPainter";

import { type MapsModel } from "./useMapPainter";

export function MapTools({
  brush,
  setBrush,
  tileset,
  terrains,
  sizeInput,
  busy,
  draft,
  setSeed,
  seed,
  sample,
  grid,
  setGrid,
  undo,
  history,
  redo,
  setZoom,
  scale,
}: MapsModel["mapTools"]) {
  return (
    <div className="map-tools" role="toolbar" aria-label={tr("Map tools")}>
      <div className="segment" role="group" aria-label={tr("Brush")}>
        {([1, 0] as const).map((v) => (
          <button
            key={v}
            aria-pressed={brush === v}
            data-tip={v ? tr("Paint terrain B (B)") : tr("Paint terrain A (A)")}
            onClick={() => setBrush(v)}
          >
            {brush === v && <motion.span layoutId={"brush" + tileset.id} className="selected" />}
            <span className="relative">{v ? terrains.b : terrains.a}</span>
          </button>
        ))}
      </div>
      {sizeInput("width")}
      {sizeInput("height")}
      <button
        aria-label={tr("New random map")}
        disabled={busy || !draft}
        onClick={() => {
          setSeed(seed + 1);
          if (draft) sample(draft.width, draft.height, seed + 1);
        }}
      >
        <Dices />
      </button>
      <button aria-label={tr("Tile grid")} aria-pressed={grid} onClick={() => setGrid(!grid)}>
        <Grid3x3 />
      </button>
      <button
        aria-label={tr("Undo (Ctrl+Z)")}
        disabled={!undo.current.length}
        onClick={() => history(undo, redo)}
      >
        <Undo2 />
      </button>
      <button
        aria-label={tr("Redo (Ctrl+Shift+Z)")}
        disabled={!redo.current.length}
        onClick={() => history(redo, undo)}
      >
        <Redo2 />
      </button>
      <div className="pe-zoom">
        <button aria-label={tr("Zoom out")} onClick={() => setZoom(Math.max(1, scale - 1))}>
          <Minus />
        </button>
        <span>{scale * 100}%</span>
        <button aria-label={tr("Zoom in")} onClick={() => setZoom(Math.min(MAX_ZOOM, scale + 1))}>
          <Plus />
        </button>
      </div>
    </div>
  );
}
