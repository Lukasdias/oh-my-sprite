import { PoseReview, MotionPlan } from "./PoseReview";
import { Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Confirm, Instructions } from "../Edit";
import { Spinner } from "../Spinner";
import { tr } from "../i18n";

import { actionLabels, intensities, intensityLabels, motionHints, saveFile } from "./motion";
import { type TimelineModel } from "./useTimeline";

export function ClipSettings({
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
}: TimelineModel["clipSettings"]) {
  return (
    <aside className="clip-tools">
      <h2>{tr("Clip settings")}</h2>
      <p>
        {actionLabels()[action]} · {direction} · {count} {tr("frames")}
      </p>
      <p>{motionHints()[action]}</p>
      {pending ? (
        <>
          <PoseReview
            sheet={pending}
            query={motionQuery}
            poses={kind.poses}
            onReplace={(frame) => job.mutate(frame)}
          />
          {prior && (
            <button
              className="soft"
              onClick={() => {
                review(prior);
                remember(undefined);
              }}
            >
              {tr("Undo frame replacement")}
            </button>
          )}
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
          <MotionPlan poses={kind.poses} />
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
          <Instructions path={"animations/prompt?" + motionQuery} enabled={notes.length <= 300} />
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
      {(job.error || sheet.error) && <p role="alert">{(job.error || sheet.error)?.message}</p>}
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
  );
}
