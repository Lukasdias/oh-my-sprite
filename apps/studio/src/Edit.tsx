import { Spinner } from "./Spinner";
import { tr } from "./i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import {
  Pencil,
  Eraser,
  PaintBucket,
  Pipette,
  FlipHorizontal2,
  Grid3x3,
  Undo2,
  Redo2,
  SquareDashed,
  Minus,
  Plus,
  Maximize,
  Check,
  X,
  Sparkles,
  Download,
} from "lucide-react";
import { download, request } from "./api";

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

/** Inline confirmation for paid requests. Keeps focus inside the panel. */
export function Confirm({
  text,
  label,
  onConfirm,
  onCancel,
}: {
  text: string;
  label: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <motion.div
      className="confirm"
      role="group"
      aria-label={tr("Confirm generation")}
      initial={reduced ? false : { opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 420, damping: 30 }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
    >
      <p>{text}</p>
      <div>
        <button className="soft" onClick={onCancel}>
          {tr("Cancel")}
        </button>
        <button className="blue" ref={ref} onClick={onConfirm}>
          {label}
        </button>
      </div>
    </motion.div>
  );
}

export function Instructions({ path, enabled }: { path: string; enabled: boolean }) {
  const [open, set] = useState(false);
  const prompt = useQuery({
    queryKey: ["prompt", path],
    enabled: open && enabled,
    queryFn: ({ signal }) =>
      request<{ prompt: string }>(path, undefined, false, signal),
    staleTime: Infinity,
  });
  return (
    <details
      className="instructions"
      onToggle={(e) => set((e.target as HTMLDetailsElement).open)}
    >
      <summary>{tr("Instructions sent to the image service")}</summary>
      {prompt.isLoading && (
        <span className="loading-line">
          <Spinner /> {tr("Loading")}
        </span>
      )}
      {prompt.error && <p role="alert">{prompt.error.message}</p>}
      {!enabled && <p>{tr("Choose an effect, a higher density or add notes.")}</p>}
      {prompt.data && enabled && <pre>{prompt.data.prompt}</pre>}
    </details>
  );
}


/**
 * Ctrl/⌘ + wheel (and trackpad pinch) zooms the canvas instead of the page.
 * React registers wheel listeners as passive, so this must be a native listener.
 */
export function wheelZoom(el: HTMLElement, step: (direction: 1 | -1) => void) {
  let acc = 0;
  const wheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    acc += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    if (Math.abs(acc) < 40) return;
    step(acc < 0 ? 1 : -1);
    acc = 0;
  };
  el.addEventListener("wheel", wheel, { passive: false });
  return () => el.removeEventListener("wheel", wheel);
}

type Tool = "pencil" | "eraser" | "fill" | "picker";
const toolKeys: Record<string, Tool> = {
  b: "pencil",
  e: "eraser",
  g: "fill",
  i: "picker",
};
const hex = (r: number, g: number, b: number) =>
  "#" + ((r << 16) | (g << 8) | b).toString(16).padStart(6, "0");
const rgb = (h: string) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

async function load(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  // Sprites use hard alpha. Hidden RGB is cleared so it cannot add colors.
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3] < 128) data.fill(0, i, i + 4);
    else data[i + 3] = 255;
  return data;
}

export function toPng(pixels: Uint8ClampedArray, w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
  return new Promise<Blob>((ok, fail) =>
    c.toBlob((b) => (b ? ok(b) : fail(Error(tr("Could not encode the PNG.")))), "image/png"),
  );
}

/** Replace one cell of a turntable strip. The other views stay byte-identical. */
export async function compose(strip: Blob, cell: Blob, index: number, w: number) {
  const [a, b] = await Promise.all([createImageBitmap(strip), createImageBitmap(cell)]);
  const c = document.createElement("canvas");
  c.width = a.width;
  c.height = a.height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(a, 0, 0);
  ctx.clearRect(index * w, 0, w, a.height);
  ctx.drawImage(b, index * w, 0);
  a.close();
  b.close();
  return new Promise<Blob>((ok, fail) =>
    c.toBlob((x) => (x ? ok(x) : fail(Error(tr("Could not encode the PNG.")))), "image/png"),
  );
}

export async function doubled(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.width * 2;
  c.height = img.height * 2;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return new Promise<Blob>((ok, fail) =>
    c.toBlob((x) => (x ? ok(x) : fail(Error(tr("Could not encode the PNG.")))), "image/png"),
  );
}

export function PixelEditor({
  draftId,
  src,
  width: w,
  height: h,
  limit,
  label,
  saving,
  visible,
  onSave,
  onCancel,
}: {
  draftId: string;
  src: string;
  width: number;
  height: number;
  limit: number;
  label: string;
  saving: boolean;
  visible: boolean;
  onSave: (png: Blob) => void;
  onCancel: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pixels = useRef<Uint8ClampedArray>(null);
  const original = useRef<Uint8ClampedArray>(null);
  const undo = useRef<Uint8ClampedArray[]>([]);
  const redo = useRef<Uint8ClampedArray[]>([]);
  const stroke = useRef<{ tool: Tool; last: [number, number] } | null>(null);
  const lastPoint = useRef<[number, number] | null>(null);
  const [rev, bump] = useState(0);
  const [failed, fail] = useState("");
  const [tool, setTool] = useState<Tool>("pencil");
  const [color, setColor] = useState("#000000");
  const [brush, setBrush] = useState(1);
  const [mirror, setMirror] = useState(false);
  const [grid, setGrid] = useState(true);
  const [zoom, setZoom] = useState(0);
  const [area, setArea] = useState([600, 500]);
  const [hover, setHover] = useState<[number, number] | null>(null);

  const paint = useCallback(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx && pixels.current)
      ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.current), w, h), 0, 0);
  }, [w, h]);

  useEffect(() => {
    let live = true;
    load(src)
      .then(async (data) => {
        if (!live) return;
        const cached = localStorage.getItem(draftId);
        pixels.current = cached ? await load(cached).catch(() => data) : data;
        if (!live) return;
        if (pixels.current.length !== data.length) pixels.current = data;
        original.current = data.slice();
        undo.current = [];
        redo.current = [];
        paint();
        // Start with the darkest visible color, usually the outline.
        let best = 766;
        for (let i = 0; i < data.length; i += 4)
          if (data[i + 3] && data[i] + data[i + 1] + data[i + 2] < best) {
            best = data[i] + data[i + 1] + data[i + 2];
            setColor(hex(data[i], data[i + 1], data[i + 2]));
          }
        bump((n) => n + 1);
      })
      .catch(() => live && fail(tr("Could not open this PNG. Try another image.")));
    return () => {
      live = false;
    };
  }, [src, paint]);

  const { palette, dirty } = useMemo(() => {
    const data = pixels.current;
    const counts = new Map<string, number>();
    let changed = false;
    if (data) {
      for (let i = 0; i < data.length; i += 4) {
        if (!changed && data[i + 3] !== original.current![i + 3]) changed = true;
        if (!data[i + 3]) continue;
        if (
          !changed &&
          (data[i] !== original.current![i] ||
            data[i + 1] !== original.current![i + 1] ||
            data[i + 2] !== original.current![i + 2])
        )
          changed = true;
        const k = hex(data[i], data[i + 1], data[i + 2]);
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    return {
      palette: [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!),
      dirty: changed,
    };
  }, [rev]);
  const over = palette.length > limit;

  useEffect(() => {
    if (!rev || !canvas.current) return;
    try {
      if (dirty) localStorage.setItem(draftId, canvas.current.toDataURL());
      else localStorage.removeItem(draftId);
    } catch {
      fail(tr("Draft storage full. Save your work now."));
    }
  }, [rev, dirty, draftId]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function snapshot() {
    undo.current.push(pixels.current!.slice());
    if (undo.current.length > 100) undo.current.shift();
    redo.current = [];
  }
  function history(from: typeof undo, to: typeof undo) {
    const state = from.current.pop();
    if (!state) return;
    to.current.push(pixels.current!.slice());
    pixels.current!.set(state);
    paint();
    bump((n) => n + 1);
  }
  function put(x: number, y: number, value: number[] | null) {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4;
    const d = pixels.current!;
    if (value) {
      d[i] = value[0];
      d[i + 1] = value[1];
      d[i + 2] = value[2];
      d[i + 3] = 255;
    } else d.fill(0, i, i + 4);
  }
  function stamp(x: number, y: number, t: Tool) {
    const value = t === "eraser" ? null : rgb(color);
    const start = -Math.floor((brush - 1) / 2);
    for (let dy = start; dy < start + brush; dy++)
      for (let dx = start; dx < start + brush; dx++) {
        put(x + dx, y + dy, value);
        if (mirror) put(w - 1 - (x + dx), y + dy, value);
      }
  }
  function line([x0, y0]: [number, number], [x1, y1]: [number, number], t: Tool) {
    const dx = Math.abs(x1 - x0),
      dy = -Math.abs(y1 - y0),
      sx = x0 < x1 ? 1 : -1,
      sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      stamp(x0, y0, t);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }
  function fill(x: number, y: number) {
    const d = pixels.current!;
    const at = (px: number, py: number) => (py * w + px) * 4;
    const seed = at(x, y);
    const target = [d[seed], d[seed + 1], d[seed + 2], d[seed + 3]];
    const value = rgb(color);
    if (target[3] && target[0] === value[0] && target[1] === value[1] && target[2] === value[2])
      return;
    const same = (i: number) =>
      d[i + 3] === target[3] &&
      (!target[3] || (d[i] === target[0] && d[i + 1] === target[1] && d[i + 2] === target[2]));
    const seen = new Uint8Array(w * h);
    const stack = [[x, y]];
    while (stack.length) {
      const [px, py] = stack.pop()!;
      if (px < 0 || py < 0 || px >= w || py >= h || seen[py * w + px]) continue;
      seen[py * w + px] = 1;
      if (!same(at(px, py))) continue;
      put(px, py, value);
      stack.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
    }
  }
  function outline() {
    const d = pixels.current!;
    const source = d.slice();
    const solid = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < w && y < h && source[(y * w + x) * 4 + 3] > 0;
    snapshot();
    const value = rgb(color);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (!solid(x, y) && (solid(x + 1, y) || solid(x - 1, y) || solid(x, y + 1) || solid(x, y - 1)))
          put(x, y, value);
    paint();
    bump((n) => n + 1);
  }
  function point(e: React.PointerEvent): [number, number] {
    const box = canvas.current!.getBoundingClientRect();
    return [
      Math.floor(((e.clientX - box.left) / box.width) * w),
      Math.floor(((e.clientY - box.top) / box.height) * h),
    ];
  }
  function pick([x, y]: [number, number]) {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4,
      d = pixels.current!;
    if (d[i + 3]) setColor(hex(d[i], d[i + 1], d[i + 2]));
  }

  const fit = Math.max(1, Math.floor(Math.min((area[0] - 48) / w, (area[1] - 48) / h)));
  const scale = zoom || fit;

  useEffect(() => {
    if (!visible) return;
    function key(e: KeyboardEvent) {
      if ((e.target as Element).closest("input,textarea,select")) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") {
        e.preventDefault();
        if (e.shiftKey) history(redo, undo);
        else history(undo, redo);
      } else if ((e.ctrlKey || e.metaKey) && k === "y") {
        e.preventDefault();
        history(redo, undo);
      } else if (e.ctrlKey || e.metaKey || e.altKey) return;
      else if (toolKeys[k]) setTool(toolKeys[k]);
      else if (k === "m") setMirror((m) => !m);
      else if (k === "[") setBrush((b) => Math.max(1, b - 1));
      else if (k === "]") setBrush((b) => Math.min(3, b + 1));
      else if (k === "+" || k === "=") setZoom(Math.min(32, scale + 1));
      else if (k === "-") setZoom(Math.max(1, scale - 1));
      else if (k === "0") setZoom(0);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [visible, scale]);

  const zoomRef = useRef(scale);
  zoomRef.current = scale;
  const observe = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const obs = new ResizeObserver(([e]) => setArea([e.contentRect.width, e.contentRect.height]));
    obs.observe(el);
    const off = wheelZoom(el, (d) =>
      setZoom(Math.min(32, Math.max(1, zoomRef.current + d))),
    );
    return () => {
      obs.disconnect();
      off();
    };
  }, []);

  const tools: [Tool, typeof Pencil, string][] = [
    ["pencil", Pencil, tr("Pencil (B)")],
    ["eraser", Eraser, tr("Eraser (E) · right click also erases")],
    ["fill", PaintBucket, tr("Fill (G)")],
    ["picker", Pipette, tr("Eyedropper (I) · or hold Alt")],
  ];
  const start = -Math.floor((brush - 1) / 2);
  return (
    <section className="pixel-editor" aria-label={tr("Pixel editor")}>
      <div className="pe-tools" role="toolbar" aria-label={tr("Drawing tools")}>
        {tools.map(([id, Icon, tip]) => (
          <button
            key={id}
            aria-label={tip}
            aria-pressed={tool === id}
            onClick={() => setTool(id)}
          >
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
                  if (!stroke.current) return;
                  line(stroke.current.last, p, stroke.current.tool);
                  stroke.current.last = p;
                  lastPoint.current = p;
                  paint();
                }}
                onPointerUp={() => {
                  if (stroke.current) bump((n) => n + 1);
                  stroke.current = null;
                }}
                onPointerLeave={() => setHover(null)}
              />
              {grid && scale >= 6 && (
                <div
                  className="pe-grid"
                  style={{ backgroundSize: `${scale}px ${scale}px` }}
                />
              )}
              {mirror && <div className="pe-axis" />}
              {hover && tool !== "fill" && tool !== "picker" && (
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
                if (!dirty || confirm(tr("Discard unsaved pixel edits?"))) { localStorage.removeItem(draftId); onCancel(); }
              }}
            >
              <X /> {tr("Cancel")}
            </button>
            <button
              className="blue"
              disabled={!dirty || over || saving}
              aria-busy={saving}
              onClick={async () => onSave(await toPng(pixels.current!, w, h))}
            >
              {saving ? <Spinner /> : <Check />}
              {saving ? tr("Saving version") : tr("Save as new version")}
            </button>
          </div>
        </div>
      </footer>
    </section>
  );
}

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
              {d && <small> · {(d as number[])[0]} × {(d as number[])[1]} px</small>}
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
