import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { request } from "../api";
import { tr } from "../i18n";

export type Kind = "topdown" | "platformer";
export type Options = {
  kinds: Record<Kind, { a: string; b: string; background: string }>;
  sizes: number[];
  corners: number[][];
  max_map: number;
};
export type Seam = { a: number; b: number; side: "right" | "bottom"; score: number };
export type Tileset = {
  id: string;
  parent?: string;
  kind: Kind;
  size: number;
  terrains: { a: string; b: string };
  seams: Seam[];
  colors: number;
  created: string;
};
export type Tilemap = {
  id: string;
  tileset: string;
  parent?: string;
  width: number;
  height: number;
  terrain: string[];
  tiles: number[][];
  created: string;
};
export type Draft = { id?: string; width: number; height: number; terrain: string[] };
export type Snapshot = Omit<Draft, "id">;

/** Pad or crop corner rows, repeating the last corner so painted terrain is kept. */
export function resize(terrain: string[], width: number, height: number) {
  return Array.from({ length: height + 1 }, (_, j) => {
    const row = terrain[Math.min(j, terrain.length - 1)];
    return row.slice(0, width + 1).padEnd(width + 1, row[row.length - 1]);
  });
}

export function Dim({
  label,
  value,
  max,
  disabled,
  commit,
}: {
  label: string;
  value?: number;
  max: number;
  disabled: boolean;
  commit: (n: number) => void;
}) {
  const [text, setText] = useState(String(value ?? ""));
  useEffect(() => setText(String(value ?? "")), [value]);
  const apply = () => {
    const n = Math.round(+text);
    if (!text.trim() || !Number.isFinite(n) || value === undefined)
      return setText(String(value ?? ""));
    const clamped = Math.min(max, Math.max(1, n));
    setText(String(clamped));
    if (clamped !== value) commit(clamped);
  };
  return (
    <label className="dim">
      {label}
      <input
        type="number"
        min={1}
        max={max}
        disabled={disabled}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => e.key === "Enter" && apply()}
      />
    </label>
  );
}
export type Candidate = {
  sheet: Blob;
  kind: Kind;
  size: number;
  a: string;
  b: string;
  atlas: string;
  seams: Seam[];
  colors: number;
};
export type Props = {
  concept?: Blob;
  configured: boolean;
  tabId: number;
  visible: boolean;
  close: () => void;
};

export const kindLabels = (): Record<Kind, string> => ({
  topdown: tr("Top-down"),
  platformer: tr("Platformer"),
});
export const kindHints = (): Record<Kind, string> => ({
  topdown: tr("Seen from above. Two ground terrains blend by corner."),
  platformer: tr("Side view. Solid ground against transparent air."),
});

/** Same rule as the server: index = nw*8 + ne*4 + sw*2 + se. */
export function autotile(terrain: string[]) {
  return terrain
    .slice(0, -1)
    .map((row, y) =>
      Array.from(
        row.slice(0, -1),
        (_, x) =>
          +terrain[y][x] * 8 +
          +terrain[y][x + 1] * 4 +
          +terrain[y + 1][x] * 2 +
          +terrain[y + 1][x + 1],
      ),
    );
}
export function useBlobUrl(path?: string) {
  const data = useQuery({
    queryKey: ["blob", path],
    enabled: !!path,
    staleTime: Infinity,
    queryFn: ({ signal }) => request<Blob>(path!, undefined, false, signal),
  });
  const [url, set] = useState("");
  useEffect(() => {
    if (!data.data) return set("");
    const u = URL.createObjectURL(data.data);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [data.data]);
  return url;
}
