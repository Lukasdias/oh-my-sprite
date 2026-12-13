import { Brush, ChevronDown, RotateCw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { animatable } from "../api";
import { Enhance } from "../Edit";
import { tr } from "../i18n";

import { Btn } from "./Controls";
import { type EditorModel } from "./useSpriteEditor";

export function Inspector({
  right,
  active,
  completed,
  reviewing,
  width,
  height,
  canGenerate,
  ready,
  starting,
  advanced,
  busy,
  setAdvanced,
  index,
  notes,
  write,
  actions,
  master,
  version,
  tool,
  frame,
  proposal,
  sheet,
  go,
  setTool,
  setRight,
  configured,
  remote,
  progress,
  enhance,
  double,
  frames,
  setNotice,
}: EditorModel["inspector"]) {
  return (
    <AnimatePresence initial={false}>
      {right && (
        <motion.aside
          className="inspect"
          key="inspector"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: 268, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
        >
          <div className="pane">
            <div className="groupTitle">
              {active
                ? tr("360° turn")
                : completed
                  ? tr("Final sprite")
                  : reviewing
                    ? tr("Review drawing")
                    : tr("Create drawing")}
            </div>
            <p>
              {active
                ? tr("8 views of {{size}} px", { size: width + " × " + height })
                : completed
                  ? width + " × " + height + tr("px · PNG")
                  : reviewing
                    ? tr("Return to the concept to compare both images.")
                    : tr("Import art and choose the details to preserve.")}
            </p>
            {canGenerate && (!completed || ready.spin) && (!starting || ready.drawing) && (
              <Btn
                className="soft mt-4"
                aria-expanded={advanced}
                disabled={busy}
                onClick={() => setAdvanced(!advanced)}
              >
                <RotateCw />
                {active
                  ? index
                    ? tr("Edit this view")
                    : tr("Redo turn")
                  : completed
                    ? tr("Redo turn")
                    : tr("New drawing")}
                <ChevronDown />
              </Btn>
            )}
            {(advanced || (starting && !ready.drawing)) && (
              <label className="block mt-4">
                {tr("Details")} <span className="muted">{tr("· optional")}</span>
                <textarea
                  disabled={busy}
                  value={notes}
                  maxLength={800}
                  onChange={(e) => write(e.target.value)}
                  placeholder={tr("Example: keep the gold glove on the right arm")}
                  rows={3}
                />
              </label>
            )}
            {advanced && canGenerate && <div className="grid gap-2 mt-3">{actions}</div>}
            {reviewing && (
              <p className="mt-4">
                {master
                  ? tr("The original drawing stays saved.")
                  : tr("Approval saves the concept and drawing on this computer.")}
              </p>
            )}

            {version && (completed || active) && !tool && (
              <div className="mt-6 edit-tools">
                <div className="groupTitle">{tr("Edit sprite")}</div>
                <Btn
                  className="soft w-full"
                  disabled={busy || !frame || !!proposal || (sheet && index === 0)}
                  data-tip={tr("Draw, erase and fill pixels. Saves a new version.")}
                  onClick={() => {
                    go(false);
                    setTool("pixels");
                    if (innerWidth < 960) setRight(false);
                  }}
                >
                  <Brush />
                  {sheet ? tr("Edit this view") : tr("Pixel editor")}
                </Btn>
                {sheet && index === 0 && (
                  <small className="block mt-2">
                    {tr(
                      "The approved front is locked in the turn. Open the front sprite to edit it.",
                    )}
                  </small>
                )}
                {!sheet && animatable(version) && (
                  <Enhance
                    id={version.id}
                    width={width}
                    height={height}
                    configured={configured}
                    busy={busy || !!proposal}
                    generating={remote.isPending}
                    progress={progress}
                    onGenerate={enhance}
                    onDouble={double}
                  />
                )}
              </div>
            )}
            {frames.data && (
              <div className="mt-6">
                <div className="groupTitle">{tr("Colors")}</div>
                <div className="palette">
                  {frames.data.colors.map((hex) => (
                    <Btn
                      key={hex}
                      style={{ background: hex }}
                      data-tip={hex}
                      aria-label={tr("Copy") + " " + hex}
                      onClick={async () => {
                        await navigator.clipboard.writeText(hex);
                        setNotice(tr("Color copied:") + " " + hex);
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
