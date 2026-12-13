import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useJobs } from "../Workspace";
import { request } from "../api";
import { tr } from "../i18n";

import { Candidate, Kind, Options, Props, Tileset, kindHints, kindLabels } from "./terrain";

export function useTileset({ concept: initial, configured, tabId, visible, close }: Props) {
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
      "tiles/check?" +
        new URLSearchParams({ kind: params.get("kind")!, size: params.get("size")! }),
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
  return {
    tilesetPanel: {
      conceptInput,
      setConcept,
      busy,
      conceptUrl,
      kind,
      hints,
      setKind,
      tabId,
      labels,
      options,
      size,
      setSize,
      a,
      defaults,
      setA,
      b,
      setB,
      notes,
      setNotes,
      query,
      asking,
      ask,
      generate,
      configured,
      concept,
      remote,
      status,
      sheetInput,
      importSheet,
      error,
      notice,
    },
    visible,
    busy,
    close,
    tileset,
    labels,
    candidate,
    local,
    status,
    options,
    accept,
    setCandidate,
    setMapDirty,
    sets,
    setNotice,
    select,
    setError,
  };
}
export type TilesModel = ReturnType<typeof useTileset>;
