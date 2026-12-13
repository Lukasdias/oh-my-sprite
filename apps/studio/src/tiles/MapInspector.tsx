import { Download, Save } from "lucide-react";
import { Spinner } from "../Spinner";
import { download } from "../api";
import { tr } from "../i18n";

import { kindLabels } from "./terrain";
import { type MapsModel } from "./useMapPainter";

export function MapInspector({
  tileset,
  busy,
  dirty,
  select,
  sets,
  atlasUrl,
  maps,
  draft,
  undo,
  redo,
  setDraft,
  setSaved,
  save,
  status,
  storageFull,
  exportFile,
}: MapsModel["mapInspector"]) {
  return (
    <aside className="map-side">
      <h3>{tr("Tileset")}</h3>
      <select
        aria-label={tr("Tileset")}
        value={tileset.id}
        disabled={busy || dirty}
        onChange={(e) => select(e.target.value)}
      >
        {sets.map((t, i) => (
          <option key={t.id} value={t.id}>
            v{sets.length - i} · {kindLabels()[t.kind]} · {t.size}px · {t.terrains.b}
          </option>
        ))}
      </select>
      {atlasUrl && <img className="pix side-atlas" src={atlasUrl} alt={tr("Tileset atlas")} />}
      {!!tileset.seams.length && (
        <small className="bad">
          {tr("{{count}} edges may not connect.", { count: tileset.seams.length })}
        </small>
      )}
      <h3>{tr("Maps")}</h3>
      {maps.isLoading && <Spinner />}
      {!!maps.data?.length && (
        <select
          aria-label={tr("Map version")}
          value={draft?.id ?? ""}
          disabled={busy || dirty}
          onChange={(e) => {
            const m = maps.data!.find((x) => x.id === e.target.value)!;
            undo.current = [];
            redo.current = [];
            setDraft({ id: m.id, width: m.width, height: m.height, terrain: m.terrain });
            setSaved(JSON.stringify(m.terrain));
          }}
        >
          {!draft?.id && <option value="">{tr("Unsaved map")}</option>}
          {maps.data.map((m, i) => (
            <option key={m.id} value={m.id}>
              v{maps.data!.length - i} · {m.width}×{m.height} · {m.id.slice(0, 6)}
            </option>
          ))}
        </select>
      )}
      <div className="grid gap-2 mt-3">
        <button className="blue" disabled={busy || !dirty} aria-busy={busy} onClick={save}>
          {busy && status === tr("Saving map") ? <Spinner /> : <Save />}
          {draft?.id ? tr("Save map version") : tr("Save map")}
        </button>
        {storageFull && <small role="alert">{tr("Draft storage full. Save your work now.")}</small>}
        {dirty && <small>{tr("Unsaved changes. Save to export.")}</small>}
        <button
          className="soft"
          disabled={busy || dirty || !draft?.id}
          data-tip={tr("Tileset PNG, Tiled .tsx with terrain rules, .tmj and .tmx map")}
          onClick={() => exportFile("zip")}
        >
          <Download /> {tr("Export for Tiled (.zip)")}
        </button>
        <div className="flex gap-2">
          <button
            className="soft flex-1"
            disabled={busy || dirty || !draft?.id}
            onClick={() => exportFile("tmj")}
          >
            .tmj
          </button>
          <button
            className="soft flex-1"
            disabled={busy || dirty || !draft?.id}
            onClick={() => exportFile("tmx")}
          >
            .tmx
          </button>
          <button
            className="soft flex-1"
            disabled={!atlasUrl}
            data-tip={tr("Download the tileset PNG")}
            onClick={() => download(atlasUrl, `tileset-${tileset.id.slice(0, 8)}.png`)}
          >
            PNG
          </button>
        </div>
      </div>
      <small className="mt-3 block">
        {tr("Click or drag to paint. A and B switch terrain. Ctrl+scroll zooms.")}
      </small>
    </aside>
  );
}
