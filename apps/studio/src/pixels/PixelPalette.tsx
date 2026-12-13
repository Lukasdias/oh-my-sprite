import { Swatches } from "./Swatches";
import clsx from "clsx";
import { Check, Maximize, Minus, Plus, X } from "lucide-react";
import { motion } from "motion/react";
import { Spinner } from "../Spinner";
import { tr } from "../i18n";

import { type PixelEditorModel } from "./usePixelEditor";

export function PixelPalette({
  color,
  setColor,
  palette,
  over,
  limit,
  brush,
  setBrush,
  setZoom,
  scale,
  w,
  h,
  hover,
  saving,
  dirty,
  draftId,
  onCancel,
  onSave,
  encoded,
}: PixelEditorModel["pixelPalette"]) {
  return (
    <footer className="pe-footer">
      <div className="pe-colors">
        <label className="pe-current" data-tip={tr("Current color") + " · " + color}>
          <input
            type="color"
            aria-label={tr("Current color")}
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
        </label>
        <Swatches color={color} onPick={setColor} />
        <div className="pe-palette" role="list" aria-label={tr("Sprite colors")}>
          {palette.map((c) => (
            <button
              key={c}
              role="listitem"
              style={{ background: c }}
              aria-label={tr("Use color") + " " + c}
              aria-pressed={c === color}
              onClick={() => setColor(c)}
            />
          ))}
        </div>
        <small className={clsx("pe-count", over && "bad")} aria-live="polite">
          {tr("{{count}} / {{limit}} colors", { count: palette.length, limit })}
        </small>
      </div>
      <div className="pe-row">
        <div className="segment" role="group" aria-label={tr("Brush size")}>
          {[1, 2, 3].map((n) => (
            <button
              key={n}
              aria-pressed={brush === n}
              aria-label={tr("Brush {{size}} px", { size: n })}
              onClick={() => setBrush(n)}
            >
              {brush === n && <motion.span layoutId="pe-brush" className="selected" />}
              <span className="relative">{n}px</span>
            </button>
          ))}
        </div>
        <div className="pe-zoom">
          <button aria-label={tr("Zoom out")} onClick={() => setZoom(Math.max(1, scale - 1))}>
            <Minus />
          </button>
          <span>{scale * 100}%</span>
          <button aria-label={tr("Zoom in")} onClick={() => setZoom(Math.min(32, scale + 1))}>
            <Plus />
          </button>
          <button aria-label={tr("Fit to screen")} onClick={() => setZoom(0)}>
            <Maximize />
          </button>
        </div>
        <small className="pe-coords">
          {w} × {h} px{hover ? ` · ${hover[0]}, ${hover[1]}` : ""}
        </small>
        <div className="pe-actions">
          {over && (
            <small role="status" className="bad">
              {tr("Reduce to {{limit}} colors to save.", { limit })}
            </small>
          )}
          <button
            className="soft"
            disabled={saving}
            onClick={() => {
              if (!dirty || confirm(tr("Discard unsaved pixel edits?"))) {
                localStorage.removeItem(draftId);
                onCancel();
              }
            }}
          >
            <X /> {tr("Cancel")}
          </button>
          <button
            className="blue"
            disabled={!dirty || over || saving}
            aria-busy={saving}
            onClick={() => onSave(new Blob([encoded], { type: "application/json" }))}
          >
            {saving ? <Spinner /> : <Check />}
            {saving ? tr("Saving version") : tr("Save as new version")}
          </button>
        </div>
      </div>
    </footer>
  );
}
