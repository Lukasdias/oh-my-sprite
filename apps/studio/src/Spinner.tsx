import { LoaderCircle } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

export function Spinner() {
  const reduced = useReducedMotion();
  return (
    <motion.span
      aria-hidden="true"
      className="loading-icon"
      animate={{ rotate: reduced ? 0 : 360 }}
      transition={
        reduced
          ? { duration: 0 }
          : { repeat: Infinity, duration: 0.85, ease: "linear" }
      }
    >
      <LoaderCircle size={16} />
    </motion.span>
  );
}
