import { brushes } from "./brushes";
import { useMarquee } from "./useMarquee";
import { useLayerDocument } from "./useLayerDocument";
import { Scan, Eraser, PaintBucket, Pencil, Pipette } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { tr } from "../i18n";

import { wheelZoom } from "./controls";
import { hex, Tool, toolKeys } from "./drawing";

export function usePixelEditor({
  draftId,
  path,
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
  path: string;
  src: string;
  width: number;
  height: number;
  limit: number;
  label: string;
  saving: boolean;
  visible: boolean;
  onSave: (document: Blob) => void;
  onCancel: () => void;
}) {
  const stroke = useRef<{ tool: Tool; last: [number, number] } | null>(null);
  const lastPoint = useRef<[number, number] | null>(null);
  const [tool, setTool] = useState<Tool>("pencil");
  const [color, setColor] = useState("#000000");
  const [brush, setBrush] = useState(1);
  const [mirror, setMirror] = useState(false);
  const [grid, setGrid] = useState(true);
  const [zoom, setZoom] = useState(0);
  const [area, setArea] = useState([600, 500]);
  const [hover, setHover] = useState<[number, number] | null>(null);

  const {
    canvas,
    pixels,
    composite,
    rev,
    bump,
    failed,
    paint,
    undo,
    redo,
    snapshot,
    history,
    dirty,
    encoded,
    layerPanel,
  } = useLayerDocument(src, path, draftId, w, h, setColor);
  const marquee = useMarquee(
    visible && !saving && tool === "select",
    w,
    h,
    pixels,
    layerPanel.change,
  );
  const palette = useMemo(() => {
    const data = composite.current;
    const counts = new Map<string, number>();
    if (data)
      for (let i = 0; i < data.length; i += 4) {
        if (!data[i + 3]) continue;
        const k = hex(data[i], data[i + 1], data[i + 2]);
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!);
  }, [rev]);
  const over = palette.length > limit;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const { line, fill, outline } = brushes(pixels, w, h, color, brush, mirror);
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
      d = composite.current!;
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
    ["select", Scan, tr("Select (S) · arrows move, Ctrl+C/X/V, Delete, Esc")],
    ["pencil", Pencil, tr("Pencil (B)")],
    ["eraser", Eraser, tr("Eraser (E) · right click also erases")],
    ["fill", PaintBucket, tr("Fill (G)")],
    ["picker", Pipette, tr("Eyedropper (I) · or hold Alt")],
  ];
  const start = -Math.floor((brush - 1) / 2);
  return {
    layerPanel,
    pixelTools: {
      tools,
      tool,
      setTool,
      mirror,
      setMirror,
      grid,
      setGrid,
      pixels,
      outline: () => layerPanel.change(outline),
      undo,
      history,
      redo,
    },
    pixelCanvas: {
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
      encoded,
    },
  };
}
export type PixelEditorModel = ReturnType<typeof usePixelEditor>;
