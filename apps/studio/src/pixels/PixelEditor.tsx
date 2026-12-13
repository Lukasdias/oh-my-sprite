import { LayerPanel } from "./LayerPanel";
import { tr } from "../i18n";

import { PixelCanvas } from "./PixelCanvas";
import { PixelPalette } from "./PixelPalette";
import { PixelTools } from "./PixelTools";
import { usePixelEditor } from "./usePixelEditor";

export function PixelEditor(props: Parameters<typeof usePixelEditor>[0]) {
  const model = usePixelEditor(props);

  return (
    <section className="pixel-editor" aria-label={tr("Pixel editor")}>
      <PixelTools {...model.pixelTools} />
      <LayerPanel {...model.layerPanel} />
      <PixelCanvas {...model.pixelCanvas} />
      <PixelPalette {...model.pixelPalette} />
    </section>
  );
}
