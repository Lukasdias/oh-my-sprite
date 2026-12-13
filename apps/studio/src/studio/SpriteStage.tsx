import clsx from "clsx";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Contrast,
  Grid2X2,
  ImagePlus,
  Maximize,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCw,
  Sun,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { angles, draftKey, labels, title } from "../api";
import { PixelEditor, Review, effectLabels, pretty } from "../Edit";
import { tr } from "../i18n";
import { Process } from "../Process";
import { Spinner } from "../Spinner";
import { Progress } from "../Workspace";

import { Btn, Segment } from "./Controls";
import { type EditorModel } from "./useSpriteEditor";

export function SpriteStage({
  step,
  ready,
  busy,
  visit,
  bg,
  setBackground,
  tool,
  frame,
  version,
  index,
  width,
  height,
  sheet,
  saving,
  visible,
  savePixels,
  setTool,
  proposal,
  accept,
  setProposal,
  observeStage,
  preview,
  reviewing,
  area,
  scale,
  source,
  drawing,
  pick,
  options,
  demo,
  progress,
  error,
  setNotice,
  active,
  next,
  starting,
  draft,
  spin,
  setSpin,
  guide,
  nextLabel,
  approve,
  configured,
  actions,
  completed,
  master,
  setModal,
  setZoom,
  select,
  play,
  go,
  frames,
}: EditorModel["spriteStage"]) {
  return (
    <main className="flex flex-col flex-1 min-w-0 min-h-0">
      <div className="bar flex items-center justify-between">
        <Process step={step} ready={ready} busy={busy} visit={visit} />
        <div className="flex gap-1">
          {[Grid2X2, Sun, Contrast].map((Icon, i) => (
            <Btn
              aria-label={[tr("Checkerboard"), tr("Light background"), tr("Dark background")][i]}
              key={i}
              aria-pressed={bg === i}
              onClick={() => setBackground(i)}
            >
              <Icon />
            </Btn>
          ))}
        </div>
      </div>
      {tool === "pixels" && frame && version ? (
        <PixelEditor
          key={version.id + ":" + index}
          path={`sprites/${version.id}/layers?view=${index}`}
          draftId={draftKey("pixels:" + version.id + ":" + index)}
          src={frame}
          width={width}
          height={height}
          limit={version.colors ?? 32}
          label={sheet ? angles()[index] : title(version)}
          saving={saving}
          visible={visible}
          onSave={savePixels}
          onCancel={() => setTool("")}
        />
      ) : proposal && frame ? (
        <Review
          before={frame}
          after={proposal.blob}
          busy={busy}
          saving={saving}
          title={
            proposal.kind === "effect"
              ? tr("Review the effect: {{effect}}", {
                  effect: effectLabels()[proposal.effect],
                }) + (proposal.size !== width + "x" + height ? " · " + pretty(proposal.size) : "")
              : tr("Review the new pixel density: {{size}}", {
                  size: pretty(proposal.size),
                })
          }
          onAccept={accept}
          onReject={() => setProposal(undefined)}
        />
      ) : (
        <>
          <div className={clsx("stage", ["checks", "paper", "night"][bg])} ref={observeStage}>
            <div className="ruler topRule" />
            <div className="ruler sideRule" />
            <div className="scroll" aria-busy={busy}>
              <div className="bed">
                {preview ? (
                  <img
                    className="preview"
                    src={preview}
                    alt={reviewing ? tr("Drawing under review") : tr("Original concept")}
                    style={{ maxHeight: area[1] - 52, maxWidth: area[0] - 40 }}
                  />
                ) : frame ? (
                  <motion.div
                    key={version?.id}
                    className="art"
                    initial={{ scale: 0.96, opacity: 0 }}
                    animate={{
                      scale: 1,
                      opacity: 1,
                      width: width * scale,
                      height: height * scale,
                    }}
                  >
                    <img className="pix" src={frame} alt={angles()[index]} />
                  </motion.div>
                ) : (
                  !version &&
                  !source &&
                  !drawing &&
                  !busy && (
                    <div className="empty">
                      <ImagePlus size={32} />
                      <h2>{tr("Start with an image")}</h2>
                      <p>{tr("Drop an image here to create a sprite or tilemap.")}</p>
                      <Btn className="blue" onClick={() => pick("concept")}>
                        {tr("Choose image")}{" "}
                      </Btn>
                      {options.data?.demo && (
                        <Btn className="soft" disabled={busy} onClick={demo}>
                          {tr("Try example")}{" "}
                        </Btn>
                      )}
                    </div>
                  )
                )}
              </div>
            </div>
            {busy && <Progress label={progress} />}
            {error && (
              <div className="error" role="alert">
                {error}
                <Btn aria-label={tr("Close")} onClick={() => setNotice("")}>
                  <X />
                </Btn>
              </div>
            )}
          </div>
          {(source || drawing || version) && !active && (
            <div className="nextAction">
              {!next && (starting || draft) ? (
                <div className="destination">
                  <Segment
                    values={[tr("Front only"), tr("8 directions")]}
                    value={Number(spin)}
                    onChange={(i) => {
                      if (!busy) setSpin(!!i);
                    }}
                  />
                  <p>
                    {spin ? tr("Start with the front. Approve it to create all 8 views.") : guide}
                  </p>
                </div>
              ) : (
                <p role="status">{guide}</p>
              )}
              <div className="choices">
                {next ? (
                  <Btn className="soft" disabled={busy} onClick={() => visit(next)}>
                    {nextLabel[next]}
                    <ChevronRight />
                  </Btn>
                ) : draft ? (
                  <>
                    <Btn className="soft" disabled={busy} onClick={() => pick("art")}>
                      {tr("Replace drawing")}{" "}
                    </Btn>
                    <Btn
                      className="blue"
                      disabled={busy}
                      aria-busy={busy}
                      onClick={() => approve()}
                    >
                      {busy ? <Spinner /> : <Check />}
                      {busy
                        ? progress
                        : spin
                          ? configured
                            ? tr("Approve and generate 8 views")
                            : tr("Approve and assemble turn")
                          : tr("Approve and create sprite")}
                    </Btn>
                  </>
                ) : starting && source ? (
                  actions
                ) : completed && master ? (
                  <Btn className="soft" disabled={busy} onClick={() => setModal("spin")}>
                    {busy ? <Spinner /> : <RotateCw />}
                    {busy ? progress : spin ? tr("Create 8 views") : tr("Add 360° turn")}
                  </Btn>
                ) : null}
              </div>
            </div>
          )}
          <div className="status flex justify-between items-center">
            <small>
              {version
                ? width + " × " + height + " px"
                : draft
                  ? tr("Drawing under review")
                  : reviewing
                    ? tr("Approved drawing")
                    : tr("Reference image")}
            </small>
            {frame && (
              <div className="flex items-center gap-1">
                <Btn
                  aria-label={tr("Zoom out")}
                  onClick={() => setZoom(Math.max(1, Math.ceil(scale) - 1))}
                >
                  <Minus />
                </Btn>
                <span>{Math.round(scale * 100)}%</span>
                <Btn
                  aria-label={tr("Zoom in")}
                  onClick={() => setZoom(Math.min(16, Math.floor(scale) + 1))}
                >
                  <Plus />
                </Btn>
                <Btn
                  data-tip={tr("Fit to screen")}
                  aria-label={tr("Fit to screen")}
                  onClick={() => setZoom(0)}
                >
                  <Maximize />
                </Btn>
              </div>
            )}
          </div>
          {active && (
            <section className="timeline">
              <div className="flex items-center justify-between mb-2">
                <h2>
                  {tr("Directions ·")} {angles()[index]}
                </h2>
                <div className="flex items-center gap-1">
                  <Btn
                    disabled={busy}
                    aria-label={tr("Previous")}
                    onClick={() => select(index - 1)}
                  >
                    <ChevronLeft />
                  </Btn>
                  <Btn
                    className="soft"
                    disabled={busy}
                    aria-label={play ? tr("Pause") : tr("Play")}
                    onClick={() => go(!play)}
                  >
                    {play ? <Pause /> : <Play />}
                  </Btn>
                  <Btn disabled={busy} aria-label={tr("Next")} onClick={() => select(index + 1)}>
                    <ChevronRight />
                  </Btn>
                </div>
                <small>{index + 1} / 8</small>
              </div>
              <div className="film">
                {frames.data?.frames.map((f, i) => (
                  <Btn
                    key={i}
                    disabled={busy}
                    aria-label={angles()[i]}
                    aria-pressed={i === index}
                    onClick={() => select(i)}
                  >
                    {i === index && <motion.span layoutId="frame" className="focus" />}
                    <img src={f} className="pix" alt="" />
                    <small>{labels()[i]}</small>
                  </Btn>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
