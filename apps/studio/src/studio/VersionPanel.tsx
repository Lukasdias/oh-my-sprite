import clsx from "clsx";
import { ImagePlus, Images, Plus, RefreshCw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { title } from "../api";
import i18n, { tr } from "../i18n";
import { Spinner } from "../Spinner";

import { Btn, Thumb } from "./Controls";
import { type EditorModel } from "./useSpriteEditor";

export function VersionPanel({
  left,
  pick,
  busy,
  source,
  setModal,
  sourceUrl,
  name,
  tab,
  options,
  opening,
  demo,
  progress,
  versions,
  list,
  output,
  browse,
  limit,
  setLimit,
}: EditorModel["versionPanel"]) {
  return (
    <AnimatePresence initial={false}>
      {left && (
        <motion.aside
          key="library"
          className="library"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: 226, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
        >
          <div className="pane">
            <div className="groupTitle">
              {tr("Reference")}{" "}
              <Btn aria-label={tr("Import reference")} onClick={() => pick("concept")}>
                <Plus />
              </Btn>
            </div>
            <Btn
              className="ref"
              disabled={busy}
              onClick={() => (source ? setModal("source") : pick("concept"))}
            >
              {sourceUrl ? (
                <img src={sourceUrl} alt={tr("Reference art")} />
              ) : (
                <>
                  <ImagePlus />
                  {tr("Import image")}{" "}
                </>
              )}
            </Btn>
            {name && <p className="truncate my-2 text-xs">{name}</p>}
            {!tab.id && options.data?.demo && (
              <Btn className="demo" disabled={busy} aria-busy={opening} onClick={demo}>
                {opening ? <Spinner /> : <Images />}
                {opening ? progress : tr("Open example")}{" "}
              </Btn>
            )}
            <div className="groupTitle mt-4">
              {tr("Versions")}{" "}
              <Btn
                data-tip={tr("Refresh")}
                aria-label={tr("Refresh versions")}
                disabled={versions.isFetching}
                aria-busy={versions.isFetching}
                onClick={() => versions.refetch()}
              >
                {versions.isFetching ? <Spinner /> : <RefreshCw size={14} />}
              </Btn>
            </div>
            {!list.length && <p>{tr("Your sprites will appear here.")}</p>}
            {list.map((v) => (
              <Btn
                key={v.id}
                className={clsx("version", v.id === output?.id && "current")}
                onClick={() => browse(v)}
              >
                <Thumb v={v} />
                <span className="truncate">
                  {title(v)} · {v.id.slice(0, 6)}
                  {v.parent_id && (
                    <small>
                      {tr("From")} {v.parent_id.slice(0, 6)}
                    </small>
                  )}
                  <small>
                    {new Date(v.created.replace(" ", "T") + "Z").toLocaleString(i18n.language, {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </small>
                </span>
              </Btn>
            ))}
            {list.length === limit && (
              <Btn onClick={() => setLimit(limit + 50)}>{tr("Show more versions")} </Btn>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
