import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal,
  FlipVertical,
  Plus,
  Trash2,
} from "lucide-react";
import { tr } from "../i18n";
import { flip } from "./layers";
import type { useLayerDocument } from "./useLayerDocument";

type Props = ReturnType<typeof useLayerDocument>["layerPanel"];
export function LayerPanel({ layers, active, select, change, w, h }: Props) {
  const layer = layers[active];
  if (!layer) return <div />;
  function insert(copy: boolean) {
    change((s) => {
      s.layers.splice(++s.active, 0, {
        name: tr("Layer {{n}}", { n: layers.length + 1 }),
        visible: true,
        data: copy ? layer.data.slice() : new Uint8ClampedArray(w * h * 4),
      });
    });
  }
  function move(direction: number) {
    change((s) => {
      s.layers.splice(active, 1);
      s.active += direction;
      s.layers.splice(s.active, 0, layer);
    });
  }
  return (
    <div className="layer-panel" role="group" aria-label={tr("Layers")}>
      <select
        aria-label={tr("Active layer")}
        value={active}
        onChange={(e) => select(Number(e.target.value))}
      >
        {layers
          .map((l, i) => (
            <option key={i} value={i}>
              {i + 1} · {l.name}
            </option>
          ))
          .reverse()}
      </select>
      <button
        aria-label={layer.visible ? tr("Hide layer") : tr("Show layer")}
        onClick={() =>
          change(() => {
            layer.visible = !layer.visible;
          })
        }
      >
        {layer.visible ? <Eye /> : <EyeOff />}
      </button>
      <button
        aria-label={tr("Add layer")}
        disabled={layers.length >= 12}
        onClick={() => insert(false)}
      >
        <Plus />
      </button>
      <button
        aria-label={tr("Duplicate layer")}
        disabled={layers.length >= 12}
        onClick={() => insert(true)}
      >
        <Copy />
      </button>
      <button
        aria-label={tr("Raise layer")}
        disabled={active === layers.length - 1}
        onClick={() => move(1)}
      >
        <ArrowUp />
      </button>
      <button aria-label={tr("Lower layer")} disabled={!active} onClick={() => move(-1)}>
        <ArrowDown />
      </button>
      <button
        aria-label={tr("Flip layer horizontally")}
        disabled={!layer.visible}
        onClick={() => change(() => flip(layer, w, h, false))}
      >
        <FlipHorizontal />
      </button>
      <button
        aria-label={tr("Flip layer vertically")}
        disabled={!layer.visible}
        onClick={() => change(() => flip(layer, w, h, true))}
      >
        <FlipVertical />
      </button>
      <button
        aria-label={tr("Delete layer")}
        disabled={layers.length === 1}
        onClick={() =>
          change((s) => {
            s.layers.splice(active, 1);
            s.active = Math.max(0, active - 1);
          })
        }
      >
        <Trash2 />
      </button>
    </div>
  );
}
