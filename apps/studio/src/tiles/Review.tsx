import clsx from "clsx";
import { Check, Download, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Spinner } from "../Spinner";
import { download } from "../api";
import { tr } from "../i18n";

import { Candidate } from "./terrain";

export function Review({
  candidate,
  busy,
  saving,
  status,
  corners,
  onAccept,
  onReject,
}: {
  candidate: Candidate;
  busy: boolean;
  saving: boolean;
  status: string;
  corners: number[][];
  onAccept: () => void;
  onReject: () => void;
}) {
  const flagged = new Set(candidate.seams.flatMap((s) => [s.a, s.b]));
  const [sheetUrl, set] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(candidate.sheet);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [candidate.sheet]);
  return (
    <section className="tile-review" aria-label={tr("Review tiles")}>
      <div className="tile-pair checks">
        <figure>
          {sheetUrl && <img src={sheetUrl} alt={tr("Original sheet")} />}
          <figcaption>{tr("Original sheet")}</figcaption>
        </figure>
        <figure>
          <div className="atlas">
            <img className="pix" src={candidate.atlas} alt={tr("Processed tiles")} />
            <div className="atlas-grid" aria-hidden>
              {corners.map((_, i) => (
                <span key={i} className={clsx(flagged.has(i) && "flag")} />
              ))}
            </div>
          </div>
          <figcaption>
            {tr("{{size}} px tiles · {{colors}} colors", {
              size: candidate.size,
              colors: candidate.colors,
            })}
          </figcaption>
        </figure>
      </div>
      <div className="seam-report">
        {candidate.seams.length ? (
          <>
            <p className="bad">
              {tr("{{count}} edges may not connect. Highlighted tiles need a look.", {
                count: candidate.seams.length,
              })}
            </p>
            <ul>
              {candidate.seams.slice(0, 6).map((s) => (
                <li key={s.a + s.side + s.b}>
                  {tr("Tile {{a}} → tile {{b}}", { a: s.a + 1, b: s.b + 1 })} ·{" "}
                  {s.side === "right" ? tr("side by side") : tr("stacked")} ·{" "}
                  {Math.round(s.score * 100)}%
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>{tr("All edges that autotiling uses connect.")}</p>
        )}
        <small>{tr("The seam check is a heuristic. Judge the tiles yourself.")}</small>
      </div>
      <div className="nextAction">
        <p role="status">{tr("Review the tiles before saving")}</p>
        <div className="choices">
          <button
            className="soft"
            disabled={busy}
            onClick={() => download(sheetUrl, "tileset-original.png")}
          >
            <Download /> {tr("Download original")}
          </button>
          <button
            className="soft"
            disabled={busy}
            data-tip={tr("Discard without saving. A provider charge is not refunded.")}
            onClick={onReject}
          >
            <X /> {tr("Reject")}
          </button>
          <button className="blue" disabled={busy} aria-busy={saving} onClick={onAccept}>
            {saving ? <Spinner /> : <Check />}
            {saving ? status : tr("Accept tileset")}
          </button>
        </div>
      </div>
    </section>
  );
}
