import { FlipHorizontal2, Grid3x3, Redo2, SquareDashed, Undo2 } from "lucide-react";
import { motion } from "motion/react";
import { tr } from "../i18n";

import { type PixelEditorModel } from "./usePixelEditor";

export function PixelTools({
  tools,
  tool,
  setTool,
  mirror,
  setMirror,
  grid,
  setGrid,
  pixels,
  outline,
  undo,
  history,
  redo,
}: PixelEditorModel["pixelTools"]) {
  return (
    <div className="pe-tools" role="toolbar" aria-label={tr("Drawing tools")}>
      {tools.map(([id, Icon, tip]) => (
        <button key={id} aria-label={tip} aria-pressed={tool === id} onClick={() => setTool(id)}>
          {tool === id && <motion.span layoutId="pe-tool" className="pe-selected" />}
          <Icon />
        </button>
      ))}
      <hr />
      <button
        aria-label={tr("Mirror horizontally (M)")}
        aria-pressed={mirror}
        onClick={() => setMirror(!mirror)}
      >
        <FlipHorizontal2 />
      </button>
      <button aria-label={tr("Pixel grid")} aria-pressed={grid} onClick={() => setGrid(!grid)}>
        <Grid3x3 />
      </button>
      <button
        aria-label={tr("Add a 1 px outline in the current color")}
        disabled={!pixels.current}
        onClick={outline}
      >
        <SquareDashed />
      </button>
      <hr />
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
    </div>
  );
}
