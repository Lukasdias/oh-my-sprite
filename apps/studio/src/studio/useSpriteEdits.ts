import { useState } from "react";
import { cell, draftKey, request, type Version } from "../api";
import { compose, doubled, type Effect } from "../Edit";
import { tr } from "../i18n";

type EditContext = {
  version?: Version;
  frame?: string;
  strip?: Blob;
  sheet: boolean;
  index: number;
  setIndex: (value: number) => void;
  run: (task: () => Promise<void>, label: string, paid?: boolean) => void;
  open: (version: Version) => void;
};

export function useSpriteEdits({
  version,
  frame,
  strip,
  sheet,
  index,
  setIndex,
  run,
  open,
}: EditContext) {
  const [tool, setTool] = useState<"" | "pixels">("");
  const [proposal, setProposal] = useState<{
    blob: Blob;
    kind: "effect" | "density";
    effect: Effect;
    size: string;
  }>();
  function savePixels(png: Blob) {
    if (!version) return;
    const at = index,
      parent = version;
    run(async () => {
      const body = sheet && strip ? await compose(strip, png, at, cell(parent)[0]) : png;
      const v = await request<Version>("sprites/" + parent.id + "/revise?kind=pixels", body);
      localStorage.removeItem(draftKey("pixels:" + parent.id + ":" + at));
      open(v);
      if (sheet) setIndex(at);
    }, tr("Saving version"));
  }
  function enhance(effect: Effect, size: string, notes: string) {
    if (!version) return;
    const id = version.id;
    run(
      async () => {
        const blob = await request<Blob>(
          "sprites/" + id + "/enhance?" + new URLSearchParams({ effect, size, notes }),
          new Blob([]),
          true,
        );
        setProposal({
          blob,
          effect,
          size,
          kind: effect === "none" ? "density" : "effect",
        });
      },
      effect === "none" ? tr("Increasing pixel density") : tr("Applying effect"),
      true,
    );
  }
  function double() {
    if (!frame) return;
    run(async () => {
      setProposal({
        blob: await doubled(frame),
        effect: "none",
        size: "128x192",
        kind: "density",
      });
    }, tr("Doubling pixels"));
  }
  function accept() {
    if (!version || !proposal) return;
    const { blob, kind, effect } = proposal,
      id = version.id;
    run(async () => {
      const v = await request<Version>(
        "sprites/" + id + "/revise?" + new URLSearchParams({ kind, effect }),
        blob,
      );
      open(v);
    }, tr("Saving version"));
  }

  return { tool, setTool, proposal, setProposal, savePixels, enhance, double, accept };
}
