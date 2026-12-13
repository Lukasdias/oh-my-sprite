import { ImagePlus, Sparkles, Upload } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Confirm, Instructions } from "../Edit";
import { Spinner } from "../Spinner";
import { tr } from "../i18n";

import { type TilesModel } from "./useTileset";

export function TilesetPanel({
  conceptInput,
  setConcept,
  busy,
  conceptUrl,
  kind,
  hints,
  setKind,
  tabId,
  labels,
  options,
  size,
  setSize,
  a,
  defaults,
  setA,
  b,
  setB,
  notes,
  setNotes,
  query,
  asking,
  ask,
  generate,
  configured,
  concept,
  remote,
  status,
  sheetInput,
  importSheet,
  error,
  notice,
}: TilesModel["tilesetPanel"]) {
  return (
    <aside className="clip-library">
      <h2>{tr("New tileset")}</h2>
      <input
        ref={conceptInput}
        hidden
        type="file"
        accept="image/png,image/jpeg"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) setConcept(f);
        }}
      />
      <button
        className="ref tile-concept"
        disabled={busy}
        data-tip={tr("The concept sets style, palette and materials")}
        onClick={() => conceptInput.current?.click()}
      >
        {conceptUrl ? (
          <img src={conceptUrl} alt={tr("Concept")} />
        ) : (
          <>
            <ImagePlus /> {tr("Choose concept")}
          </>
        )}
      </button>
      <h3>{tr("View")}</h3>
      <div className="segment" role="group" aria-label={tr("View")}>
        {(["topdown", "platformer"] as const).map((k) => (
          <button
            key={k}
            aria-pressed={kind === k}
            data-tip={hints[k]}
            disabled={busy}
            onClick={() => setKind(k)}
          >
            {kind === k && <motion.span layoutId={"kind" + tabId} className="selected" />}
            <span className="relative">{labels[k]}</span>
          </button>
        ))}
      </div>
      <h3>{tr("Tile size")}</h3>
      <div className="segment" role="group" aria-label={tr("Tile size")}>
        {(options.data?.sizes ?? [16, 32]).map((s) => (
          <button key={s} aria-pressed={size === s} disabled={busy} onClick={() => setSize(s)}>
            {size === s && <motion.span layoutId={"tsize" + tabId} className="selected" />}
            <span className="relative">{s} px</span>
          </button>
        ))}
      </div>
      {kind === "topdown" && (
        <label className="block mt-3">
          {tr("Terrain A")}
          <input
            className="field"
            maxLength={40}
            disabled={busy}
            value={a}
            placeholder={defaults?.a}
            onChange={(e) => setA(e.target.value)}
          />
        </label>
      )}
      <label className="block mt-3">
        {kind === "platformer" ? tr("Ground") : tr("Terrain B")}
        <input
          className="field"
          maxLength={40}
          disabled={busy}
          value={b}
          placeholder={defaults?.b}
          onChange={(e) => setB(e.target.value)}
        />
      </label>
      <label className="block mt-3">
        {tr("Notes")} <span className="muted">{tr("· optional")}</span>
        <textarea
          rows={2}
          maxLength={300}
          disabled={busy}
          value={notes}
          placeholder={tr("Example: mossy stones, warm sunset light")}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      <Instructions path={"tiles/prompt?" + query} enabled />
      <AnimatePresence mode="wait" initial={false}>
        {asking ? (
          <Confirm
            key="confirm"
            text={tr(
              "Send the concept and tile instructions to the configured image service? This is one paid request. You review the tiles before saving.",
            )}
            label={tr("Confirm and generate")}
            onCancel={() => ask(false)}
            onConfirm={() => {
              ask(false);
              generate();
            }}
          />
        ) : (
          <div key="go" className="grid gap-2 mt-3">
            <button
              className="blue"
              disabled={busy || !configured || !concept}
              aria-busy={remote.isPending}
              onClick={() => ask(true)}
            >
              {remote.isPending ? <Spinner /> : <Sparkles />}
              {remote.isPending ? status : tr("Generate tileset")}
            </button>
            {!configured && (
              <small role="status">
                {tr("Configure an image API key in .env and restart Studio.")}
              </small>
            )}
            <input
              ref={sheetInput}
              hidden
              type="file"
              accept="image/png"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) importSheet(f);
              }}
            />
            <button
              className="soft"
              disabled={busy}
              data-tip={tr("A PNG with 4 columns and 4 rows in the corner order")}
              onClick={() => sheetInput.current?.click()}
            >
              <Upload /> {tr("Import sheet")}
            </button>
          </div>
        )}
      </AnimatePresence>
      {error && (
        <p role="alert" className="bad mt-3">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3">
          {notice}
        </p>
      )}
    </aside>
  );
}
