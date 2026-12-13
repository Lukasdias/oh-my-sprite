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
  edit?: "pixels" | "effect" | "density";
  effect?: string;
  colors?: number;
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
export function projectId() {
  return new URLSearchParams(location.search).get("project") || "default";
}
export function draftKey(key: string) {
  return "oms:" + projectId() + ":" + key;
}
export type Job = {
  provider?: string;
  model?: string;
  estimate_usd?: number | null;
  id: string;
  operation: string;
  created: string;
  status: string;
  error?: string;
};
export async function request<T>(
  path: string,
  body?: Blob | FormData,
  paid = false,
  signal?: AbortSignal,
): Promise<T> {
  const headers: Record<string, string> = {};
  headers["X-OMS-Project"] = projectId();
  if (paid) {
    headers["X-OMS-Paid"] = "confirmed";
    headers["Idempotency-Key"] = crypto.randomUUID().replaceAll("-", "");
  }
  let res = await fetch("/v1/" + path, {
    method: body ? "POST" : "GET",
    body,
    headers,
    signal,
  });
  if (paid && res.status === 202) {
    const { id } = await res.json();
    for (;;) {
      const job = await request<Job>("jobs/" + id, undefined, false, signal);
      if (job.status === "completed")
        return request<T>("jobs/" + id + "?result=true", undefined, false, signal);
      if (job.status === "failed") {
        res = Response.json({ detail: job.error }, { status: 422 });
        break;
      }
      if (job.status === "cancelled") throw Error(tr("Generation cancelled"));
      if (job.status === "interrupted")
        throw Error(tr("Generation interrupted. Check usage before retrying."));
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  if (!res.ok) {
    if (res.status === 429) throw Error(tr("Generation queue full. Try later."));
    const problem = await res.json().catch(() => ({}));
    if (problem.code === "storage_unavailable")
      throw Error(tr("Cannot access this workspace. Check disk space and Studio version."));
    if (problem.code === "project_missing")
      throw Error(tr("Project unavailable. Open Studio from the root URL."));
    const detail = String(problem.detail || "");
    if (detail === "generation_failed")
      throw Error(tr("Generation failed. Check usage before retrying."));
    if (res.status === 413) throw Error(tr("Each image can be up to 20 MB."));
    if (detail.includes("front is locked"))
      throw Error(tr("The approved front is locked. Edit the front sprite instead."));
    if (detail.includes("identical"))
      throw Error(
        tr("The seven extra views are identical. Use a sheet with different directions."),
      );
    const colors = detail.match(/at most (\d+) colors/);
    if (colors) throw Error(tr("Reduce to {{limit}} colors to save.", { limit: colors[1] }));
    if (detail.includes("No visible pixels"))
      throw Error(tr("The sprite needs at least one visible pixel."));
    if (detail.includes("Top-down tiles"))
      throw Error(tr("Top-down tiles must be fully opaque. Remove transparent pixels."));
    if (
      detail.includes("4 equal columns and 4 equal rows") ||
      detail.includes("Tiles must be square")
    )
      throw Error(tr("Use a sheet of 16 square tiles in 4 columns and 4 rows."));
    const tile = detail.match(/^Tile (\d+) is empty/);
    if (tile)
      throw Error(
        tr("Tile {{n}} is empty. Every tile except the first needs ground.", { n: tile[1] }),
      );
    if (detail.includes("Incompatible tilemap") || detail.includes("Incompatible tileset"))
      throw Error(tr("This map belongs to another tileset. Reload and try again."));
    if (detail.includes("tiles per side") || detail.includes("Terrain needs"))
      throw Error(tr("Could not save the map. Check its size and try again."));
    if (detail.includes("did not return a valid PNG"))
      throw Error(
        tr("The image service returned an unusable image. Check usage before trying again."),
      );
    if (detail.includes("fully opaque"))
      throw Error(tr("Use fully opaque or fully transparent pixels."));
    if (detail.includes("density can only increase"))
      throw Error(tr("Pixel density can only increase."));
    if (detail.includes("Choose an effect"))
      throw Error(tr("Choose an effect, a higher density or add notes."));
    if (detail.includes("Confirm the provider")) throw Error(tr("Confirm the paid request first."));
    if (detail.includes("valid transparent PNG") || detail.includes("PNG exceeds"))
      throw Error(tr("Choose a PNG drawing with a transparent background."));
    if (detail.includes("No API credits"))
      throw Error(tr("No API credits left. Check your billing balance."));
    if (detail.includes("transparent") || detail.includes("Empty"))
      throw Error(tr("Choose a transparent PNG with space around the character."));
    if (detail.includes("Uneven animation grid"))
      throw Error(tr("Each cell must have the same width and height."));
    if (detail.includes("landscape"))
      throw Error(tr("The image needs 4 equal columns and 2 equal rows."));
    if (detail.includes("API key")) throw Error(tr("Check the API key and restart Studio."));
    if (detail.includes("timeout") || detail.includes("timed out"))
      throw Error(tr("Generation timed out. Check usage before trying again."));
    throw Error(detail || tr("Could not finish. Check your connection."));
  }
  return path.includes("/export?") || res.headers.get("Content-Type")?.startsWith("image/")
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
          ((pixels[j] << 16) | (pixels[j + 1] << 8) | pixels[j + 2]).toString(16).padStart(6, "0");
        colors.set(key, (colors.get(key) || 0) + 1);
      }
    return canvas.toDataURL();
  });
  img.close();
  return {
    frames,
    colors: [...colors.keys()].sort((a, b) => colors.get(b)! - colors.get(a)!).slice(0, 16),
  };
}
export function download(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}
/** Turntables hold eight 2:3 cells at 64×96, 96×144 or 128×192. */
export function isSheet(v: Version) {
  return v.name.startsWith("Turntable") && v.width * 3 === v.height * 16;
}
export const densities = [
  [64, 96],
  [96, 144],
  [128, 192],
];
/** Size of one view: the whole sprite, or one turntable cell. */
export function cell(v: Version) {
  return isSheet(v) ? [v.width / 8, v.height] : [v.width, v.height];
}
export function animatable(v: Version) {
  const [w, h] = cell(v);
  return densities.some(([a, b]) => a === w && b === h);
}
export function title(v: Version) {
  return isSheet(v) ? tr("Full turn") : v.name === "Approved master" ? tr("Front view") : v.name;
}
