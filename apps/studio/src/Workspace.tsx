import { useState, useRef, useEffect, type ComponentType } from "react";
import {
  useMutationState,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { title, type Version } from "./api";
import { historyQuery } from "./queries";

type Tab = { id: number; file?: File; version?: Version; status?: string };
export type EditorProps = {
  tab: Tab;
  visible: boolean;
  add: (file: File) => void;
  browse: (v: Version) => void;
  report: (s: string) => void;
  provider?: number;
  choose: (p: number) => void;
};
const jobs = ["studio", "job"] as const;

export function useJobs(id: number, onError: (e: Error) => void) {
  const client = useQueryClient();
  const opts = {
    mutationKey: [...jobs, id],
    networkMode: "always" as const,
    retry: false,
    gcTime: 0,
    mutationFn: ({ task }: { task: () => Promise<void>; label: string }) =>
      task(),
    onError,
    onSettled: () =>
      client.invalidateQueries({ queryKey: historyQuery.queryKey }),
  };
  const local = useMutation(opts);
  const remote = useMutation({ ...opts, scope: { id: "paid-images" } });
  const current = remote.isPending ? remote : local;
  return {
    local,
    remote,
    status: current.isPending
      ? current.isPaused
        ? "Na fila"
        : current.variables.label
      : "",
  };
}
export function Workspace({ Editor }: { Editor: ComponentType<EditorProps> }) {
  const [tabs, set] = useState<Tab[]>([{ id: 0 }]);
  const [provider, choose] = useState<number>();
  const [active, select] = useState(0);
  const counter = useRef(0);
  const pending = useMutationState({
    filters: { mutationKey: jobs, status: "pending" },
    select: (m) => ({
      id: m.options.mutationKey?.[2],
      status: m.state.isPaused
        ? "Na fila"
        : (m.state.variables as { label: string }).label,
    }),
  });
  useEffect(() => {
    if (!pending.length) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending.length]);
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    bar.current
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);
  function browse(version: Version) {
    const existing = tabs.find((t) => t.version?.id === version.id);
    if (existing) {
      select(existing.id);
      return;
    }
    const id = ++counter.current;
    set((old) => [...old, { id, version }]);
    select(id);
  }
  function add(file: File) {
    const id = ++counter.current;
    set((old) => [...old, { id, file }]);
    select(id);
  }
  return (
    <div className="workspace">
      {tabs.length > 1 && (
        <nav className="projects" aria-label="Sprites abertos" ref={bar}>
          {tabs.map((t) => {
            const task = pending.find((p) => p.id === t.id);
            const name = t.version
              ? title(t.version)
              : (t.file?.name ?? "Início");
            return (
              <div key={t.id}>
                <button
                  aria-current={active === t.id || undefined}
                  onClick={() => select(t.id)}
                >
                  <span className="truncate">{name}</span>
                  <small aria-live="polite">{task?.status ?? t.status}</small>
                </button>
                {t.id !== 0 && !task && (
                  <button
                    aria-label={"Fechar " + name}
                    onClick={() => {
                      if (active === t.id) select(tabs[tabs.indexOf(t) - 1].id);
                      set((old) => old.filter((x) => x.id !== t.id));
                    }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </nav>
      )}
      {tabs.map((tab) => (
        <Editor
          key={tab.id}
          tab={tab}
          visible={active === tab.id}
          add={add}
          browse={browse}
          provider={provider}
          choose={choose}
          report={(status) =>
            set((old) =>
              old.map((t) => (t.id === tab.id ? { ...t, status } : t)),
            )
          }
        />
      ))}
    </div>
  );
}
export function Progress({ label }: { label: string }) {
  const reduced = useReducedMotion();
  return (
    <div className="veil" role="status">
      {label}…
      <div className="track">
        <motion.div
          animate={reduced ? {} : { x: ["0%", "200%"] }}
          transition={{
            type: "spring",
            stiffness: 38,
            damping: 14,
            repeat: Infinity,
            repeatType: "mirror",
          }}
        />
      </div>
    </div>
  );
}
