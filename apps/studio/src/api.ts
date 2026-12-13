export type Version = {
  id: string;
  asset_id: string;
  name: string;
  width: number;
  height: number;
  created: string;
  output_sha256: string;
  master_id?: string;
  concept_id?: string;
  warnings?: string[];
};
export const angles = [
  "Frente",
  "Frente direita",
  "Direita",
  "Costas à direita",
  "Costas",
  "Costas à esquerda",
  "Esquerda",
  "Frente esquerda",
];
export const codes = ["S", "SE", "E", "NE", "N", "NW", "W", "SW"];
export const labels = [
  "Frente",
  "Dir. ¾",
  "Direita",
  "Dir. trás",
  "Costas",
  "Esq. trás",
  "Esquerda",
  "Esq. ¾",
];
export function auth() {
  const token = location.hash.slice(1);
  if (token) {
    sessionStorage.setItem("oms", token);
    history.replaceState(history.state, "", location.pathname);
  }
  return sessionStorage.getItem("oms");
}
export async function request<T>(
  path: string,
  body?: Blob | FormData,
  paid = false,
  signal?: AbortSignal,
): Promise<T> {
  const headers: Record<string, string> = { Authorization: "Bearer " + auth() };
  if (paid) headers["X-OMS-Paid"] = "confirmed";
  const res = await fetch("/v1/" + path, {
    method: body ? "POST" : "GET",
    body,
    headers,
    signal,
  });
  if (!res.ok) {
    const detail = String((await res.json().catch(() => ({}))).detail || "");
    if (res.status === 413) throw Error("Cada imagem pode ter até 20 MB.");
    if (
      detail.includes("valid transparent PNG") ||
      detail.includes("PNG exceeds")
    )
      throw Error("Escolha um desenho PNG com fundo transparente.");
    if (res.status === 401)
      throw Error("Abra o link do Studio pelo iniciador novamente.");
    if (detail.includes("No API credits"))
      throw Error("Os créditos da API acabaram. Confira o saldo na OpenAI.");
    if (detail.includes("transparent") || detail.includes("Empty"))
      throw Error(
        "Escolha um PNG transparente com espaço ao redor do personagem.",
      );
    if (detail.includes("landscape"))
      throw Error(
        "A imagem precisa ter 4 colunas e 2 linhas do mesmo tamanho.",
      );
    if (detail.includes("API key"))
      throw Error("Verifique a chave da API e reinicie o Studio.");
    if (detail.includes("timeout") || detail.includes("timed out"))
      throw Error(
        "A geração demorou demais. Confira o uso antes de tentar outra vez.",
      );
    throw Error(detail || "Não foi possível concluir. Verifique a conexão.");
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
    ? "Giro completo"
    : v.name === "Approved master"
      ? "Vista frontal"
      : v.name;
}
