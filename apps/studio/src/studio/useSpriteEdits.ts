import { useState } from "react";
import { draftKey, request, type Version } from "../api";
import { doubled, type Effect } from "../Edit";
import { tr } from "../i18n";

type EditContext = {
  version?: Version;
  frame?: string;
  sheet: boolean;
  index: number;
  setIndex: (value: number) => void;
  run: (task: () => Promise<void>, label: string, paid?: boolean) => void;
  open: (version: Version) => void;
};

export function useSpriteEdits({ version, frame, sheet, index, setIndex, run, open }: EditContext) {
  const [tool, setTool] = useState<"" | "pixels">("");
  const [proposal, setProposal] = useState<{
    blob: Blob;
    kind: "effect" | "density";
    effect: Effect;
    size: string;
  }>();
  function savePixels(body: Blob) {
    if (!version) return;
    const at = index,
      parent = version;
    run(async () => {
      const v = await request<Version>(`sprites/${parent.id}/layers?view=${at}`, body);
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
