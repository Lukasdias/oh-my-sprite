import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Ghost,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from "lucide-react";
import { motion } from "motion/react";
import { Spinner } from "../Spinner";
import { tr } from "../i18n";

import { saveFile } from "./motion";
import { type TimelineModel } from "./useTimeline";

export function FrameStrip({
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
}: TimelineModel["frameStrip"]) {
  return (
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
  );
}
