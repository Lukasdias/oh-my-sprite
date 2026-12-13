import {
  ChevronDown,
  Download,
  LayoutGrid,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  Settings2,
} from "lucide-react";
import { animatable } from "../api";
import { tr } from "../i18n";
import { Logo } from "../Splash";

import { Btn } from "./Controls";
import { type EditorModel } from "./useSpriteEditor";

export function EditorHeader({
  left,
  setLeft,
  setRight,
  pick,
  setModal,
  project,
  right,
  busy,
  editing,
  go,
  tile,
  version,
  frame,
  animate,
}: EditorModel["editorHeader"]) {
  return (
    <header className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-3">
        <div className="brand flex items-center gap-2">
          <Logo />
          <strong>
            oh-my-<span>sprite</span>
          </strong>
        </div>
        <Btn
          data-tip={tr("Show versions")}
          aria-label={tr("Show versions")}
          aria-pressed={left}
          onClick={() => {
            setLeft(!left);
            if (innerWidth < 960) setRight(false);
          }}
        >
          <PanelLeft />
        </Btn>
        <Btn className="soft" aria-label={tr("New concept")} onClick={() => pick("concept")}>
          <Plus />
          <span className="hidden sm:inline">{tr("New concept")}</span>
        </Btn>
      </div>
      <div className="flex gap-2 items-center">
        <Btn
          aria-label={tr("Settings")}
          data-tip={tr("Settings")}
          onClick={() => setModal("prefs")}
        >
          <Settings2 />
          {project && project.id !== "default" && (
            <span className="hidden md:block truncate max-w-28">{project.name}</span>
          )}
        </Btn>
        <Btn
          aria-label={tr("Show adjustments")}
          data-tip={tr("Show adjustments")}
          aria-pressed={right}
          onClick={() => {
            setRight(!right);
            if (innerWidth < 960) setLeft(false);
          }}
        >
          <PanelRight />
        </Btn>
        <Btn
          className="soft"
          aria-label={tr("Tiles")}
          data-tip={tr("Generate tilesets and paint tilemaps from a concept")}
          disabled={busy || editing}
          onClick={() => {
            go(false);
            tile(true);
          }}
        >
          <LayoutGrid /> <span className="hidden sm:inline">{tr("Tiles")}</span>
        </Btn>
        {version && animatable(version) && (
          <Btn
            className="soft"
            data-tip={tr("Open the animation editor for this view")}
            disabled={busy || !frame || editing}
            onClick={() => {
              go(false);
              animate(true);
            }}
          >
            <Play /> {tr("Animate")}{" "}
          </Btn>
        )}
        <Btn
          className={frame ? "blue" : "soft"}
          disabled={!frame || busy || editing}
          onClick={() => {
            go(false);
            setModal("export");
          }}
        >
          <Download />
          {tr("Export")} <ChevronDown size={13} />
        </Btn>
      </div>
    </header>
  );
}
