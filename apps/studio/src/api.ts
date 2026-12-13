import { tr } from "./i18n";
export type Version = {
  id: string;
  asset_id: string;
  name: string;
  width: number;
  height: number;
  created: string;
  output_sha256: string;
  master_id?: string;
  parent_id?: string;
  concept_id?: string;
  warnings?: string[];
};
export const angles = () => [
  tr("Front"),
  tr("Front right"),
  tr("Right"),
  tr("Back right"),
  tr("Back"),
  tr("Back left"),
  tr("Left"),
  tr("Front left"),
];
export const codes = ["S", "SE", "E", "NE", "N", "NW", "W", "SW"];
export const labels = () => [
  tr("Front"),
  tr("Right ¾"),
  tr("Right"),
  tr("Rear right"),
  tr("Back"),
  tr("Rear left"),
  tr("Left"),
  tr("Left ¾"),
];
export async function request<T>(
  path: string,
  body?: Blob | FormData,
  paid = false,
  signal?: AbortSignal,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (paid) headers["X-OMS-Paid"] = "confirmed";
  const res = await fetch("/v1/" + path, {
    method: body ? "POST" : "GET",
    body,
    headers,
    signal,
  });
  if (!res.ok) {
    const detail = String((await res.json().catch(() => ({}))).detail || "");
    if (res.status === 413) throw Error(tr("Each image can be up to 20 MB."));
    if (
      detail.includes("valid transparent PNG") ||
      detail.includes("PNG exceeds")
    )
      throw Error(tr("Choose a PNG drawing with a transparent background."));
    if (detail.includes("No API credits"))
      throw Error(tr("No API credits left. Check your billing balance."));
    if (detail.includes("transparent") || detail.includes("Empty"))
      throw Error(
        tr("Choose a transparent PNG with space around the character."),
      );
    if (detail.includes("Uneven animation grid"))
      throw Error(tr("Each cell must have the same width and height."));
    if (detail.includes("landscape"))
      throw Error(tr("The image needs 4 equal columns and 2 equal rows."));
    if (detail.includes("API key"))
      throw Error(tr("Check the API key and restart Studio."));
    if (detail.includes("timeout") || detail.includes("timed out"))
      throw Error(tr("Generation timed out. Check usage before trying again."));
    throw Error(detail || tr("Could not finish. Check your connection."));
  }
  return res.headers.get("Content-Type")?.startsWith("image/")
    ? ((await res.blob()) as T)
    : res.json();
}

export async function split(blob: Blob, count: number) {
  const img = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = img.width / count;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const colors = new Map<string, number>();
  const frames = Array.from({ length: count }, (_, i) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, -i * canvas.width, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let j = 0; j < pixels.length; j += 4)
      if (pixels[j + 3]) {
        const key =
          "#" +
          ((pixels[j] << 16) | (pixels[j + 1] << 8) | pixels[j + 2])
            .toString(16)
            .padStart(6, "0");
        colors.set(key, (colors.get(key) || 0) + 1);
      }
    return canvas.toDataURL();
  });
  img.close();
  return {
    frames,
    colors: [...colors.keys()]
      .sort((a, b) => colors.get(b)! - colors.get(a)!)
      .slice(0, 16),
  };
}
export function download(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}
export function isSheet(v: Version) {
  return v.width === 512 && v.height === 96 && v.name.startsWith("Turntable");
}
export function title(v: Version) {
  return isSheet(v)
    ? tr("Full turn")
    : v.name === "Approved master"
      ? tr("Front view")
      : v.name;
}
