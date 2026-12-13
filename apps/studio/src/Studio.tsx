import { Animation } from "./Animation";
import { tr } from "./i18n";
import { BrandedStudio } from "./Splash";
import { Tiles } from "./Tiles";
import { Workspace } from "./Workspace";

import { EditorDialogs } from "./studio/EditorDialogs";
import { EditorHeader } from "./studio/EditorHeader";
import { Inspector } from "./studio/Inspector";
import { SpriteStage } from "./studio/SpriteStage";
import { useSpriteEditor } from "./studio/useSpriteEditor";
import { VersionPanel } from "./studio/VersionPanel";

export default function Studio() {
  return (
    <BrandedStudio>
      <Workspace Editor={Editor} />
    </BrandedStudio>
  );
}
export function Editor(props: Parameters<typeof useSpriteEditor>[0]) {
  const model = useSpriteEditor(props);
  const {
    tilesOpened,
    visible,
    tiling,
    source,
    configured,
    tab,
    tile,
    animating,
    tool,
    version,
    sheet,
    index,
    frames,
    width,
    height,
    animate,
    modal,
    editing,
    concept,
    file,
    kind,
    run,
    candidate,
  } = model;
  // Tiles is always the first child so React keeps it mounted across views.
  const tiles = tilesOpened.current ? (
    <div className="studio" style={{ display: visible && tiling ? undefined : "none" }}>
      <Tiles
        concept={source}
        configured={configured}
        tabId={tab.id}
        visible={visible && tiling}
        close={() => tile(false)}
      />
    </div>
  ) : null;
  if (tiling) return <>{tiles}</>;
  if (!visible && !animating && !tool) return <>{tiles}</>;
  if (animating && version)
    return (
      <>
        {tiles}
        <div className="studio" style={{ display: visible ? undefined : "none" }}>
          <Animation
            source={version.id}
            initialIndex={sheet ? index : 0}
            views={frames.data?.frames ?? []}
            configured={configured}
            tabId={tab.id}
            visible={visible}
            cell={[width, height]}
            close={() => animate(false)}
          />
        </div>
      </>
    );
  return (
    <>
      {tiles}
      <div
        className="studio"
        style={{ display: visible ? undefined : "none" }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!modal && !editing && e.dataTransfer.files[0]) {
            const b = e.dataTransfer.files[0];
            concept(b);
          }
        }}
      >
        <input
          hidden
          ref={file}
          type="file"
          onChange={(e) => {
            const b = e.target.files?.[0];
            if (!b) return;
            if (kind.current === "concept") concept(b);
            else run(() => candidate(b), tr("Importing image"));
          }}
        />
        <EditorHeader {...model.editorHeader} />
        <div className="body flex min-h-0 flex-1">
          <VersionPanel {...model.versionPanel} />
          <SpriteStage {...model.spriteStage} />
          <Inspector {...model.inspector} />
        </div>
        <EditorDialogs {...model.editorDialogs} />
      </div>
    </>
  );
}
