import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

const selector =
  "button,a[href],summary,select,input:not([hidden]),textarea,label:has(input[type=file]),[data-tip]";
type Tip = {
  text: string;
  x: number;
  y: number;
  above: boolean;
  host: Element;
};

export function Tooltips() {
  const [tip, set] = useState<Tip | null>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    let timer = 0;
    let current: Element | null = null;
    function hide() {
      window.clearTimeout(timer);
      current = null;
      set(null);
    }
    function enter(event: Event) {
      if (event instanceof PointerEvent && event.pointerType === "touch")
        return;
      const el =
        event.target instanceof Element ? event.target.closest(selector) : null;
      if (current === el) return;
      hide();
      if (!el) return;
      current = el;
      timer = window.setTimeout(
        () => {
          if (!el.isConnected) return hide();
          const text =
            el.getAttribute("data-tip") ||
            el.getAttribute("aria-label") ||
            el.getAttribute("placeholder") ||
            el.textContent?.trim() ||
            el.querySelector("img")?.alt;
          if (!text) return;
          const box = el.getBoundingClientRect();
          const above = box.top > 90;
          const margin = Math.min(136, innerWidth / 2);
          set({
            text,
            above,
            host: el.closest("dialog") ?? document.body,
            x: Math.min(
              innerWidth - margin,
              Math.max(margin, box.left + box.width / 2),
            ),
            y: above ? box.top - 9 : box.bottom + 9,
          });
        },
        event.type === "focusin" ? 80 : 350,
      );
    }
    function leave(event: MouseEvent | FocusEvent) {
      if (
        event.relatedTarget instanceof Node &&
        current?.contains(event.relatedTarget)
      )
        return;
      hide();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") hide();
    }
    document.addEventListener("pointerover", enter, true);
    document.addEventListener("pointerout", leave, true);
    document.addEventListener("focusin", enter, true);
    document.addEventListener("focusout", leave, true);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("scroll", hide, true);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", enter, true);
      document.removeEventListener("pointerout", leave, true);
      document.removeEventListener("focusin", enter, true);
      document.removeEventListener("focusout", leave, true);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("scroll", hide, true);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", hide);
    };
  }, []);
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => {
    if (tip) setHost(tip.host);
  }, [tip]);
  return (
    host &&
    createPortal(
      <AnimatePresence>
        {tip && (
          <div
            className="tip-anchor"
            key={tip.text}
            style={{
              left: tip.x,
              top: tip.y,
              transform: tip.above
                ? "translate(-50%,-100%)"
                : "translateX(-50%)",
            }}
          >
            <motion.div
              role="tooltip"
              className="control-tip"
              initial={{
                opacity: 0,
                y: reduced ? 0 : tip.above ? 5 : -5,
                scale: reduced ? 1 : 0.94,
              }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
              transition={{
                type: "spring",
                stiffness: 480,
                damping: 30,
                mass: 0.65,
              }}
            >
              {tip.text}
            </motion.div>
          </div>
        )}
      </AnimatePresence>,
      host,
    )
  );
}
