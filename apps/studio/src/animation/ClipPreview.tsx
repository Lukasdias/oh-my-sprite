import { Progress } from "../Workspace";
import { tr } from "../i18n";

import { actionLabels } from "./motion";
import { type TimelineModel } from "./useTimeline";

export function ClipPreview({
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
}: TimelineModel["clipPreview"]) {
  return (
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
  );
}
