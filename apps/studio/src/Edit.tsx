import { Check, Download, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { Spinner } from "./Spinner";
import { download } from "./api";
import { tr } from "./i18n";

import { Confirm, Instructions } from "./pixels/controls";

export const SIZES = ["64x96", "96x144", "128x192"];
export const EFFECTS = [
  "none",
  "glow",
  "fire",
  "ice",
  "lightning",
  "shadow",
  "poison",
  "holy",
  "worn",
] as const;
export type Effect = (typeof EFFECTS)[number];
export const effectLabels = (): Record<Effect, string> => ({
  none: tr("No effect"),
  glow: tr("Glow"),
  fire: tr("Fire"),
  ice: tr("Ice"),
  lightning: tr("Lightning"),
  shadow: tr("Shadow aura"),
  poison: tr("Poison"),
  holy: tr("Holy light"),
  worn: tr("Battle-worn"),
});
const effectHints = (): Record<Effect, string> => ({
  none: tr("Keep the look. Use with a higher density or notes."),
  glow: tr("Soft magical rim glow in one accent color"),
  fire: tr("Small stylized flames around the silhouette"),
  ice: tr("Ice crystals and cold blue highlights"),
  lightning: tr("Electric sparks arcing around the body"),
  shadow: tr("Dark purple aura with wisps"),
  poison: tr("Toxic green drips and bubbles"),
  holy: tr("Warm golden rim light and sparkles"),
  worn: tr("Scuffs, frayed cloth and bandages"),
});
export const sizeOf = (w: number, h: number) => w + "x" + h;
export const pretty = (s: string) => s.replace("x", " × ");

export function Enhance({
  id,
  width,
  height,
  configured,
  busy,
  generating,
  progress,
  onGenerate,
  onDouble,
}: {
  id: string;
  width: number;
  height: number;
  configured: boolean;
  busy: boolean;
  generating: boolean;
  progress: string;
  onGenerate: (effect: Effect, size: string, notes: string) => void;
  onDouble: () => void;
}) {
  const current = sizeOf(width, height);
  const sizes = SIZES.slice(Math.max(0, SIZES.indexOf(current)));
  const [effect, setEffect] = useState<Effect>("none");
  const [size, setSize] = useState(current);
  const [notes, write] = useState("");
  const [asking, ask] = useState(false);
  useEffect(() => {
    setSize(current);
    ask(false);
  }, [id, current]);
  const ready = effect !== "none" || size !== current || !!notes.trim();
  const query = new URLSearchParams({ effect, size, notes: notes.trim() });
  const labels = effectLabels(),
    hints = effectHints();
  if (!sizes.length) return null;
  return (
    <div className="enhance">
      <div className="groupTitle">
        <span className="flex items-center gap-2">
          <Sparkles size={14} /> {tr("AI enhance")}
        </span>
      </div>
      <p>{tr("Preview first. Nothing is saved until you accept.")}</p>
      <h3>{tr("Effect")}</h3>
      <div className="chips" role="group" aria-label={tr("Effect")}>
        {EFFECTS.map((e) => (
          <button
            key={e}
            data-tip={hints[e]}
            aria-pressed={effect === e}
            disabled={busy}
            onClick={() => setEffect(e)}
          >
            {labels[e]}
          </button>
        ))}
      </div>
      <h3>{tr("Pixel density")}</h3>
      <div className="segment" role="group" aria-label={tr("Pixel density")}>
        {sizes.map((s) => (
          <button
            key={s}
            aria-pressed={size === s}
            disabled={busy}
            data-tip={
              s === current
                ? tr("Keep the current grid")
                : tr("AI redraw with finer detail at {{size}}", { size: pretty(s) })
            }
            onClick={() => setSize(s)}
          >
            {size === s && <motion.span layoutId="tab-density" className="selected" />}
            <span className="relative">{pretty(s)}</span>
          </button>
        ))}
      </div>
      <label className="block mt-3">
        {tr("Notes")} <span className="muted">{tr("· optional")}</span>
        <textarea
          rows={2}
          maxLength={300}
          disabled={busy}
          value={notes}
          placeholder={tr("Example: flames only on the sword")}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <Instructions path={`sprites/${id}/prompt?${query}`} enabled={ready} />
      <AnimatePresence mode="wait" initial={false}>
        {asking ? (
          <Confirm
            key="confirm"
            text={tr(
              "Send this sprite to the configured image service? This is one paid request. You review the result before anything is saved.",
            )}
            label={tr("Confirm and generate")}
            onCancel={() => ask(false)}
            onConfirm={() => {
              ask(false);
              onGenerate(effect, size, notes.trim());
            }}
          />
        ) : (
          <motion.div key="go" className="grid gap-2 mt-3" initial={false}>
            <button
              className="blue"
              disabled={busy || !configured || !ready}
              aria-busy={generating}
              onClick={() => ask(true)}
            >
              {generating ? <Spinner /> : <Sparkles />}
              {generating ? progress : tr("Generate preview")}
            </button>
            {!configured && (
              <small role="status">
                {tr("Configure an image API key in .env and restart Studio.")}
              </small>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {current === "64x96" && (
        <button
          className="soft w-full mt-2"
          disabled={busy}
          data-tip={tr("Double every pixel to 128 × 192, then refine by hand. Free, no AI.")}
          onClick={onDouble}
        >
          {tr("Double pixels · free")}
        </button>
      )}
    </div>
  );
}

export function Review({
  before,
  after,
  title,
  saving,
  busy,
  onAccept,
  onReject,
}: {
  before: string;
  after: Blob;
  title: string;
  saving: boolean;
  busy: boolean;
  onAccept: () => void;
  onReject: () => void;
}) {
  const [url, setUrl] = useState("");
  const [dims, setDims] = useState<number[][]>([]);
  const [area, setArea] = useState([600, 400]);
  useEffect(() => {
    const u = URL.createObjectURL(after);
    setUrl(u);
    let live = true;
    Promise.all(
      [before, u].map(async (src) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        return [img.width, img.height];
      }),
    )
      .then((d) => live && setDims(d))
      .catch(() => undefined);
    return () => {
      live = false;
      URL.revokeObjectURL(u);
    };
  }, [after, before]);
  const observe = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const obs = new ResizeObserver(([e]) => setArea([e.contentRect.width, e.contentRect.height]));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  // Show both at the same physical height so detail differences are visible.
  const tall = Math.max(1, Math.min(area[1] - 90, (area[0] - 80) / 2 / (2 / 3)));
  return (
    <section className="review" aria-label={title}>
      <div className="review-stage checks" ref={observe}>
        {[
          [tr("Before"), before, dims[0]],
          [tr("After"), url, dims[1]],
        ].map(([name, src, d]) => (
          <figure key={name as string}>
            {src && (
              <img
                className="pix"
                src={src as string}
                alt={name as string}
                style={{ height: tall, width: (tall * 2) / 3 }}
              />
            )}
            <figcaption>
              {name as string}
              {d && (
                <small>
                  {" "}
                  · {(d as number[])[0]} × {(d as number[])[1]} px
                </small>
              )}
            </figcaption>
          </figure>
        ))}
      </div>
      <div className="nextAction">
        <p role="status">{title}</p>
        <div className="choices">
          <button
            className="soft"
            disabled={busy}
            data-tip={tr("Save the candidate PNG without adding a version")}
            onClick={() => download(url, "candidate.png")}
          >
            <Download /> {tr("Download")}
          </button>
          <button
            className="soft"
            disabled={busy}
            data-tip={tr("Discard without saving. A provider charge is not refunded.")}
            onClick={onReject}
          >
            <X /> {tr("Reject")}
          </button>
          <button className="blue" disabled={busy} aria-busy={saving} onClick={onAccept}>
            {saving ? <Spinner /> : <Check />}
            {saving ? tr("Saving version") : tr("Accept as new version")}
          </button>
        </div>
      </div>
    </section>
  );
}

export { PixelEditor } from "./pixels/PixelEditor";
export { Confirm, Instructions, wheelZoom } from "./pixels/controls";
export { compose, doubled, toPng } from "./pixels/drawing";
