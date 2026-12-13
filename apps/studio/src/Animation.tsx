import { Spinner } from "./Spinner";
import { Progress } from "./Workspace";
import { tr } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Logo } from "./Splash";
import { angles, codes, download, request, split } from "./api";

type Clip = {
  id: string;
  source: string;
  direction: string;
  action: string;
  fps: number;
  created: string;
  parent?: string;
};
type Props = {
  source: string;
  configured: boolean;
  tabId: number;
  initialIndex: number;
  views: string[];
  visible: boolean;
  close: () => void;
};
const actions = ["idle", "walk", "run"] as const;
const motionHints = {
  idle: "Breathe gently with both feet planted.",
  walk: "Walk in place with one foot always grounded.",
  run: "Run in place with high knees, bent arms and two airborne poses.",
};

function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function Animation(props: Props) {
  const [action, choose] = useState<(typeof actions)[number]>("idle");
  const [view, face] = useState(props.initialIndex);
  const [locked, lock] = useState(false);
  const { source, views } = props;
  const direction = codes[view];
  const clips = useQuery({
    queryKey: ["clips", source],
    queryFn: () => request<Clip[]>("animations?source=" + source),
  });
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
        <small>64 × 96 px</small>
      </header>
      <main className="anim">
        <aside className="clip-library">
          <h2>{tr("Motion")}</h2>
          {actions.map((a) => (
            <button
              key={a}
              data-tip={tr(motionHints[a])}
              disabled={locked}
              aria-pressed={a === action}
              onClick={() => choose(a)}
            >
              {tr(a)}
              <small>
                {a === "idle" ? 4 : 8} {tr("frames")}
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
            onClick={() =>
              download(views[view], "sprite-" + direction + ".png")
            }
          >
            {tr("Download reference")}
          </button>
        </aside>
        {clips.isLoading && (
          <div role="status" className="loading-line">
            <Spinner />
            {tr("Loading clips")}
          </div>
        )}
        {clips.error && <p role="alert">{clips.error.message}</p>}
        {clips.data && (
          <Timeline
            key={action + direction + source}
            {...props}
            direction={direction}
            reference={views[view]}
            lock={lock}
            action={action}
            versions={clips.data.filter(
              (c) => c.direction === direction && c.action === action,
            )}
          />
        )}
      </main>
    </>
  );
}

function restore(clip: Clip | undefined, count: number) {
  const order = Array.from({ length: count }, (_, i) => i);
  if (clip) {
    try {
      const draft = JSON.parse(
        sessionStorage.getItem("clip:" + clip.id) || "null",
      );
      if (
        Number.isInteger(draft?.fps) &&
        draft.fps >= 1 &&
        draft.fps <= 30 &&
        Array.isArray(draft.order) &&
        draft.order.length === count &&
        order.every((i) => draft.order.includes(i))
      ) {
        return { fps: draft.fps as number, order: draft.order as number[] };
      }
    } catch {
      /* A damaged tab draft cannot invalidate a saved revision. */
    }
  }
  return { fps: clip?.fps ?? (count === 4 ? 6 : 10), order };
}

function Timeline({
  source,
  direction,
  configured,
  tabId,
  action,
  versions,
  reference,
  visible,
  lock,
}: Props & {
  direction: string;
  reference?: string;
  lock: (b: boolean) => void;
  action: keyof typeof motionHints;
  versions: Clip[];
}) {
  const client = useQueryClient();
  const count = action === "idle" ? 4 : 8;
  const [id, select] = useState(versions[0]?.id);
  const clip = versions.find((v) => v.id === id);
  const [draft] = useState(() => restore(clip, count));
  const [fps, speed] = useState(draft.fps);
  const [index, seek] = useState(0);
  const [playing, play] = useState(true);
  const initial = Array.from({ length: count }, (_, i) => i);
  const [order, arrange] = useState(draft.order);
  const [pending, review] = useState<Blob>();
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

  const params = new URLSearchParams({
    source,
    direction,
    action,
    fps: String(fps),
  });
  if (clip) params.set("parent", clip.id);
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
    const saved = restore(v, count);
    speed(saved.fps);
    arrange(saved.order);
    seek(0);
  }
  const job = useMutation({
    mutationKey: [
      "studio",
      "job",
      tabId,
      "animation",
      source,
      action,
      direction,
    ],
    scope: { id: "paid-images" },
    retry: false,
    mutationFn: async (input: Blob | "generate" | "save") => {
      if (input === "save") {
        const q = new URLSearchParams({ fps: String(fps) });
        order.forEach((i) => q.append("order", String(i)));
        return request<Clip>("animations/" + id + "/revise?" + q, new Blob());
      }
      const blob =
        input === "generate"
          ? await request<Blob>(
              "animations/generate?" +
                new URLSearchParams({ source, direction, action }),
              new Blob(),
              true,
            )
          : input;
      if (input === "generate") return blob;
      return request<Clip>("animations?" + params, blob);
    },
    onSuccess: (result, input) => {
      if (result instanceof Blob) {
        review(result);
        return;
      }
      review(undefined);
      if (input === "save") sessionStorage.removeItem("clip:" + result.parent);
      open(result);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["clips", source] }),
  });
  useEffect(() => {
    lock(job.isPending || !!pending);
  }, [job.isPending, pending, lock]);
  useEffect(() => {
    if (!visible || pending || !playing || !sheet.data) return;
    const timer = setInterval(() => seek((i) => (i + 1) % count), 1000 / fps);
    return () => clearInterval(timer);
  }, [visible, pending, playing, fps, count, sheet.data]);
  function move(delta: number) {
    const next = [...order],
      to = index + delta;
    [next[index], next[to]] = [next[to], next[index]];
    play(false);
    arrange(next);
    seek(to);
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
  const frames = sheet.data?.frames;
  const dirty = clip && (clip.fps !== fps || order.some((v, i) => v !== i));
  useEffect(() => {
    if (!clip) return;
    const key = "clip:" + clip.id;
    if (dirty) sessionStorage.setItem(key, JSON.stringify({ fps, order }));
    else sessionStorage.removeItem(key);
  }, [clip, dirty, fps, order]);
  return (
    <fieldset className="clip-work" disabled={working} aria-busy={working}>
      <div className="animStage">
        {working && <Progress label={progress} />}
        {pending ? (
          <img
            className="review-sheet"
            src={preview || undefined}
            alt={tr("Check every pose")}
          />
        ) : (
          <img src={frames?.[order[index]] ?? reference} alt={tr(action)} />
        )}
      </div>
      <aside className="clip-tools">
        <h2>{tr("Clip settings")}</h2>
        <p>
          {tr(action)} · {direction} · {count} {tr("frames")}
        </p>
        <p>{tr(motionHints[action])}</p>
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
              <button
                onClick={() => saveFile(pending, action + "-original.png")}
              >
                {tr("Download original")}
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              {tr(
                "Transparent PNG · {{columns}} columns × 2 rows. Each import saves a version.",
                { columns: count / 2 },
              )}
            </p>
            <div className="animRow">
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
              <button
                className="blue"
                disabled={!configured || working}
                aria-busy={generating}
                onClick={() => {
                  if (
                    confirm(
                      tr(
                        "Send this view and motion instructions to the configured image service for one paid request?",
                      ),
                    )
                  )
                    job.mutate("generate");
                }}
              >
                {generating && <Spinner />}
                {generating ? progress : tr("Generate animation")}
              </button>
              {!configured && (
                <small role="status">
                  {tr("Configure an image API key in .env and restart Studio.")}
                </small>
              )}
            </div>
          </>
        )}

        {(job.error || sheet.error) && (
          <p role="alert">{(job.error || sheet.error)?.message}</p>
        )}
        {!pending && !!versions.length && (
          <select
            aria-label={tr("Animation version")}
            value={id ?? ""}
            onChange={(e) =>
              open(versions.find((v) => v.id === e.target.value)!)
            }
          >
            {!clip && (
              <option value="" disabled>
                {tr("Choose version")}{" "}
              </option>
            )}
            {versions.map((v, i) => (
              <option key={v.id} value={v.id}>
                v{versions.length - i} · {v.id.slice(0, 6)} · {v.fps} fps{" "}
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
            <div className="animRow">
              {order.map((n, i) => (
                <button
                  key={n}
                  aria-pressed={index === i}
                  onClick={() => {
                    play(false);
                    seek(i);
                  }}
                >
                  <img src={frames[n]} alt={tr("Frame") + " " + (i + 1)} />
                </button>
              ))}
            </div>
            <div className="animRow">
              <button className="soft" onClick={() => play(!playing)}>
                {playing ? tr("Pause") : tr("Play")}
              </button>
              <button
                aria-label={tr("Move frame earlier")}
                disabled={!index}
                onClick={() => move(-1)}
              >
                ←
              </button>
              <button
                aria-label={tr("Move frame later")}
                disabled={index === count - 1}
                onClick={() => move(1)}
              >
                →
              </button>
              <input
                aria-label={tr("Playback speed")}
                type="range"
                min="1"
                max="30"
                value={fps}
                onChange={(e) => speed(+e.target.value)}
              />
              {fps} fps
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
                disabled={!!dirty}
                onClick={() => {
                  const base = action + "-" + direction + "-" + id;
                  saveFile(sheet.data!.blob, base + ".png");
                }}
              >
                PNG
              </button>
              <button
                className="soft"
                disabled={!!dirty}
                onClick={() => {
                  const base = action + "-" + direction + "-" + id;
                  const meta = {
                    ...clip,
                    image: base + ".png",
                    loop: true,
                    frames: initial.map((i) => ({
                      x: i * 64,
                      y: 0,
                      w: 64,
                      h: 96,
                    })),
                  };
                  saveFile(
                    new Blob([JSON.stringify(meta, null, 2)], {
                      type: "application/json",
                    }),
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
