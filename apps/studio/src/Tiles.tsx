import { Spinner } from "./Spinner";
import { Logo } from "./Splash";
import { tr } from "./i18n";

import { Maps } from "./tiles/Maps";
import { Review } from "./tiles/Review";
import { TilesetPanel } from "./tiles/TilesetPanel";
import { useTileset } from "./tiles/useTileset";

export function Tiles(props: Parameters<typeof useTileset>[0]) {
  const model = useTileset(props);
  const {
    visible,
    busy,
    close,
    tileset,
    labels,
    candidate,
    local,
    status,
    options,
    accept,
    setCandidate,
    setMapDirty,
    sets,
    setNotice,
    select,
    setError,
  } = model;
  return (
    <>
      <header className="flex items-center justify-between">
        <div className="brand flex items-center gap-2">
          <Logo visible={visible} />
          <strong>
            oh-my-<span>sprite</span>
          </strong>
        </div>
        <div className="mode-switch">
          <button data-tip={tr("Return to the sprite editor")} disabled={busy} onClick={close}>
            {tr("Sprite editor")}
          </button>
          <span aria-current="page">{tr("Tiles")}</span>
        </div>
        <small>
          {tileset ? `${labels[tileset.kind]} · ${tileset.size} px` : tr("No tileset yet")}
        </small>
      </header>
      <main className="anim tiles">
        <TilesetPanel {...model.tilesetPanel} />
        {candidate && (
          <Review
            candidate={candidate}
            busy={busy}
            saving={local.isPending}
            status={status}
            corners={options.data?.corners ?? []}
            onAccept={accept}
            onReject={() => setCandidate(undefined)}
          />
        )}
        {tileset && options.data ? (
          <Maps
            key={tileset.id}
            hidden={!!candidate}
            onDirty={setMapDirty}
            tileset={tileset}
            sets={sets.data ?? []}
            select={(id) => {
              setNotice("");
              select(id);
            }}
            max={options.data.max_map}
            busy={busy}
            status={status}
            visible={visible}
            run={(label, task) => {
              setError("");
              local.mutate({ label, task });
            }}
          />
        ) : candidate ? null : (
          <div className="tiles-empty">
            {sets.isLoading || options.isLoading ? (
              <span className="loading-line">
                <Spinner /> {tr("Loading")}
              </span>
            ) : (
              <p>{tr("Generate or import a tileset to start a map.")}</p>
            )}
          </div>
        )}
      </main>
    </>
  );
}
