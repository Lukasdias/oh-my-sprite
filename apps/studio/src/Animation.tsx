import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { angles, codes, download, request } from "./api";
import { tr } from "./i18n";
import { Spinner } from "./Spinner";
import { Logo } from "./Splash";

import {
  Action,
  actionLabels,
  actions,
  Clip,
  Motion,
  motionHints,
  Props,
} from "./animation/motion";
import { Timeline } from "./animation/Timeline";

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
            versions={clips.data.filter((c) => c.direction === direction && c.action === action)}
          />
        )}
      </main>
    </>
  );
}
