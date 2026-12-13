import { download, draftKey } from "../api";
import { tr } from "../i18n";

export type Mode = "loop" | "pingpong" | "once";
export type Clip = {
  id: string;
  source: string;
  direction: string;
  action: string;
  fps: number;
  created: string;
  parent?: string;
  playback: Mode;
  holds: number[] | null;
};
export type Motion = { poses: string[]; frames: number; playback: Mode; styles: string[] };
export type Props = {
  source: string;
  configured: boolean;
  tabId: number;
  initialIndex: number;
  views: string[];
  visible: boolean;
  cell: number[];
  close: () => void;
};
export type Action = "idle" | "walk" | "run" | "jump" | "attack" | "hurt";
export const actions: Action[] = ["idle", "walk", "run", "jump", "attack", "hurt"];
export const motionHints = (): Record<Action, string> => ({
  idle: tr("Breathe gently with both feet planted."),
  walk: tr("Walk in place with one foot always grounded."),
  run: tr("Run in place with high knees, bent arms and two airborne poses."),
  jump: tr("Jump straight up and land on the same floor line."),
  attack: tr("One strike with the weapon or hands from the reference."),
  hurt: tr("Brief flinch from a hit, without turning."),
});
export const actionLabels = (): Record<Action, string> => ({
  idle: tr("idle"),
  walk: tr("walk"),
  run: tr("run"),
  jump: tr("jump"),
  attack: tr("attack"),
  hurt: tr("hurt"),
});
export const styleLabels = (): Record<string, string> => ({
  calm: tr("Calm"),
  alert: tr("Alert"),
  tired: tr("Tired"),
  casual: tr("Casual"),
  brisk: tr("Brisk"),
  sneak: tr("Sneaking"),
  jog: tr("Jog"),
  sprint: tr("Sprint"),
  hop: tr("Small hop"),
  high: tr("High jump"),
  slash: tr("Slash"),
  thrust: tr("Thrust"),
  overhead: tr("Overhead"),
  light: tr("Light hit"),
  heavy: tr("Heavy hit"),
});
export const modeLabels = (): Record<Mode, string> => ({
  loop: tr("Loop"),
  pingpong: tr("Ping-pong"),
  once: tr("Once"),
});
export const modeHints = (): Record<Mode, string> => ({
  loop: tr("Repeat from the first frame"),
  pingpong: tr("Play forward, then backward"),
  once: tr("Play once and hold the last frame"),
});
export const intensities = ["subtle", "normal", "strong"] as const;
export const intensityLabels = () => ({
  subtle: tr("Subtle"),
  normal: tr("Normal"),
  strong: tr("Strong"),
});

export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export type Draft = { fps: number; order: number[]; mode: Mode; holds: number[] };
export function restore(clip: Clip | undefined, motion: Motion): Draft {
  const count = motion.frames;
  const order = Array.from({ length: count }, (_, i) => i);
  const base: Draft = {
    fps: clip?.fps ?? (count === 4 ? 6 : 10),
    order,
    mode: clip?.playback ?? motion.playback,
    holds: clip?.holds ?? order.map(() => 1),
  };
  if (!clip) return base;
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey("clip:" + clip.id)) || "null");
    if (
      Number.isInteger(draft?.fps) &&
      draft.fps >= 1 &&
      draft.fps <= 30 &&
      Array.isArray(draft.order) &&
      draft.order.length === count &&
      order.every((i) => draft.order.includes(i)) &&
      ["loop", "pingpong", "once"].includes(draft.mode) &&
      Array.isArray(draft.holds) &&
      draft.holds.length === count &&
      draft.holds.every((n: unknown) => Number.isInteger(n) && +n! >= 1 && +n! <= 8)
    )
      return draft as Draft;
  } catch {
    /* A damaged tab draft cannot invalidate a saved revision. */
  }
  return base;
}

/** Playback positions. Ping-pong revisits inner frames on the way back. */
export function sequence(count: number, mode: Mode) {
  const forward = Array.from({ length: count }, (_, i) => i);
  return mode === "pingpong" && count > 2
    ? [...forward, ...forward.slice(1, -1).reverse()]
    : forward;
}
