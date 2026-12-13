import { tr } from "./i18n";
import { useReducer } from "react";
import { useQuery } from "@tanstack/react-query";
import { isSheet, request, type Version } from "./api";
import { frontQuery, originalQuery } from "./queries";

export type Step = "concept" | "drawing" | "sprite" | "spin";
type State = {
  step: Step;
  source?: Blob;
  name?: string;
  drawing?: Blob;
  front?: Version;
  output?: Version;
  parent?: string;
};
type Event =
  | { type: "start"; source: Blob; name: string }
  | { type: "review"; drawing: Blob; source?: Blob; parent?: string }
  | { type: "approve"; front: Version }
  | { type: "spin"; sheet: Version }
  | { type: "open"; version: Version }
  | { type: "visit"; step: Step }
  | {
      type: "demo";
      source: Blob;
      drawing: Blob;
      front: Version;
      sheet: Version;
    };

function transition(state: State, event: Event): State {
  switch (event.type) {
    case "start":
      return { step: "concept", source: event.source, name: event.name };
    case "review":
      return {
        step: "drawing",
        drawing: event.drawing,
        parent: event.parent,
        source: event.source,
        name: state.name,
      };
    case "approve":
      return {
        ...state,
        step: "sprite",
        front: event.front,
        output: event.front,
      };
    case "spin":
      return { ...state, step: "spin", output: event.sheet };
    case "open":
      return {
        step: isSheet(event.version) ? "spin" : "sprite",
        output: event.version,
        front:
          event.version.name === "Approved master" ? event.version : undefined,
      };
    case "visit":
      return { ...state, step: event.step };
    case "demo":
      return {
        step: "spin",
        source: event.source,
        drawing: event.drawing,
        front: event.front,
        output: event.sheet,
        name: tr("Local example"),
      };
  }
}

export async function saveDrawing(
  source: Blob,
  drawing: Blob,
  parent?: string,
) {
  const form = new FormData();
  form.append("concept", source, "concept");
  form.append("drawing", drawing, "drawing.png");
  return request<Version>(
    "turn/save" + (parent ? "?parent=" + parent : ""),
    form,
  );
}

export function useWorkflow(file?: File) {
  const [state, send] = useReducer(transition, {
    step: "concept",
    source: file,
    name: file?.name,
  });
  const { step, output } = state;
  const sheet = output && isSheet(output) ? output : undefined;
  const linked = useQuery(
    frontQuery(!state.front ? sheet?.master_id : undefined),
  );
  const master = state.front ?? linked.data;
  const original = useQuery(
    originalQuery(!state.source ? master?.concept_id : undefined),
  );
  const approved = useQuery(
    originalQuery(!state.drawing ? master?.asset_id : undefined),
  );
  const source = state.source ?? original.data;
  const drawing = state.drawing ?? approved.data;
  const sprite = master ?? (!sheet ? output : undefined);
  const ready = {
    concept: !!source,
    drawing: !!drawing,
    sprite: !!sprite,
    spin: !!sheet,
  };
  const version =
    step === "spin" ? sheet : step === "sprite" ? sprite : undefined;
  return {
    step,
    ready,
    parent: state.parent,
    source,
    drawing,
    master,
    version,
    output,
    send,
    name: state.name ?? (source ? tr("Saved concept") : ""),
    loading: linked.isLoading || original.isLoading || approved.isLoading,
    error: linked.error || original.error || approved.error,
  };
}
