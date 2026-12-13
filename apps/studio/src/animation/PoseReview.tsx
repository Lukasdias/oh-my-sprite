import { useEffect, useState } from "react";
import { request } from "../api";
import { tr } from "../i18n";
import { Confirm } from "../Edit";
import { Spinner } from "../Spinner";

type Finding = { frame: number; flags: string[] };
type Report = { warnings: Finding[] };

function usePoseChecks(sheet: Blob, query: URLSearchParams) {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  const path =
    "animations/check?" +
    new URLSearchParams({
      source: query.get("source")!,
      action: query.get("action")!,
      direction: query.get("direction")!,
    });
  useEffect(() => {
    const controller = new AbortController();
    setReport(undefined);
    setError("");
    request<Report>(path, sheet, false, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setReport(data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [path, sheet]);
  return { report, error };
}

export function MotionPlan({ poses }: { poses: string[] }) {
  return (
    <details className="pose-plan">
      <summary>{tr("Motion plan")}</summary>
      <ol>
        {poses.map((pose, i) => (
          <li key={pose}>
            {i + 1}. {tr(`pose.${pose}`)}
          </li>
        ))}
      </ol>
    </details>
  );
}

export function PoseReview({
  sheet,
  query,
  poses,
  onReplace,
}: {
  sheet: Blob;
  query: URLSearchParams;
  poses: string[];
  onReplace: (frame: number) => void;
}) {
  const { report, error } = usePoseChecks(sheet, query);
  const [frame, select] = useState(1);
  const [asking, ask] = useState(false);
  const labels: Record<string, string> = {
    edge: tr("Touches edge"),
    scale: tr("Height change"),
    floor: tr("Ground shift"),
    drift: tr("Off center"),
    repeat: tr("Repeated pose"),
    mirror: tr("Possible flip"),
    appearance: tr("Appearance change"),
  };
  return (
    <section className="pose-plan">
      <strong>{tr("Check every pose")}</strong>
      <p>{tr("Check facing and motion by eye. Warnings are estimates.")}</p>
      {error ? (
        <p role="alert">{error}</p>
      ) : !report ? (
        <Spinner />
      ) : (
        <>
          <div
            className="pose-grid"
            style={{ gridTemplateColumns: "repeat(" + poses.length / 2 + ",1fr)" }}
          >
            {poses.map((pose, i) => {
              const warning = report.warnings.find((w) => w.frame === i + 1);
              return (
                <button
                  key={pose}
                  className={warning ? "flagged" : ""}
                  disabled={asking}
                  aria-pressed={frame === i + 1}
                  data-tip={tr(`pose.${pose}`)}
                  onClick={() => select(i + 1)}
                >
                  {i + 1}
                  {warning ? " !" : ""}
                </button>
              );
            })}
          </div>
          <p>
            {frame}. {tr(`pose.${poses[frame - 1]}`)}
          </p>
          {report.warnings.map((w) => (
            <small key={w.frame}>
              {w.frame} · {w.flags.map((f) => labels[f]).join(", ")}
            </small>
          ))}
          {asking ? (
            <Confirm
              text={tr(
                "Replace frame {{frame}} with one paid request? The other poses stay unchanged.",
                { frame },
              )}
              label={tr("Confirm and generate")}
              onCancel={() => ask(false)}
              onConfirm={() => {
                ask(false);
                onReplace(frame);
              }}
            />
          ) : (
            <button className="soft" onClick={() => ask(true)}>
              {tr("Regenerate frame {{frame}}", { frame })}
            </button>
          )}
        </>
      )}
    </section>
  );
}
