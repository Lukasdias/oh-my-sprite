import { rgb, type Tool } from "./drawing";

export function brushes(
  pixels: { current: Uint8ClampedArray | null },
  w: number,
  h: number,
  color: string,
  brush: number,
  mirror: boolean,
) {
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
    const value = rgb(color);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (
          !solid(x, y) &&
          (solid(x + 1, y) || solid(x - 1, y) || solid(x, y + 1) || solid(x, y - 1))
        )
          put(x, y, value);
  }
  return { line, fill, outline };
}
