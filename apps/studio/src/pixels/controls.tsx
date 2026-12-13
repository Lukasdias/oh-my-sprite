import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "../Spinner";
import { request } from "../api";
import { tr } from "../i18n";

/** Inline confirmation for paid requests. Keeps focus inside the panel. */
export function Confirm({
  text,
  label,
  onConfirm,
  onCancel,
}: {
  text: string;
  label: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <motion.div
      className="confirm"
      role="group"
      aria-label={tr("Confirm generation")}
      initial={reduced ? false : { opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 420, damping: 30 }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
    >
      <p>{text}</p>
      <div>
        <button className="soft" onClick={onCancel}>
          {tr("Cancel")}
        </button>
        <button className="blue" ref={ref} onClick={onConfirm}>
          {label}
        </button>
      </div>
    </motion.div>
  );
}

export function Instructions({ path, enabled }: { path: string; enabled: boolean }) {
  const [open, set] = useState(false);
  const prompt = useQuery({
    queryKey: ["prompt", path],
    enabled: open && enabled,
    queryFn: ({ signal }) => request<{ prompt: string }>(path, undefined, false, signal),
    staleTime: Infinity,
  });
  return (
    <details className="instructions" onToggle={(e) => set((e.target as HTMLDetailsElement).open)}>
      <summary>{tr("Instructions sent to the image service")}</summary>
      {prompt.isLoading && (
        <span className="loading-line">
          <Spinner /> {tr("Loading")}
        </span>
      )}
      {prompt.error && <p role="alert">{prompt.error.message}</p>}
      {!enabled && <p>{tr("Choose an effect, a higher density or add notes.")}</p>}
      {prompt.data && enabled && <pre>{prompt.data.prompt}</pre>}
    </details>
  );
}

/**
 * Ctrl/⌘ + wheel (and trackpad pinch) zooms the canvas instead of the page.
 * React registers wheel listeners as passive, so this must be a native listener.
 */
export function wheelZoom(el: HTMLElement, step: (direction: 1 | -1) => void) {
  let acc = 0;
  const wheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    acc += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    if (Math.abs(acc) < 40) return;
    step(acc < 0 ? 1 : -1);
    acc = 0;
  };
  el.addEventListener("wheel", wheel, { passive: false });
  return () => el.removeEventListener("wheel", wheel);
}
