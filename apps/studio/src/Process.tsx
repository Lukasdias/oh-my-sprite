import { tr } from "./i18n";
import { motion } from "motion/react";
import {
  Check,
  ChevronRight,
  Image,
  PenTool,
  Grid2X2,
  Rotate3d,
} from "lucide-react";
import type { Step } from "./workflow";
const stages = () =>
  [
    ["concept", tr("Concept"), Image],
    ["drawing", tr("Drawing"), PenTool],
    ["sprite", "Sprite", Grid2X2],
    ["spin", tr("360° turn"), Rotate3d],
  ] as const;
export function Process({
  step,
  ready,
  busy,
  visit,
}: {
  step: Step;
  ready: Record<Step, boolean>;
  busy: boolean;
  visit: (s: Step) => void;
}) {
  return (
    <nav className="process" aria-label={tr("Creation steps")}>
      {stages().map(([id, label, Icon], i) => {
        const current = step === id;
        const done = ready[id] && !current;
        return (
          <div key={id} className="part">
            {i > 0 && <ChevronRight className="connector" aria-hidden />}
            <motion.button
              aria-current={current ? "step" : undefined}
              aria-label={label}
              disabled={busy || !ready[id]}
              onClick={() => visit(id)}
              whileTap={ready[id] ? { scale: 0.97 } : undefined}
            >
              {current && (
                <motion.span className="here" layoutId="step-marker" />
              )}
              {done ? (
                <Check aria-hidden className="done" />
              ) : (
                <Icon aria-hidden />
              )}
              <span>{label}</span>
            </motion.button>
          </div>
        );
      })}
    </nav>
  );
}
