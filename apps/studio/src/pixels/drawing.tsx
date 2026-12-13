import { tr } from "../i18n";

export type Tool = "pencil" | "eraser" | "fill" | "picker";
export const toolKeys: Record<string, Tool> = {
  b: "pencil",
  e: "eraser",
  g: "fill",
  i: "picker",
};
export const hex = (r: number, g: number, b: number) =>
  "#" + ((r << 16) | (g << 8) | b).toString(16).padStart(6, "0");
export const rgb = (h: string) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

export async function load(src: string) {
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
