import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { X } from "lucide-react";
import { motion, type HTMLMotionProps } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { isSheet, type Version } from "../api";
import { tr } from "../i18n";
import { imageQuery } from "../queries";

export function Btn({ children, ...p }: HTMLMotionProps<"button">) {
  return (
    <motion.button
      type="button"
      whileTap={p.disabled ? undefined : { scale: 0.94 }}
      whileHover={p.disabled ? undefined : { scale: 1.015 }}
      {...p}
    >
      {children}
    </motion.button>
  );
}
export function useUrl(blob?: Blob) {
  const [url, set] = useState("");
  useEffect(() => {
    const u = blob ? URL.createObjectURL(blob) : "";
    set(u);
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [blob]);
  return url;
}
export function Thumb({ v }: { v: Version }) {
  const { data } = useQuery(imageQuery(v.id));
  const url = useUrl(data);
  return (
    <div className="thumb">
      {url && <img alt="" className={clsx(isSheet(v) && "stripImg")} src={url} />}
    </div>
  );
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        // Let AnimatePresence unmount the dialog before the browser closes it.
        event.preventDefault();
        close();
      }}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.965 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        className="popup"
      >
        <div className="flex items-center justify-between mb-4">
          <h2>{title}</h2>
          <Btn aria-label={tr("Close")} onClick={close}>
            <X />
          </Btn>
        </div>
        {children}
      </motion.div>
    </dialog>
  );
}
export function Segment({
  values,
  value,
  onChange,
}: {
  values: string[];
  value: number;
  onChange: (i: number) => void;
}) {
  return (
    <div className="segment">
      {values.map((v, i) => (
        <Btn key={v} aria-pressed={value === i} onClick={() => onChange(i)}>
          {value === i && <motion.span layoutId={"tab" + values[0]} className="selected" />}
          <span className="relative">{v}</span>
        </Btn>
      ))}
    </div>
  );
}
