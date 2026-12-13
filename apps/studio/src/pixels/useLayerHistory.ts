import { useRef } from "react";
import type { Stack } from "./layers";

export function useLayerHistory() {
  const undo = useRef<Stack[]>([]);
  const redo = useRef<Stack[]>([]);
  const stack = useRef<Stack>({ layers: [], active: 0 });
  function snapshot() {
    const state = stack.current;
    undo.current.push(structuredClone(state));
    const bytes = state.layers.reduce((total, l) => total + l.data.byteLength, 0);
    const capacity = Math.min(100, Math.floor(16_000_000 / bytes));
    if (undo.current.length > capacity) undo.current.splice(0, undo.current.length - capacity);
    redo.current = [];
  }
  function restore(from: typeof undo, to: typeof undo) {
    const prior = from.current.pop();
    if (!prior) return false;
    to.current.push(stack.current);
    stack.current = prior;
    return true;
  }
  return { stack, undo, redo, snapshot, restore };
}
