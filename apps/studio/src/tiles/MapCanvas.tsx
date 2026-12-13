import { Progress } from "../Workspace";
import { tr } from "../i18n";

import { type MapsModel } from "./useMapPainter";

export function MapCanvas({
  observe,
  busy,
  status,
  atlas,
  atlasUrl,
  paint,
  draft,
  s,
  scale,
  grid,
  canvas,
  remember,
  painting,
  stamp,
  bump,
}: MapsModel["mapCanvas"]) {
  return (
    <div className="map-stage checks" ref={observe}>
      {busy && <Progress label={status} />}
      <img ref={atlas} src={atlasUrl || undefined} alt="" hidden onLoad={paint} />
      <div className="scroll">
        <div className="bed">
          {draft && (
            <div
              className="map-board"
              style={{
                width: draft.width * s * scale,
                height: draft.height * s * scale,
                backgroundSize: grid ? `${s * scale}px ${s * scale}px` : undefined,
              }}
              data-grid={grid || undefined}
            >
              <canvas
                ref={canvas}
                width={draft.width * s}
                height={draft.height * s}
                aria-label={tr("Tilemap. Click or drag to paint terrain.")}
                onPointerDown={(e) => {
                  if (busy) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  remember();
                  painting.current = true;
                  stamp(e);
                }}
                onPointerMove={(e) => painting.current && stamp(e)}
                onPointerUp={() => {
                  painting.current = false;
                  bump((n) => n + 1);
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
