import { Eraser, PaintBucket, Pencil, Pipette } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { tr } from "../i18n";

import { wheelZoom } from "./controls";
import { hex, load, rgb, Tool, toolKeys } from "./drawing";

export function usePixelEditor({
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
        if (
          !solid(x, y) &&
          (solid(x + 1, y) || solid(x - 1, y) || solid(x, y + 1) || solid(x, y - 1))
        )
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
    const off = wheelZoom(el, (d) => setZoom(Math.min(32, Math.max(1, zoomRef.current + d))));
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
  return {
    pixelTools: {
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
    },
    pixelCanvas: {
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
    },
    pixelPalette: {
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
      pixels,
    },
  };
}
export type PixelEditorModel = ReturnType<typeof usePixelEditor>;
