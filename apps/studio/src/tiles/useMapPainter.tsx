import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { wheelZoom } from "../Edit";
import { download, draftKey, request } from "../api";
import { tr } from "../i18n";

import { Dim, Draft, Snapshot, Tilemap, Tileset, autotile, resize, useBlobUrl } from "./terrain";

export const MAX_ZOOM = 16;

export function useMapPainter({
  hidden,
  onDirty,
  tileset,
  sets,
  select,
  max,
  busy,
  status,
  visible,
  run,
}: {
  hidden: boolean;
  onDirty: (dirty: boolean) => void;
  tileset: Tileset;
  sets: Tileset[];
  select: (id: string) => void;
  max: number;
  busy: boolean;
  status: string;
  visible: boolean;
  run: (label: string, task: () => Promise<void>) => void;
}) {
  const client = useQueryClient();
  const atlasUrl = useBlobUrl("tilesets/" + tileset.id + "/png");
  const maps = useQuery({
    queryKey: ["tiles", "maps", tileset.id],
    queryFn: ({ signal }) =>
      request<Tilemap[]>("tilemaps?tileset=" + tileset.id, undefined, false, signal),
  });
  const cacheKey = draftKey("map:" + tileset.id);
  const [draft, setDraft] = useState<Draft | undefined>(() => {
    try {
      return JSON.parse(localStorage.getItem(cacheKey) || "null") ?? undefined;
    } catch {
      return undefined;
    }
  });
  const [saved, setSaved] = useState<string>("");
  const [brush, setBrush] = useState<0 | 1>(1);
  const [grid, setGrid] = useState(true);
  const [zoom, setZoom] = useState(0);
  const [area, setArea] = useState([800, 500]);
  const [seed, setSeed] = useState(1);
  const undo = useRef<Snapshot[]>([]);
  const redo = useRef<Snapshot[]>([]);
  const [, bump] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const atlas = useRef<HTMLImageElement>(null);
  const painting = useRef(false);

  const sample = useCallback(
    (width: number, height: number, s: number) =>
      run(tr("Building map"), async () => {
        const result = await request<{ terrain: string[] }>(
          `tilemaps/sample?tileset=${tileset.id}&width=${width}&height=${height}&seed=${s}`,
        );
        if (draft) remember();
        setDraft((d) => ({ id: d?.id, width, height, terrain: result.terrain }));
      }),
    [tileset.id, draft],
  );
  useEffect(() => {
    if (!maps.data || draft) return;
    const latest = maps.data[0];
    if (latest) {
      setDraft({
        id: latest.id,
        width: latest.width,
        height: latest.height,
        terrain: latest.terrain,
      });
      setSaved(JSON.stringify(latest.terrain));
    } else sample(24, 14, seed);
  }, [maps.data]);

  const tiles = useMemo(() => (draft ? autotile(draft.terrain) : []), [draft]);
  const dirty = !!draft && JSON.stringify(draft.terrain) !== saved;
  useEffect(() => onDirty(dirty), [dirty]);
  const [storageFull, setStorageFull] = useState(false);
  useEffect(() => {
    if (!draft) return;
    try {
      if (dirty) localStorage.setItem(cacheKey, JSON.stringify(draft));
      else localStorage.removeItem(cacheKey);
      setStorageFull(false);
    } catch {
      setStorageFull(true);
    }
  }, [dirty, draft, cacheKey]);
  useEffect(() => () => onDirty(false), []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const s = tileset.size;
  const fit = draft
    ? Math.min(
        MAX_ZOOM,
        Math.max(
          1,
          Math.floor(
            Math.min((area[0] - 40) / (draft.width * s), (area[1] - 40) / (draft.height * s)),
          ),
        ),
      )
    : 1;
  const scale = zoom || fit;
  const zoomRef = useRef(scale);
  zoomRef.current = scale;

  const paint = useCallback(() => {
    const ctx = canvas.current?.getContext("2d");
    const img = atlas.current;
    if (!ctx || !img?.complete || !img.naturalWidth || !draft) return;
    ctx.clearRect(0, 0, draft.width * s, draft.height * s);
    tiles.forEach((row, y) =>
      row.forEach((t, x) => {
        if (tileset.kind === "platformer" && t === 0) return;
        ctx.drawImage(img, (t % 4) * s, Math.floor(t / 4) * s, s, s, x * s, y * s, s, s);
      }),
    );
  }, [tiles, draft, s, tileset.kind]);
  useEffect(paint, [paint, atlasUrl]);

  function change(terrain: string[]) {
    setDraft((d) => d && { ...d, terrain });
  }
  function stamp(e: React.PointerEvent) {
    if (!draft) return;
    const box = canvas.current!.getBoundingClientRect();
    const x = Math.floor(((e.clientX - box.left) / box.width) * draft.width);
    const y = Math.floor(((e.clientY - box.top) / box.height) * draft.height);
    if (x < 0 || y < 0 || x >= draft.width || y >= draft.height) return;
    const v = String(brush);
    const rows = draft.terrain.map((r, j) =>
      j === y || j === y + 1 ? r.slice(0, x) + v + v + r.slice(x + 2) : r,
    );
    if (rows.some((r, j) => r !== draft.terrain[j])) change(rows);
  }
  function snapshot(): Snapshot | undefined {
    return draft && { width: draft.width, height: draft.height, terrain: draft.terrain };
  }
  function remember() {
    const snap = snapshot();
    if (!snap) return;
    undo.current.push(snap);
    redo.current = [];
  }
  function history(from: typeof undo, to: typeof undo) {
    const state = from.current.pop();
    const current = snapshot();
    if (!state || !current) return;
    to.current.push(current);
    setDraft((d) => d && { ...d, ...state });
    bump((n) => n + 1);
  }
  function resizeTo(width: number, height: number) {
    if (!draft) return;
    remember();
    setDraft({ ...draft, width, height, terrain: resize(draft.terrain, width, height) });
    bump((n) => n + 1);
  }
  useEffect(() => {
    if (!visible || hidden) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element).closest("input,textarea,select")) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") {
        e.preventDefault();
        if (e.shiftKey) history(redo, undo);
        else history(undo, redo);
      } else if ((e.ctrlKey || e.metaKey) && k === "y") {
        e.preventDefault();
        history(redo, undo);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (k === "a") setBrush(0);
        if (k === "b") setBrush(1);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const observe = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const obs = new ResizeObserver(([e]) => setArea([e.contentRect.width, e.contentRect.height]));
    obs.observe(el);
    const off = wheelZoom(el, (d) => setZoom(Math.min(MAX_ZOOM, Math.max(1, zoomRef.current + d))));
    return () => {
      obs.disconnect();
      off();
    };
  }, []);

  function save() {
    if (!draft) return;
    const body = {
      tileset: tileset.id,
      width: draft.width,
      height: draft.height,
      terrain: draft.terrain,
      parent: draft.id,
    };
    run(tr("Saving map"), async () => {
      const map = await request<Tilemap>(
        "tilemaps",
        new Blob([JSON.stringify(body)], { type: "application/json" }),
      );
      setDraft((d) => d && { ...d, id: map.id });
      setSaved(JSON.stringify(map.terrain));
      await client.invalidateQueries({ queryKey: ["tiles", "maps", tileset.id] });
    });
  }
  function exportFile(format: "zip" | "tmj" | "tmx") {
    if (!draft?.id) return;
    const id = draft.id;
    run(tr("Export map"), async () => {
      const file = await request<Blob>(`tilemaps/${id}/export?format=${format}`);
      const url = URL.createObjectURL(file);
      download(url, `tilemap-${id.slice(0, 8)}.${format}`);
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
  }
  const terrains = tileset.terrains;
  const sizeInput = (dim: "width" | "height") => (
    <Dim
      label={dim === "width" ? tr("Width") : tr("Height")}
      value={draft?.[dim]}
      max={max}
      disabled={busy || !draft}
      commit={(n) =>
        draft && resizeTo(dim === "width" ? n : draft.width, dim === "height" ? n : draft.height)
      }
    />
  );
  return {
    mapTools: {
      brush,
      setBrush,
      tileset,
      terrains,
      sizeInput,
      busy,
      draft,
      setSeed,
      seed,
      sample,
      grid,
      setGrid,
      undo,
      history,
      redo,
      setZoom,
      scale,
    },
    mapCanvas: {
      observe,
      busy,
      status,
      atlas,
      atlasUrl,
      paint,
      draft,
      s,
      scale,
      grid,
      canvas,
      remember,
      painting,
      stamp,
      bump,
    },
    mapInspector: {
      tileset,
      busy,
      dirty,
      select,
      sets,
      atlasUrl,
      maps,
      draft,
      undo,
      redo,
      setDraft,
      setSaved,
      save,
      status,
      storageFull,
      exportFile,
    },
    hidden,
  };
}
export type MapsModel = ReturnType<typeof useMapPainter>;
