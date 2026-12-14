import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { request } from "../api";
import { tr } from "../i18n";
import { hex, load } from "./drawing";
import { decode, flatten, restoreDraft, serialize, type StoredLayer, type Stack } from "./layers";
import { useLayerHistory } from "./useLayerHistory";

export function useLayerDocument(
  src: string,
  path: string,
  key: string,
  w: number,
  h: number,
  setColor: (c: string) => void,
) {
  const { stack, undo, redo, snapshot, restore } = useLayerHistory();
  const canvas = useRef<HTMLCanvasElement>(null);
  const pixels = useRef<Uint8ClampedArray>(null);
  const original = useRef("");
  const composite = useRef<Uint8ClampedArray<ArrayBuffer>>(null);
  const [rev, bump] = useState(0);
  const [failed, fail] = useState("");
  const paint = useCallback(() => {
    const ctx = canvas.current?.getContext("2d");
    const { layers, active } = stack.current;
    if (!ctx || !layers.length) return;
    pixels.current = layers[active].visible ? layers[active].data : null;
    composite.current = flatten(layers);
    ctx.putImageData(new ImageData(composite.current, w, h), 0, 0);
  }, [w, h]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function open() {
      const [{ layers }, base] = await Promise.all([
        request<{ layers: StoredLayer[] | null }>(path, undefined, false, signal),
        load(src),
      ]);
      const saved = layers
        ? decode(layers, base.length)
        : [{ name: tr("Base layer"), visible: true, data: base }];
      const restored = await restoreDraft(key, saved);
      if (signal.aborted) return;
      original.current = serialize(saved);
      stack.current = {
        layers: restored,
        active: Math.max(0, restored.map((l) => l.visible).lastIndexOf(true)),
      };
      undo.current = [];
      redo.current = [];
      paint();
      let best = 766;
      for (let i = 0; i < base.length; i += 4) {
        const sum = base[i] + base[i + 1] + base[i + 2];
        if (base[i + 3] && sum < best) {
          best = sum;
          setColor(hex(base[i], base[i + 1], base[i + 2]));
        }
      }
      bump((n) => n + 1);
    }
    open().catch(() => {
      if (!signal.aborted) fail(tr("Could not load layers. Reopen the editor."));
    });
    return () => controller.abort();
  }, [src, path, key, paint, setColor]);

  const encoded = useMemo(() => (rev ? serialize(stack.current.layers) : ""), [rev]);
  const dirty = !!encoded && encoded !== original.current;
  useEffect(() => {
    if (!encoded) return;
    try {
      if (dirty) localStorage.setItem(key, encoded);
      else localStorage.removeItem(key);
      fail("");
    } catch {
      fail(tr("Draft storage full. Save your work now."));
    }
  }, [encoded, dirty, key]);
  function refresh() {
    paint();
    bump((n) => n + 1);
  }
  function change(edit: (s: Stack) => void) {
    snapshot();
    edit(stack.current);
    refresh();
  }
  function history(from: typeof undo, to: typeof undo) {
    if (restore(from, to)) refresh();
  }
  return {
    canvas,
    pixels,
    composite,
    rev,
    bump,
    failed,
    paint,
    undo,
    redo,
    snapshot,
    history,
    dirty,
    encoded,
    layerPanel: {
      ...stack.current,
      change,
      select: (i: number) => {
        stack.current.active = i;
        refresh();
      },
      w,
      h,
    },
  };
}
