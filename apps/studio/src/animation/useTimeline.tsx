import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { draftKey, request, split } from "../api";
import { tr } from "../i18n";

import {
  Action,
  Clip,
  intensities,
  Mode,
  modeHints,
  modeLabels,
  Motion,
  Props,
  restore,
  sequence,
  styleLabels,
} from "./motion";

export function useTimeline({
  source,
  direction,
  configured,
  tabId,
  action,
  motion: kind,
  versions,
  reference,
  visible,
  cell,
  lock,
}: Props & {
  direction: string;
  reference?: string;
  lock: (b: boolean) => void;
  action: Action;
  motion: Motion;
  versions: Clip[];
}) {
  const client = useQueryClient();
  const count = kind.frames;
  const [id, select] = useState(versions[0]?.id);
  const clip = versions.find((v) => v.id === id);
  const [draft] = useState(() => restore(clip, kind));
  const [fps, speed] = useState(draft.fps);
  const [mode, setMode] = useState<Mode>(draft.mode);
  const [holds, setHolds] = useState(draft.holds);
  const [step, setStep] = useState(0);
  const [playing, play] = useState(true);
  const [onion, setOnion] = useState(false);
  const initial = Array.from({ length: count }, (_, i) => i);
  const [order, arrange] = useState(draft.order);
  const [pending, review] = useState<Blob>();
  const [prior, remember] = useState<Blob>();
  const [style, setStyle] = useState("");
  const [intensity, setIntensity] = useState<(typeof intensities)[number]>("normal");
  const [notes, write] = useState("");
  const [asking, ask] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  const [preview, show] = useState("");
  useEffect(() => {
    if (!pending) {
      show("");
      return;
    }
    const url = URL.createObjectURL(pending);
    show(url);
    return () => URL.revokeObjectURL(url);
  }, [pending]);
  const path = useMemo(() => sequence(count, mode), [count, mode]);
  const index = path[step % path.length];

  const params = new URLSearchParams({
    source,
    direction,
    action,
    fps: String(fps),
  });
  if (clip) params.set("parent", clip.id);
  const motionQuery = new URLSearchParams({
    source,
    direction,
    action,
    intensity,
    notes: notes.trim(),
  });
  if (style) motionQuery.set("style", style);
  const sheet = useQuery({
    queryKey: ["clip", id],
    enabled: !!clip,
    queryFn: async () => {
      const blob = await request<Blob>("animations/" + id);
      return { blob, frames: (await split(blob, count)).frames };
    },
  });
  function open(v: Clip) {
    select(v.id);
    const saved = restore(v, kind);
    speed(saved.fps);
    arrange(saved.order);
    setMode(saved.mode);
    setHolds(saved.holds);
    setStep(0);
  }
  const job = useMutation({
    mutationKey: ["studio", "job", tabId, "animation", source, action, direction],
    scope: { id: "paid-images" },
    retry: false,
    mutationFn: async (input: Blob | "generate" | "save" | number) => {
      if (input === "save") {
        const q = new URLSearchParams({ fps: String(fps), playback: mode });
        order.forEach((i) => q.append("order", String(i)));
        holds.forEach((n) => q.append("hold", String(n)));
        return request<Clip>("animations/" + id + "/revise?" + q, new Blob());
      }
      if (typeof input === "number") {
        if (!pending) throw Error(tr("Choose a sheet first."));
        return request<Blob>(
          "animations/generate?" + motionQuery + "&frame=" + input,
          pending,
          true,
        );
      }
      if (input === "generate")
        return request<Blob>("animations/generate?" + motionQuery, new Blob(), true);
      return request<Clip>("animations?" + params, input);
    },
    onSuccess: (result, input) => {
      if (result instanceof Blob) {
        remember(typeof input === "number" ? pending : undefined);
        review(result);
        return;
      }
      review(undefined);
      if (input === "save") localStorage.removeItem(draftKey("clip:" + result.parent));
      open(result);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["clips", source] }),
  });
  useEffect(() => {
    lock(job.isPending || !!pending);
  }, [job.isPending, pending, lock]);
  const frames = sheet.data?.frames;
  const last = step % path.length === path.length - 1;
  useEffect(() => {
    if (!visible || pending || !playing || !frames) return;
    if (mode === "once" && last) {
      play(false);
      return;
    }
    const timer = setTimeout(
      () => setStep((s) => (s + 1) % path.length),
      (holds[index] * 1000) / fps,
    );
    return () => clearTimeout(timer);
  }, [visible, pending, playing, fps, holds, index, mode, last, path, frames]);
  function seek(position: number) {
    setStep(position);
  }
  function move(delta: number) {
    const to = index + delta;
    const nextOrder = [...order],
      nextHolds = [...holds];
    [nextOrder[index], nextOrder[to]] = [nextOrder[to], nextOrder[index]];
    [nextHolds[index], nextHolds[to]] = [nextHolds[to], nextHolds[index]];
    play(false);
    arrange(nextOrder);
    setHolds(nextHolds);
    seek(to);
  }
  function reverse() {
    play(false);
    arrange([...order].reverse());
    setHolds([...holds].reverse());
    seek(0);
  }
  function hold(delta: number) {
    setHolds(holds.map((n, i) => (i === index ? Math.min(8, Math.max(1, n + delta)) : n)));
  }
  const working = job.isPending || sheet.isLoading;
  const generating =
    job.isPending && (job.variables === "generate" || typeof job.variables === "number");
  const saving = job.isPending && job.variables === "save";
  const importing = job.isPending && job.variables instanceof Blob;
  const progress = job.isPaused
    ? tr("Queued")
    : sheet.isLoading
      ? tr("Loading clip")
      : generating
        ? tr("Generating animation")
        : saving
          ? tr("Saving version")
          : tr("Importing sheet");
  const savedHolds = clip?.holds ?? initial.map(() => 1);
  const [storageFull, setStorageFull] = useState(false);
  const dirty =
    !!clip &&
    (clip.fps !== fps ||
      clip.playback !== mode ||
      order.some((v, i) => v !== i) ||
      holds.some((n, i) => n !== savedHolds[i]));
  useEffect(() => {
    if (!clip) return;
    const key = draftKey("clip:" + clip.id);
    try {
      if (dirty) localStorage.setItem(key, JSON.stringify({ fps, order, mode, holds }));
      else localStorage.removeItem(key);
      setStorageFull(false);
    } catch {
      setStorageFull(true);
    }
  }, [clip, dirty, fps, order, mode, holds]);
  const total = path.reduce((sum, p) => sum + holds[p], 0) / fps;
  const previous = path[(step - 1 + path.length) % path.length];
  const styles = styleLabels();
  const modes = modeLabels(),
    modeTips = modeHints();
  const base = action + "-" + direction + "-" + id;
  return {
    clipPreview: {
      working,
      progress,
      pending,
      preview,
      onion,
      frames,
      order,
      previous,
      index,
      reference,
      action,
    },
    clipSettings: {
      prior,
      remember,
      action,
      direction,
      count,
      pending,
      importing,
      job,
      progress,
      review,
      style,
      setStyle,
      kind,
      styles,
      intensity,
      setIntensity,
      tabId,
      notes,
      write,
      motionQuery,
      asking,
      ask,
      configured,
      working,
      generating,
      upload,
      storageFull,
      sheet,
      versions,
      id,
      open,
      clip,
      modes,
    },
    frameStrip: {
      working,
      frames,
      pending,
      clip,
      order,
      index,
      holds,
      play,
      seek,
      playing,
      mode,
      last,
      move,
      count,
      reverse,
      onion,
      setOnion,
      fps,
      speed,
      modeTips,
      setMode,
      tabId,
      modes,
      hold,
      total,
      saving,
      dirty,
      job,
      progress,
      sheet,
      base,
      cell,
      initial,
      savedHolds,
      action,
      direction,
      arrange,
      setHolds,
    },
    working,
  };
}
export type TimelineModel = ReturnType<typeof useTimeline>;
