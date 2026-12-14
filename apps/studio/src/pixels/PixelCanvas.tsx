import clsx from "clsx";
import { tr } from "../i18n";

import { Tool } from "./drawing";
import { type PixelEditorModel } from "./usePixelEditor";

export function PixelCanvas({
  marquee,
  observe,
  tool,
  w,
  scale,
  h,
  canvas,
  label,
  pixels,
  saving,
  point,
  pick,
  snapshot,
  fill,
  lastPoint,
  line,
  stroke,
  paint,
  bump,
  setHover,
  grid,
  mirror,
  hover,
  start,
  brush,
  failed,
}: PixelEditorModel["pixelCanvas"]) {
  return (
    <div className="pe-canvas checks" ref={observe}>
      <div className="scroll">
        <div className="bed">
          <div
            className={clsx("pe-board", "cursor-" + tool)}
            style={{ width: w * scale, height: h * scale }}
          >
            <canvas
              ref={canvas}
              width={w}
              height={h}
              aria-label={tr("Editable sprite · {{label}}", { label })}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                if (!pixels.current || e.button === 1 || saving) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                const p = point(e);
                const t: Tool = e.button === 2 ? "eraser" : e.altKey ? "picker" : tool;
                if (t === "select") return marquee.begin(p);
                if (t === "picker") return pick(p);
                snapshot();
                if (t === "fill") {
                  if (p[0] >= 0 && p[1] >= 0 && p[0] < w && p[1] < h) fill(...p);
                } else {
                  const from = e.shiftKey && lastPoint.current ? lastPoint.current : p;
                  line(from, p, t);
                  stroke.current = { tool: t, last: p };
                }
                lastPoint.current = p;
                paint();
                bump((n) => n + 1);
              }}
              onPointerMove={(e) => {
                const p = point(e);
                setHover(p[0] >= 0 && p[1] >= 0 && p[0] < w && p[1] < h ? p : null);
                if (tool === "select") marquee.drag(p);
                if (!stroke.current) return;
                line(stroke.current.last, p, stroke.current.tool);
                stroke.current.last = p;
                lastPoint.current = p;
                paint();
              }}
              onLostPointerCapture={() => {
                marquee.end();
                if (stroke.current) {
                  stroke.current = null;
                  bump((n) => n + 1);
                }
              }}
              onPointerUp={() => {
                marquee.end();
                if (stroke.current) bump((n) => n + 1);
                stroke.current = null;
              }}
              onPointerLeave={() => setHover(null)}
            />
            {grid && scale >= 6 && (
              <div className="pe-grid" style={{ backgroundSize: `${scale}px ${scale}px` }} />
            )}
            {mirror && <div className="pe-axis" />}
            {marquee.box && (
              <div
                className="pe-selection"
                style={{
                  left: marquee.box.x * scale,
                  top: marquee.box.y * scale,
                  width: marquee.box.width * scale,
                  height: marquee.box.height * scale,
                }}
              />
            )}
            {hover && tool !== "select" && tool !== "fill" && tool !== "picker" && (
              <div
                className="pe-cursor"
                style={{
                  left: (hover[0] + start) * scale,
                  top: (hover[1] + start) * scale,
                  width: brush * scale,
                  height: brush * scale,
                }}
              />
            )}
          </div>
        </div>
      </div>
      {failed && (
        <div className="error" role="alert">
          {failed}
        </div>
      )}
    </div>
  );
}
