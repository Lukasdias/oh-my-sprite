import { load } from "./drawing";

export type Layer = { name: string; visible: boolean; data: Uint8ClampedArray };
export type Stack = { layers: Layer[]; active: number };
export type StoredLayer = Omit<Layer, "data"> & { rgba: string };

export function flatten(layers: Layer[]) {
  const result = new Uint8ClampedArray(layers[0].data.length);
  for (const { visible, data } of layers) {
    if (!visible) continue;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]) {
        result[i] = data[i];
        result[i + 1] = data[i + 1];
        result[i + 2] = data[i + 2];
        result[i + 3] = 255;
      }
    }
  }
  return result;
}

export function serialize(layers: Layer[]) {
  return JSON.stringify(
    layers.map(({ name, visible, data }) => {
      let bytes = "";
      for (let i = 0; i < data.length; i += 8192)
        bytes += String.fromCharCode(...data.subarray(i, i + 8192));
      return { name, visible, rgba: btoa(bytes) };
    }),
  );
}

export function decode(rows: StoredLayer[], length: number): Layer[] {
  if (!rows.length || rows.length > 12) throw Error();
  return rows.map(({ name, visible, rgba }) => {
    const bytes = atob(rgba);
    if (bytes.length !== length) throw Error();
    return { name, visible, data: Uint8ClampedArray.from(bytes, (c) => c.charCodeAt(0)) };
  });
}

export async function restoreDraft(key: string, saved: Layer[]): Promise<Layer[]> {
  const cached = localStorage.getItem(key);
  if (!cached) return saved;
  const length = saved[0].data.length;
  if (cached.startsWith("data:image/png")) {
    const data = await load(cached);
    if (data.length !== length) throw Error();
    return [{ ...saved[0], data }];
  }
  return decode(JSON.parse(cached), length);
}

export function flip(layer: Layer, w: number, h: number, vertical: boolean) {
  const copy = layer.data.slice();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const src = 4 * (y * w + x);
      const dst = 4 * (vertical ? (h - y - 1) * w + x : y * w + w - x - 1);
      layer.data.set(copy.subarray(src, src + 4), dst);
    }
}
