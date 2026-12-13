import { draftKey } from "./api";
import { Spinner } from "./Spinner";
import { Progress } from "./Workspace";
import { tr } from "./i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  Ghost,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { Logo } from "./Splash";
import { Confirm, Instructions } from "./Edit";
import { angles, codes, download, request, split } from "./api";

type Mode = "loop" | "pingpong" | "once";
type Clip = {
  id: string;
  source: string;
  direction: string;
  action: string;
  fps: number;
  created: string;
  parent?: string;
  playback: Mode;
  holds: number[] | null;
};
type Motion = { frames: number; playback: Mode; styles: string[] };
type Props = {
  source: string;
  configured: boolean;
  tabId: number;
  initialIndex: number;
  views: string[];
  visible: boolean;
  cell: number[];
  close: () => void;
};
type Action = "idle" | "walk" | "run" | "jump" | "attack" | "hurt";
const actions: Action[] = ["idle", "walk", "run", "jump", "attack", "hurt"];
const motionHints = (): Record<Action, string> => ({
  idle: tr("Breathe gently with both feet planted."),
  walk: tr("Walk in place with one foot always grounded."),
  run: tr("Run in place with high knees, bent arms and two airborne poses."),
  jump: tr("Jump straight up and land on the same floor line."),
  attack: tr("One strike with the weapon or hands from the reference."),
  hurt: tr("Brief flinch from a hit, without turning."),
});
const actionLabels = (): Record<Action, string> => ({
  idle: tr("idle"),
  walk: tr("walk"),
  run: tr("run"),
  jump: tr("jump"),
  attack: tr("attack"),
  hurt: tr("hurt"),
});
const styleLabels = (): Record<string, string> => ({
  calm: tr("Calm"),
  alert: tr("Alert"),
  tired: tr("Tired"),
  casual: tr("Casual"),
  brisk: tr("Brisk"),
  sneak: tr("Sneaking"),
  jog: tr("Jog"),
  sprint: tr("Sprint"),
  hop: tr("Small hop"),
  high: tr("High jump"),
  slash: tr("Slash"),
  thrust: tr("Thrust"),
  overhead: tr("Overhead"),
  light: tr("Light hit"),
  heavy: tr("Heavy hit"),
});
const modeLabels = (): Record<Mode, string> => ({
  loop: tr("Loop"),
  pingpong: tr("Ping-pong"),
  once: tr("Once"),
});
const modeHints = (): Record<Mode, string> => ({
  loop: tr("Repeat from the first frame"),
  pingpong: tr("Play forward, then backward"),
  once: tr("Play once and hold the last frame"),
});
const intensities = ["subtle", "normal", "strong"] as const;
const intensityLabels = () => ({
  subtle: tr("Subtle"),
  normal: tr("Normal"),
  strong: tr("Strong"),
});

function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function Animation(props: Props) {
  const [action, choose] = useState<Action>("idle");
  const [view, face] = useState(props.initialIndex);
  const [locked, lock] = useState(false);
  const { source, views, cell } = props;
  const direction = codes[view];
  const catalog = useQuery({
    queryKey: ["animation-options"],
    queryFn: ({ signal }) =>
      request<Record<Action, Motion>>("animations/options", undefined, false, signal),
    staleTime: Infinity,
  });
  const clips = useQuery({
    queryKey: ["clips", source],
    queryFn: () => request<Clip[]>("animations?source=" + source),
  });
  const hints = motionHints(),
    labels = actionLabels();
  const loading = clips.isLoading || catalog.isLoading;
  return (
    <>
      <header className="flex items-center justify-between">
        <div className="brand flex items-center gap-2">
          <Logo visible={props.visible} />
          <strong>
            oh-my-<span>sprite</span>
          </strong>
        </div>
        <div className="mode-switch">
          <button
            data-tip={tr("Return to the sprite editor")}
            disabled={locked}
            onClick={props.close}
          >
            {tr("Sprite editor")}
          </button>
          <span aria-current="page">{tr("Animation")}</span>
        </div>
        <small>
          {cell[0]} × {cell[1]} px
        </small>
      </header>
      <main className="anim">
        <aside className="clip-library">
          <h2>{tr("Motion")}</h2>
          {actions.map((a) => (
            <button
              key={a}
              data-tip={hints[a]}
              disabled={locked || !catalog.data}
              aria-pressed={a === action}
              onClick={() => choose(a)}
            >
              {labels[a]}
              <small>
                {catalog.data?.[a].frames ?? "…"} {tr("frames")}
                {catalog.data?.[a].playback === "once" ? " · " + tr("once") : ""}
              </small>
            </button>
          ))}
          <h2>{tr("Locked facing")}</h2>
          <div className="views">
            {views.map((url, i) => (
              <button
                key={codes[i]}
                disabled={locked}
                aria-label={angles()[i]}
                aria-pressed={view === i}
                onClick={() => face(i)}
              >
                <img src={url} alt="" />
              </button>
            ))}
          </div>
          <p>
            {angles()[view]} · {direction}
          </p>
          <button
            data-tip={tr("Download the selected pose as a PNG")}
            disabled={!views[view]}
            onClick={() => download(views[view], "sprite-" + direction + ".png")}
          >
            {tr("Download reference")}
          </button>
        </aside>
        {loading && (
          <div role="status" className="loading-line">
            <Spinner />
            {tr("Loading clips")}
          </div>
        )}
        {(clips.error || catalog.error) && (
          <p role="alert">{(clips.error || catalog.error)?.message}</p>
        )}
        {clips.data && catalog.data && (
          <Timeline
            key={action + direction + source}
            {...props}
            direction={direction}
            reference={views[view]}
            lock={lock}
            action={action}
            motion={catalog.data[action]}
            versions={clips.data.filter(
              (c) => c.direction === direction && c.action === action,
            )}
          />
        )}
      </main>
    </>
  );
}

type Draft = { fps: number; order: number[]; mode: Mode; holds: number[] };
function restore(clip: Clip | undefined, motion: Motion): Draft {
  const count = motion.frames;
  const order = Array.from({ length: count }, (_, i) => i);
  const base: Draft = {
    fps: clip?.fps ?? (count === 4 ? 6 : 10),
    order,
    mode: clip?.playback ?? motion.playback,
    holds: clip?.holds ?? order.map(() => 1),
  };
  if (!clip) return base;
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey("clip:" + clip.id)) || "null");
    if (
      Number.isInteger(draft?.fps) &&
      draft.fps >= 1 &&
      draft.fps <= 30 &&
      Array.isArray(draft.order) &&
      draft.order.length === count &&
      order.every((i) => draft.order.includes(i)) &&
      ["loop", "pingpong", "once"].includes(draft.mode) &&
      Array.isArray(draft.holds) &&
      draft.holds.length === count &&
      draft.holds.every((n: unknown) => Number.isInteger(n) && +n! >= 1 && +n! <= 8)
    )
      return draft as Draft;
  } catch {
    /* A damaged tab draft cannot invalidate a saved revision. */
  }
  return base;
}

/** Playback positions. Ping-pong revisits inner frames on the way back. */
function sequence(count: number, mode: Mode) {
  const forward = Array.from({ length: count }, (_, i) => i);
  return mode === "pingpong" && count > 2
    ? [...forward, ...forward.slice(1, -1).reverse()]
    : forward;
}

function Timeline({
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
    mutationFn: async (input: Blob | "generate" | "save") => {
      if (input === "save") {
        const q = new URLSearchParams({ fps: String(fps), playback: mode });
        order.forEach((i) => q.append("order", String(i)));
        holds.forEach((n) => q.append("hold", String(n)));
        return request<Clip>("animations/" + id + "/revise?" + q, new Blob());
      }
      if (input === "generate")
        return request<Blob>(
          "animations/generate?" + motionQuery,
          new Blob(),
          true,
        );
      return request<Clip>("animations?" + params, input);
    },
    onSuccess: (result, input) => {
      if (result instanceof Blob) {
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
  const generating = job.isPending && job.variables === "generate";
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
    } catch { setStorageFull(true); }
  }, [clip, dirty, fps, order, mode, holds]);
  const total = path.reduce((sum, p) => sum + holds[p], 0) / fps;
  const previous = path[(step - 1 + path.length) % path.length];
  const styles = styleLabels();
  const modes = modeLabels(),
    modeTips = modeHints();
  const base = action + "-" + direction + "-" + id;
  return (
    <fieldset className="clip-work" disabled={working} aria-busy={working}>
      <div className="animStage">
        {working && <Progress label={progress} />}
        {pending ? (
          <img className="review-sheet" src={preview || undefined} alt={tr("Check every pose")} />
        ) : (
          <div className="onion">
            {onion && frames && (
              <img className="ghost" src={frames[order[previous]]} alt="" aria-hidden />
            )}
            <img src={frames?.[order[index]] ?? reference} alt={actionLabels()[action]} />
          </div>
        )}
      </div>
      <aside className="clip-tools">
        <h2>{tr("Clip settings")}</h2>
        <p>
          {actionLabels()[action]} · {direction} · {count} {tr("frames")}
        </p>
        <p>{motionHints()[action]}</p>
        {pending ? (
          <>
            <p>{tr("Check every pose")}</p>
            <div className="animRow">
              <button
                aria-busy={importing}
                className="blue"
                data-tip={tr("Save this sheet as a new clip")}
                onClick={() => job.mutate(pending)}
              >
                {importing && <Spinner />}
                {importing ? progress : tr("Accept sheet")}
              </button>
              <button
                className="soft"
                data-tip={tr("Discard without saving a clip")}
                onClick={() => {
                  job.reset();
                  review(undefined);
                }}
              >
                {tr("Reject sheet")}
              </button>
              <button onClick={() => saveFile(pending, action + "-original.png")}>
                {tr("Download original")}
              </button>
            </div>
          </>
        ) : (
          <>
            <h3>{tr("Motion style")}</h3>
            <select
              aria-label={tr("Motion style")}
              value={style}
              onChange={(e) => setStyle(e.target.value)}
            >
              <option value="">{tr("Default")}</option>
              {kind.styles.map((s) => (
                <option key={s} value={s}>
                  {styles[s] ?? s}
                </option>
              ))}
            </select>
            <h3>{tr("Intensity")}</h3>
            <div className="segment" role="group" aria-label={tr("Intensity")}>
              {intensities.map((n) => (
                <button key={n} aria-pressed={intensity === n} onClick={() => setIntensity(n)}>
                  {intensity === n && (
                    <motion.span layoutId={"intensity" + tabId} className="selected" />
                  )}
                  <span className="relative">{intensityLabels()[n]}</span>
                </button>
              ))}
            </div>
            <label className="block mt-3">
              {tr("Motion notes")} <span className="muted">{tr("· optional")}</span>
              <textarea
                rows={2}
                maxLength={300}
                value={notes}
                placeholder={tr("Example: keep the sword raised")}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <small>{tr("Notes never change the facing, frame count or layout.")}</small>
            <Instructions
              path={"animations/prompt?" + motionQuery}
              enabled={notes.length <= 300}
            />
            <AnimatePresence mode="wait" initial={false}>
              {asking ? (
                <Confirm
                  key="confirm"
                  text={tr(
                    "Send this view and motion instructions to the configured image service for one paid request?",
                  )}
                  label={tr("Confirm and generate")}
                  onCancel={() => ask(false)}
                  onConfirm={() => {
                    ask(false);
                    job.mutate("generate");
                  }}
                />
              ) : (
                <div key="go" className="animRow">
                  <button
                    className="blue"
                    disabled={!configured || working}
                    aria-busy={generating}
                    onClick={() => ask(true)}
                  >
                    {generating ? <Spinner /> : <Sparkles />}
                    {generating ? progress : tr("Generate animation")}
                  </button>
                  {!configured && (
                    <small role="status">
                      {tr("Configure an image API key in .env and restart Studio.")}
                    </small>
                  )}
                  <button
                    aria-busy={importing}
                    className="soft"
                    data-tip={tr("Choose a PNG sheet to save a new clip")}
                    onClick={() => upload.current?.click()}
                  >
                    {importing && <Spinner />}
                    {importing ? progress : tr("Import PNG")}
                  </button>
                  <input
                    ref={upload}
                    hidden
                    type="file"
                    accept="image/png"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) job.mutate(file);
                    }}
                  />
                </div>
              )}
            </AnimatePresence>
            <small>
              {tr("Transparent PNG · {{columns}} columns × 2 rows. Each import saves a version.", {
                columns: count / 2,
              })}
            </small>
          </>
        )}
        {storageFull && <p role="alert">{tr("Draft storage full. Save your work now.")}</p>}
        {(job.error || sheet.error) && (
          <p role="alert">{(job.error || sheet.error)?.message}</p>
        )}
        {!pending && !!versions.length && (
          <select
            aria-label={tr("Animation version")}
            className="mt-3"
            value={id ?? ""}
            onChange={(e) => open(versions.find((v) => v.id === e.target.value)!)}
          >
            {!clip && (
              <option value="" disabled>
                {tr("Choose version")}{" "}
              </option>
            )}
            {versions.map((v, i) => (
              <option key={v.id} value={v.id}>
                v{versions.length - i} · {v.id.slice(0, 6)} · {v.fps} fps · {modes[v.playback]}{" "}
                {v.parent ? "← " + v.parent.slice(0, 6) : ""}
              </option>
            ))}
          </select>
        )}
      </aside>
      <div className="clip-timeline">
        {!working && !frames && !pending && (
          <p>{tr("Import or generate a sheet to start playback.")}</p>
        )}
        {clip && frames && !pending && (
          <>
            <div className="animRow frames">
              {order.map((n, i) => (
                <button
                  key={n}
                  aria-pressed={index === i}
                  aria-label={tr("Frame {{n}} · hold {{hold}}", { n: i + 1, hold: holds[i] })}
                  onClick={() => {
                    play(false);
                    seek(i);
                  }}
                >
                  <img src={frames[n]} alt="" />
                  {holds[i] > 1 && <span className="hold">×{holds[i]}</span>}
                </button>
              ))}
            </div>
            <div className="animRow">
              <button
                className="soft"
                aria-label={playing ? tr("Pause") : tr("Play")}
                onClick={() => {
                  if (!playing && mode === "once" && last) seek(0);
                  play(!playing);
                }}
              >
                {playing ? <Pause /> : <Play />}
              </button>
              <button
                aria-label={tr("Restart")}
                onClick={() => {
                  seek(0);
                  play(true);
                }}
              >
                <RotateCcw />
              </button>
              <button
                aria-label={tr("Move frame earlier")}
                disabled={!index}
                onClick={() => move(-1)}
              >
                <ArrowLeft />
              </button>
              <button
                aria-label={tr("Move frame later")}
                disabled={index === count - 1}
                onClick={() => move(1)}
              >
                <ArrowRight />
              </button>
              <button aria-label={tr("Reverse frame order")} onClick={reverse}>
                <ArrowLeftRight />
              </button>
              <button
                aria-label={tr("Onion skin: show the previous frame")}
                aria-pressed={onion}
                onClick={() => setOnion(!onion)}
              >
                <Ghost />
              </button>
              <label className="speed">
                <input
                  aria-label={tr("Playback speed")}
                  type="range"
                  min="1"
                  max="30"
                  value={fps}
                  onChange={(e) => speed(+e.target.value)}
                />
                {fps} fps
              </label>
            </div>
            <div className="animRow playback">
              <div className="segment" role="group" aria-label={tr("Playback")}>
                {(["loop", "pingpong", "once"] as const).map((m) => (
                  <button
                    key={m}
                    aria-pressed={mode === m}
                    data-tip={modeTips[m]}
                    onClick={() => {
                      setMode(m);
                      seek(0);
                      play(true);
                    }}
                  >
                    {mode === m && <motion.span layoutId={"mode" + tabId} className="selected" />}
                    <span className="relative">{modes[m]}</span>
                  </button>
                ))}
              </div>
              <div className="hold-control" role="group" aria-label={tr("Frame hold")}>
                <span>{tr("Hold frame {{n}}", { n: index + 1 })}</span>
                <button
                  aria-label={tr("Shorter hold")}
                  disabled={holds[index] <= 1}
                  onClick={() => hold(-1)}
                >
                  <Minus />
                </button>
                <output>×{holds[index]}</output>
                <button
                  aria-label={tr("Longer hold")}
                  disabled={holds[index] >= 8}
                  onClick={() => hold(1)}
                >
                  <Plus />
                </button>
                <small>{Math.round((holds[index] * 1000) / fps)} ms</small>
              </div>
              <small>
                {tr("Length {{seconds}} s", { seconds: total.toFixed(2) })}
                {mode !== "once" ? " · " + tr("repeats") : ""}
              </small>
            </div>
            <div className="animRow">
              <button
                aria-busy={saving}
                className="blue"
                disabled={!dirty}
                onClick={() => job.mutate("save")}
              >
                {saving && <Spinner />}
                {saving ? progress : tr("Save version")}{" "}
              </button>
              <button
                className="soft"
                disabled={dirty}
                data-tip={tr("Download the frame strip")}
                onClick={() => saveFile(sheet.data!.blob, base + ".png")}
              >
                PNG
              </button>
              <button
                className="soft"
                disabled={dirty}
                data-tip={tr("Download frame rectangles, durations and playback")}
                onClick={() => {
                  const [w, h] = cell;
                  const meta = {
                    frames: initial.map((i) => ({
                      filename: base + " " + i,
                      frame: { x: i * w, y: 0, w, h },
                      duration: Math.round((savedHolds[i] * 1000) / clip.fps),
                    })),
                    meta: {
                      image: base + ".png",
                      size: { w: w * count, h },
                      frameTags: [
                        {
                          name: action + "-" + direction,
                          from: 0,
                          to: count - 1,
                          direction: clip.playback === "pingpong" ? "pingpong" : "forward",
                          ...(clip.playback === "once" ? { repeat: "1" } : {}),
                        },
                      ],
                      clip,
                    },
                  };
                  saveFile(
                    new Blob([JSON.stringify(meta, null, 2)], { type: "application/json" }),
                    base + ".json",
                  );
                }}
              >
                JSON
              </button>
            </div>
            {dirty && (
              <small>
                {tr("Draft in this tab. Save a version to keep your changes.")}{" "}
                <button
                  onClick={() => {
                    speed(clip.fps);
                    arrange(initial);
                    setMode(clip.playback);
                    setHolds(savedHolds);
                    seek(0);
                  }}
                >
                  {tr("Discard")}
                </button>
              </small>
            )}
          </>
        )}
      </div>
    </fieldset>
  );
}
