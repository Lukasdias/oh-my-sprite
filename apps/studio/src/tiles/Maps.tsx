import { MapCanvas } from "./MapCanvas";
import { MapInspector } from "./MapInspector";
import { MapTools } from "./MapTools";
import { useMapPainter } from "./useMapPainter";

export function Maps(props: Parameters<typeof useMapPainter>[0]) {
  const model = useMapPainter(props);
  const { hidden } = model;
  return (
    <section className="tile-maps" hidden={hidden} style={hidden ? { display: "none" } : undefined}>
      <MapTools {...model.mapTools} />
      <MapCanvas {...model.mapCanvas} />
      <MapInspector {...model.mapInspector} />
    </section>
  );
}
