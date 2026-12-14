import { useEffect, useRef, useState, type RefObject } from "react";

type Point = [number, number];
type Box = { x: number; y: number; width: number; height: number };
type Region = Box & { pixels: Uint8ClampedArray };

function extract(data: Uint8ClampedArray, w: number, box: Box, cut: boolean): Region {
  const { x, y, width, height } = box;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const i = ((y + row) * w + x) * 4;
    pixels.set(data.subarray(i, i + width * 4), row * width * 4);
    if (cut) data.fill(0, i, i + width * 4);
  }
  return { ...box, pixels };
}

function paste(data: Uint8ClampedArray, w: number, region: Region, x: number, y: number) {
  const { pixels, width, height } = region;
  for (let row = 0; row < height; row++)
    for (let col = 0; col < width; col++) {
      const i = (row * width + col) * 4;
      if (pixels[i + 3]) data.set(pixels.subarray(i, i + 4), ((y + row) * w + x + col) * 4);
    }
  return { x, y, width, height };
}

const arrows: Record<string, Point> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const clamp = (n: number, max: number) => Math.min(max, Math.max(n, 0));

export function useMarquee(
  enabled: boolean,
  w: number,
  h: number,
  pixels: RefObject<Uint8ClampedArray | null>,
  commit: (fn: () => void) => void,
) {
  const [box, select] = useState<Box>();
  const start = useRef<Point | null>(null);
  const clipboard = useRef<Region | null>(null);
  function drag([x, y]: Point) {
    if (!start.current) return;
    const [a, b] = start.current;
    x = clamp(x, w - 1);
    y = clamp(y, h - 1);
    select({
      x: Math.min(x, a),
      y: Math.min(y, b),
      width: Math.abs(x - a) + 1,
      height: Math.abs(y - b) + 1,
    });
  }
  function begin(p: Point) {
    start.current = [clamp(p[0], w - 1), clamp(p[1], h - 1)];
    drag(p);
  }
  useEffect(() => {
    if (!enabled) return;
    function handle(e: KeyboardEvent) {
      const data = pixels.current;
      if (!data || (e.target as Element).closest("input,select,textarea")) return;
      const key = e.key.toLowerCase();
      if (key === "escape") return select(undefined);
      if (e.metaKey || e.ctrlKey) {
        const saved = clipboard.current;
        if (key === "v" && saved) {
          e.preventDefault();
          commit(() =>
            select(
              paste(
                data,
                w,
                saved,
                clamp(box?.x ?? saved.x, w - saved.width),
                clamp(box?.y ?? saved.y, h - saved.height),
              ),
            ),
          );
        } else if (box && (key === "c" || key === "x")) {
          e.preventDefault();
          if (key === "c") clipboard.current = extract(data, w, box, false);
          else
            commit(() => {
              clipboard.current = extract(data, w, box, true);
            });
        }
      } else if (box && arrows[e.key]) {
        e.preventDefault();
        const [dx, dy] = arrows[e.key];
        const x = clamp(box.x + dx, w - box.width),
          y = clamp(box.y + dy, h - box.height);
        if (x !== box.x || y !== box.y)
          commit(() => select(paste(data, w, extract(data, w, box, true), x, y)));
      } else if (box && key === "delete") {
        e.preventDefault();
        commit(() => extract(data, w, box, true));
      }
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [enabled, box, w, h, pixels, commit]);
  return {
    begin,
    drag,
    end: () => {
      start.current = null;
    },
    box: enabled ? box : undefined,
  };
}
