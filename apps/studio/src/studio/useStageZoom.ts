import { useCallback, useRef, useState } from "react";
import { wheelZoom } from "../Edit";

export function useStageZoom(width: number, height: number) {
  const [area, resize] = useState([480, 480]);
  const [zoom, setZoom] = useState(0);
  const fit = Math.min((area[0] - 68) / width, (area[1] - 56) / height);
  const scale = zoom || (fit < 1 ? Math.max(0.1, fit) : Math.min(8, Math.floor(fit)));
  const zoomRef = useRef(scale);
  zoomRef.current = scale;
  const observeStage = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const obs = new ResizeObserver(([e]) => resize([e.contentRect.width, e.contentRect.height]));
    obs.observe(el);
    // Same steps as the zoom buttons in the status bar.
    const off = wheelZoom(el, (d) => {
      const z = zoomRef.current;
      setZoom(d > 0 ? Math.min(16, Math.floor(z) + 1) : Math.max(1, Math.ceil(z) - 1));
    });
    return () => {
      obs.disconnect();
      off();
    };
  }, []);
  return { scale, area, observeStage, setZoom };
}
