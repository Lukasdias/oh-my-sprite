import { draftKey } from "./api";
import { Spinner } from "./Spinner";
import { tr } from "./i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import clsx from "clsx";
import {
  Check,
  Dices,
  Download,
  Grid3x3,
  ImagePlus,
  Minus,
  Plus,
  Redo2,
  Save,
  Sparkles,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import { Logo } from "./Splash";
import { Confirm, Instructions, wheelZoom } from "./Edit";
import { Progress, useJobs } from "./Workspace";
import { download, request } from "./api";

type Kind = "topdown" | "platformer";
type Options = {
  kinds: Record<Kind, { a: string; b: string; background: string }>;
  sizes: number[];
  corners: number[][];
  max_map: number;
};
type Seam = { a: number; b: number; side: "right" | "bottom"; score: number };
type Tileset = {
  id: string;
  parent?: string;
  kind: Kind;
  size: number;
  terrains: { a: string; b: string };
  seams: Seam[];
  colors: number;
  created: string;
};
type Tilemap = {
  id: string;
  tileset: string;
  parent?: string;
  width: number;
  height: number;
  terrain: string[];
  tiles: number[][];
  created: string;
};
type Draft = { id?: string; width: number; height: number; terrain: string[] };
type Snapshot = Omit<Draft, "id">;

/** Pad or crop corner rows, repeating the last corner so painted terrain is kept. */
function resize(terrain: string[], width: number, height: number) {
  return Array.from({ length: height + 1 }, (_, j) => {
    const row = terrain[Math.min(j, terrain.length - 1)];
    return row.slice(0, width + 1).padEnd(width + 1, row[row.length - 1]);
  });
}

function Dim({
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
    if (!text.trim() || !Number.isFinite(n) || value === undefined) return setText(String(value ?? ""));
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
type Candidate = {
  sheet: Blob;
  kind: Kind;
  size: number;
  a: string;
  b: string;
  atlas: string;
  seams: Seam[];
  colors: number;
};
type Props = {
  concept?: Blob;
  configured: boolean;
  tabId: number;
  visible: boolean;
  close: () => void;
};

const kindLabels = (): Record<Kind, string> => ({
  topdown: tr("Top-down"),
  platformer: tr("Platformer"),
});
const kindHints = (): Record<Kind, string> => ({
  topdown: tr("Seen from above. Two ground terrains blend by corner."),
  platformer: tr("Side view. Solid ground against transparent air."),
});

/** Same rule as the server: index = nw*8 + ne*4 + sw*2 + se. */
function autotile(terrain: string[]) {
  return terrain.slice(0, -1).map((row, y) =>
    [...row.slice(0, -1)].map(
      (_, x) =>
        +terrain[y][x] * 8 +
        +terrain[y][x + 1] * 4 +
        +terrain[y + 1][x] * 2 +
        +terrain[y + 1][x + 1],
    ),
  );
}
function useBlobUrl(path?: string) {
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

export function Tiles({ concept: initial, configured, tabId, visible, close }: Props) {
  const client = useQueryClient();
  const [error, setError] = useState("");
  const { local, remote, status } = useJobs(tabId, (e) => setError(e.message));
  const busy = !!status;
  const options = useQuery({
    queryKey: ["tiles", "options"],
    staleTime: Infinity,
    queryFn: ({ signal }) => request<Options>("tiles/options", undefined, false, signal),
  });
  const sets = useQuery({
    queryKey: ["tiles", "sets"],
    queryFn: ({ signal }) => request<Tileset[]>("tilesets", undefined, false, signal),
  });
  const [concept, setConcept] = useState(initial);
  const [conceptUrl, setConceptUrl] = useState("");
  useEffect(() => {
    if (!concept) return setConceptUrl("");
    const u = URL.createObjectURL(concept);
    setConceptUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [concept]);
  const [kind, setKind] = useState<Kind>("topdown");
  const [size, setSize] = useState(16);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [notes, setNotes] = useState("");
  const [asking, ask] = useState(false);
  const [candidate, setCandidate] = useState<Candidate>();
  const [selected, select] = useState<string>();
  const [mapDirty, setMapDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const conceptInput = useRef<HTMLInputElement>(null);
  const sheetInput = useRef<HTMLInputElement>(null);
  const tileset = sets.data?.find((t) => t.id === selected) ?? sets.data?.[0];
  const defaults = options.data?.kinds[kind];
  const query = new URLSearchParams({
    kind,
    size: String(size),
    a: kind === "platformer" ? "" : a.trim(),
    b: b.trim(),
    notes: notes.trim(),
  });

  async function review(sheet: Blob, params = query) {
    const result = await request<Omit<Candidate, "sheet">>(
      "tiles/check?" + new URLSearchParams({ kind: params.get("kind")!, size: params.get("size")! }),
      sheet,
    );
    setCandidate({
      ...result,
      sheet,
      kind: params.get("kind") as Kind,
      size: +params.get("size")!,
      a: params.get("a") ?? "",
      b: params.get("b") ?? "",
    });
  }
  function generate() {
    if (!concept || busy) return;
    const params = new URLSearchParams(query);
    setError("");
    remote.mutate({
      label: tr("Generating tileset"),
      task: async () => {
        const sheet = await request<Blob>("tiles/generate?" + params, concept, true);
        await review(sheet, params);
      },
    });
  }
  function importSheet(file: File) {
    setError("");
    local.mutate({ label: tr("Checking tiles"), task: () => review(file) });
  }
  function accept() {
    if (!candidate) return;
    const c = candidate;
    local.mutate({
      label: tr("Saving tileset"),
      task: async () => {
        const params = new URLSearchParams({ kind: c.kind, size: String(c.size), a: c.a, b: c.b });
        const saved = await request<Tileset>("tilesets?" + params, c.sheet);
        await client.invalidateQueries({ queryKey: ["tiles", "sets"] });
        setCandidate(undefined);
        // Switching tilesets would drop unsaved map edits; keep the current map open.
        if (mapDirty) setNotice(tr("Tileset saved. Save the map, then choose the new tileset."));
        else select(saved.id);
      },
    });
  }

  const labels = kindLabels(),
    hints = kindHints();
  return (
    <>
      <header className="flex items-center justify-between">
        <div className="brand flex items-center gap-2">
          <Logo visible={visible} />
          <strong>
            oh-my-<span>sprite</span>
          </strong>
        </div>
        <div className="mode-switch">
          <button data-tip={tr("Return to the sprite editor")} disabled={busy} onClick={close}>
            {tr("Sprite editor")}
          </button>
          <span aria-current="page">{tr("Tiles")}</span>
        </div>
        <small>
          {tileset ? `${labels[tileset.kind]} · ${tileset.size} px` : tr("No tileset yet")}
        </small>
      </header>
      <main className="anim tiles">
        <aside className="clip-library">
          <h2>{tr("New tileset")}</h2>
          <input
            ref={conceptInput}
            hidden
            type="file"
            accept="image/png,image/jpeg"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) setConcept(f);
            }}
          />
          <button
            className="ref tile-concept"
            disabled={busy}
            data-tip={tr("The concept sets style, palette and materials")}
            onClick={() => conceptInput.current?.click()}
          >
            {conceptUrl ? (
              <img src={conceptUrl} alt={tr("Concept")} />
            ) : (
              <>
                <ImagePlus /> {tr("Choose concept")}
              </>
            )}
          </button>
          <h3>{tr("View")}</h3>
          <div className="segment" role="group" aria-label={tr("View")}>
            {(["topdown", "platformer"] as const).map((k) => (
              <button
                key={k}
                aria-pressed={kind === k}
                data-tip={hints[k]}
                disabled={busy}
                onClick={() => setKind(k)}
              >
                {kind === k && <motion.span layoutId={"kind" + tabId} className="selected" />}
                <span className="relative">{labels[k]}</span>
              </button>
            ))}
          </div>
          <h3>{tr("Tile size")}</h3>
          <div className="segment" role="group" aria-label={tr("Tile size")}>
            {(options.data?.sizes ?? [16, 32]).map((s) => (
              <button key={s} aria-pressed={size === s} disabled={busy} onClick={() => setSize(s)}>
                {size === s && <motion.span layoutId={"tsize" + tabId} className="selected" />}
                <span className="relative">{s} px</span>
              </button>
            ))}
          </div>
          {kind === "topdown" && (
            <label className="block mt-3">
              {tr("Terrain A")}
              <input
                className="field"
                maxLength={40}
                disabled={busy}
                value={a}
                placeholder={defaults?.a}
                onChange={(e) => setA(e.target.value)}
              />
            </label>
          )}
          <label className="block mt-3">
            {kind === "platformer" ? tr("Ground") : tr("Terrain B")}
            <input
              className="field"
              maxLength={40}
              disabled={busy}
              value={b}
              placeholder={defaults?.b}
              onChange={(e) => setB(e.target.value)}
            />
          </label>
          <label className="block mt-3">
            {tr("Notes")} <span className="muted">{tr("· optional")}</span>
            <textarea
              rows={2}
              maxLength={300}
              disabled={busy}
              value={notes}
              placeholder={tr("Example: mossy stones, warm sunset light")}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          <Instructions path={"tiles/prompt?" + query} enabled />
          <AnimatePresence mode="wait" initial={false}>
            {asking ? (
              <Confirm
                key="confirm"
                text={tr(
                  "Send the concept and tile instructions to the configured image service? This is one paid request. You review the tiles before saving.",
                )}
                label={tr("Confirm and generate")}
                onCancel={() => ask(false)}
                onConfirm={() => {
                  ask(false);
                  generate();
                }}
              />
            ) : (
              <div key="go" className="grid gap-2 mt-3">
                <button
                  className="blue"
                  disabled={busy || !configured || !concept}
                  aria-busy={remote.isPending}
                  onClick={() => ask(true)}
                >
                  {remote.isPending ? <Spinner /> : <Sparkles />}
                  {remote.isPending ? status : tr("Generate tileset")}
                </button>
                {!configured && (
                  <small role="status">
                    {tr("Configure an image API key in .env and restart Studio.")}
                  </small>
                )}
                <input
                  ref={sheetInput}
                  hidden
                  type="file"
                  accept="image/png"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) importSheet(f);
                  }}
                />
                <button
                  className="soft"
                  disabled={busy}
                  data-tip={tr("A PNG with 4 columns and 4 rows in the corner order")}
                  onClick={() => sheetInput.current?.click()}
                >
                  <Upload /> {tr("Import sheet")}
                </button>
              </div>
            )}
          </AnimatePresence>
          {error && (
            <p role="alert" className="bad mt-3">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="mt-3">
              {notice}
            </p>
          )}
        </aside>
        {candidate && (
          <Review
            candidate={candidate}
            busy={busy}
            saving={local.isPending}
            status={status}
            corners={options.data?.corners ?? []}
            onAccept={accept}
            onReject={() => setCandidate(undefined)}
          />
        )}
        {tileset && options.data ? (
          <Maps
            key={tileset.id}
            hidden={!!candidate}
            onDirty={setMapDirty}
            tileset={tileset}
            sets={sets.data ?? []}
            select={(id) => {
              setNotice("");
              select(id);
            }}
            max={options.data.max_map}
            busy={busy}
            status={status}
            visible={visible}
            run={(label, task) => {
              setError("");
              local.mutate({ label, task });
            }}
          />
        ) : candidate ? null : (
          <div className="tiles-empty">
            {sets.isLoading || options.isLoading ? (
              <span className="loading-line">
                <Spinner /> {tr("Loading")}
              </span>
            ) : (
              <p>{tr("Generate or import a tileset to start a map.")}</p>
            )}
          </div>
        )}
      </main>
    </>
  );
}

function Review({
  candidate,
  busy,
  saving,
  status,
  corners,
  onAccept,
  onReject,
}: {
  candidate: Candidate;
  busy: boolean;
  saving: boolean;
  status: string;
  corners: number[][];
  onAccept: () => void;
  onReject: () => void;
}) {
  const flagged = new Set(candidate.seams.flatMap((s) => [s.a, s.b]));
  const [sheetUrl, set] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(candidate.sheet);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [candidate.sheet]);
  return (
    <section className="tile-review" aria-label={tr("Review tiles")}>
      <div className="tile-pair checks">
        <figure>
          {sheetUrl && <img src={sheetUrl} alt={tr("Original sheet")} />}
          <figcaption>{tr("Original sheet")}</figcaption>
        </figure>
        <figure>
          <div className="atlas">
            <img className="pix" src={candidate.atlas} alt={tr("Processed tiles")} />
            <div className="atlas-grid" aria-hidden>
              {corners.map((_, i) => (
                <span key={i} className={clsx(flagged.has(i) && "flag")} />
              ))}
            </div>
          </div>
          <figcaption>
            {tr("{{size}} px tiles · {{colors}} colors", {
              size: candidate.size,
              colors: candidate.colors,
            })}
          </figcaption>
        </figure>
      </div>
      <div className="seam-report">
        {candidate.seams.length ? (
          <>
            <p className="bad">
              {tr("{{count}} edges may not connect. Highlighted tiles need a look.", {
                count: candidate.seams.length,
              })}
            </p>
            <ul>
              {candidate.seams.slice(0, 6).map((s) => (
                <li key={s.a + s.side + s.b}>
                  {tr("Tile {{a}} → tile {{b}}", { a: s.a + 1, b: s.b + 1 })} ·{" "}
                  {s.side === "right" ? tr("side by side") : tr("stacked")} ·{" "}
                  {Math.round(s.score * 100)}%
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>{tr("All edges that autotiling uses connect.")}</p>
        )}
        <small>{tr("The seam check is a heuristic. Judge the tiles yourself.")}</small>
      </div>
      <div className="nextAction">
        <p role="status">{tr("Review the tiles before saving")}</p>
        <div className="choices">
          <button
            className="soft"
            disabled={busy}
            onClick={() => download(sheetUrl, "tileset-original.png")}
          >
            <Download /> {tr("Download original")}
          </button>
          <button
            className="soft"
            disabled={busy}
            data-tip={tr("Discard without saving. A provider charge is not refunded.")}
            onClick={onReject}
          >
            <X /> {tr("Reject")}
          </button>
          <button className="blue" disabled={busy} aria-busy={saving} onClick={onAccept}>
            {saving ? <Spinner /> : <Check />}
            {saving ? status : tr("Accept tileset")}
          </button>
        </div>
      </div>
    </section>
  );
}

const MAX_ZOOM = 16;

function Maps({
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
    try { return JSON.parse(localStorage.getItem(cacheKey) || "null") ?? undefined; }
    catch { return undefined; }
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
      setDraft({ id: latest.id, width: latest.width, height: latest.height, terrain: latest.terrain });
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
    } catch { setStorageFull(true); }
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
        Math.max(1, Math.floor(Math.min((area[0] - 40) / (draft.width * s), (area[1] - 40) / (draft.height * s)))),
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
    const body = { tileset: tileset.id, width: draft.width, height: draft.height, terrain: draft.terrain, parent: draft.id };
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
      commit={(n) => draft && resizeTo(dim === "width" ? n : draft.width, dim === "height" ? n : draft.height)}
    />
  );
  return (
    <section className="tile-maps" hidden={hidden} style={hidden ? { display: "none" } : undefined}>
      <div className="map-tools" role="toolbar" aria-label={tr("Map tools")}>
        <div className="segment" role="group" aria-label={tr("Brush")}>
          {([1, 0] as const).map((v) => (
            <button
              key={v}
              aria-pressed={brush === v}
              data-tip={v ? tr("Paint terrain B (B)") : tr("Paint terrain A (A)")}
              onClick={() => setBrush(v)}
            >
              {brush === v && <motion.span layoutId={"brush" + tileset.id} className="selected" />}
              <span className="relative">{v ? terrains.b : terrains.a}</span>
            </button>
          ))}
        </div>
        {sizeInput("width")}
        {sizeInput("height")}
        <button
          aria-label={tr("New random map")}
          disabled={busy || !draft}
          onClick={() => {
            setSeed(seed + 1);
            if (draft) sample(draft.width, draft.height, seed + 1);
          }}
        >
          <Dices />
        </button>
        <button aria-label={tr("Tile grid")} aria-pressed={grid} onClick={() => setGrid(!grid)}>
          <Grid3x3 />
        </button>
        <button aria-label={tr("Undo (Ctrl+Z)")} disabled={!undo.current.length} onClick={() => history(undo, redo)}>
          <Undo2 />
        </button>
        <button
          aria-label={tr("Redo (Ctrl+Shift+Z)")}
          disabled={!redo.current.length}
          onClick={() => history(redo, undo)}
        >
          <Redo2 />
        </button>
        <div className="pe-zoom">
          <button aria-label={tr("Zoom out")} onClick={() => setZoom(Math.max(1, scale - 1))}>
            <Minus />
          </button>
          <span>{scale * 100}%</span>
          <button aria-label={tr("Zoom in")} onClick={() => setZoom(Math.min(MAX_ZOOM, scale + 1))}>
            <Plus />
          </button>
        </div>
      </div>
      <div className="map-stage checks" ref={observe}>
        {busy && <Progress label={status} />}
        <img ref={atlas} src={atlasUrl || undefined} alt="" hidden onLoad={paint} />
        <div className="scroll">
          <div className="bed">
            {draft && (
              <div
                className="map-board"
                style={{
                  width: draft.width * s * scale,
                  height: draft.height * s * scale,
                  backgroundSize: grid ? `${s * scale}px ${s * scale}px` : undefined,
                }}
                data-grid={grid || undefined}
              >
                <canvas
                  ref={canvas}
                  width={draft.width * s}
                  height={draft.height * s}
                  aria-label={tr("Tilemap. Click or drag to paint terrain.")}
                  onPointerDown={(e) => {
                    if (busy) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    remember();
                    painting.current = true;
                    stamp(e);
                  }}
                  onPointerMove={(e) => painting.current && stamp(e)}
                  onPointerUp={() => {
                    painting.current = false;
                    bump((n) => n + 1);
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </div>
      <aside className="map-side">
        <h3>{tr("Tileset")}</h3>
        <select aria-label={tr("Tileset")} value={tileset.id} disabled={busy || dirty} onChange={(e) => select(e.target.value)}>
          {sets.map((t, i) => (
            <option key={t.id} value={t.id}>
              v{sets.length - i} · {kindLabels()[t.kind]} · {t.size}px · {t.terrains.b}
            </option>
          ))}
        </select>
        {atlasUrl && <img className="pix side-atlas" src={atlasUrl} alt={tr("Tileset atlas")} />}
        {!!tileset.seams.length && (
          <small className="bad">
            {tr("{{count}} edges may not connect.", { count: tileset.seams.length })}
          </small>
        )}
        <h3>{tr("Maps")}</h3>
        {maps.isLoading && <Spinner />}
        {!!maps.data?.length && (
          <select
            aria-label={tr("Map version")}
            value={draft?.id ?? ""}
            disabled={busy || dirty}
            onChange={(e) => {
              const m = maps.data!.find((x) => x.id === e.target.value)!;
              undo.current = [];
              redo.current = [];
              setDraft({ id: m.id, width: m.width, height: m.height, terrain: m.terrain });
              setSaved(JSON.stringify(m.terrain));
            }}
          >
            {!draft?.id && <option value="">{tr("Unsaved map")}</option>}
            {maps.data.map((m, i) => (
              <option key={m.id} value={m.id}>
                v{maps.data!.length - i} · {m.width}×{m.height} · {m.id.slice(0, 6)}
              </option>
            ))}
          </select>
        )}
        <div className="grid gap-2 mt-3">
          <button className="blue" disabled={busy || !dirty} aria-busy={busy} onClick={save}>
            {busy && status === tr("Saving map") ? <Spinner /> : <Save />}
            {draft?.id ? tr("Save map version") : tr("Save map")}
          </button>
          {storageFull && <small role="alert">{tr("Draft storage full. Save your work now.")}</small>}
          {dirty && <small>{tr("Unsaved changes. Save to export.")}</small>}
          <button
            className="soft"
            disabled={busy || dirty || !draft?.id}
            data-tip={tr("Tileset PNG, Tiled .tsx with terrain rules, .tmj and .tmx map")}
            onClick={() => exportFile("zip")}
          >
            <Download /> {tr("Export for Tiled (.zip)")}
          </button>
          <div className="flex gap-2">
            <button className="soft flex-1" disabled={busy || dirty || !draft?.id} onClick={() => exportFile("tmj")}>
              .tmj
            </button>
            <button className="soft flex-1" disabled={busy || dirty || !draft?.id} onClick={() => exportFile("tmx")}>
              .tmx
            </button>
            <button
              className="soft flex-1"
              disabled={!atlasUrl}
              data-tip={tr("Download the tileset PNG")}
              onClick={() => download(atlasUrl, `tileset-${tileset.id.slice(0, 8)}.png`)}
            >
              PNG
            </button>
          </div>
        </div>
        <small className="mt-3 block">
          {tr("Click or drag to paint. A and B switch terrain. Ctrl+scroll zooms.")}
        </small>
      </aside>
    </section>
  );
}
