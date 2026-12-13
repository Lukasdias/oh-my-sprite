import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "motion/react";
import { tr } from "./i18n";
import mark from "./ember.svg?url";
import type EmberPlayer from "./Ember";

// Keep the Rive canvas mounted while its host moves between the intro and editor.
const Player = createContext<HTMLDivElement | null>(null);
const Intro = createContext(false);

export function Logo({ splash = false, visible = true }) {
  const host = useContext(Player);
  const intro = useContext(Intro);
  const active = visible && intro === splash ? host : null;
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || !active) return;
      node.appendChild(active);
      return () => {
        if (active.parentNode === node) active.remove();
      };
    },
    [active],
  );
  return (
    <div className="ember" ref={attach} aria-hidden="true">
      {!active && <img src={mark} alt="" />}
    </div>
  );
}

export function Splash({ skip }: { skip?: () => void }) {
  return (
    <main className="splash">
      <Logo splash />
      <strong>
        oh-my-<span>sprite</span>
      </strong>
      <small role="status">{tr("Preparing Studio…")}</small>
      {skip && (
        <button type="button" onClick={skip}>
          {tr("Skip intro")}
        </button>
      )}
    </main>
  );
}

export function BrandedStudio({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const [host] = useState(() => document.createElement("div"));
  const [loaded, setLoaded] = useState(false);
  const [done, finish] = useState(!!reduced);
  const [failed, fail] = useState(false);
  const [Ember, setPlayer] = useState<typeof EmberPlayer | null>(null);
  useEffect(() => {
    if (reduced) return;
    void import("./Ember")
      .then(({ default: player }) => setPlayer(() => player))
      .catch(() => fail(true));
  }, [reduced]);
  const intro = !done && !failed && !reduced;
  useEffect(() => {
    if (!intro) return;
    // The exported file includes Rive's own lead-in before the first hop.
    const timer = window.setTimeout(() => finish(true), loaded ? 3600 : 4500);
    return () => window.clearTimeout(timer);
  }, [intro, loaded]);
  return (
    <Player.Provider value={reduced || failed || !Ember ? null : host}>
      <Intro.Provider value={intro}>
        {intro && <Splash skip={() => finish(true)} />}
        <div hidden={intro}>{children}</div>
        {Ember &&
          !reduced &&
          !failed &&
          createPortal(
            <Ember
              header={!intro}
              onReady={() => setLoaded(true)}
              onFailure={() => fail(true)}
            />,
            host,
          )}
      </Intro.Provider>
    </Player.Provider>
  );
}
