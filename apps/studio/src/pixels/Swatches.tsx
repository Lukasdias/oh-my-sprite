import { Bookmark, BookmarkMinus } from "lucide-react";
import { useState } from "react";
import { draftKey } from "../api";
import { tr } from "../i18n";

function readColors(key: string): string[] {
  try {
    const colors = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(colors)
      ? colors.filter((c) => typeof c === "string" && /^#[a-f0-9]{6}$/i.test(c)).slice(0, 32)
      : [];
  } catch {
    return [];
  }
}

export function Swatches({ color, onPick }: { color: string; onPick: (color: string) => void }) {
  const key = draftKey("swatches");
  const [colors, setColors] = useState(() => readColors(key));
  const [failed, setFailed] = useState(false);
  const pinned = colors.includes(color);
  function toggle() {
    const next = pinned ? colors.filter((c) => c !== color) : [...colors, color];
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setFailed(false);
      setColors(next);
    } catch {
      setFailed(true);
    }
  }
  return (
    <div className="pe-swatches">
      <button
        aria-label={pinned ? tr("Remove swatch") : tr("Save swatch")}
        disabled={!pinned && colors.length === 32}
        onClick={toggle}
      >
        {pinned ? <BookmarkMinus /> : <Bookmark />}
      </button>
      {colors.length > 0 && (
        <div className="pe-palette" role="group" aria-label={tr("Saved colors")}>
          {colors.map((c) => (
            <button
              key={c}
              style={{ background: c }}
              aria-label={tr("Use color") + " " + c}
              aria-pressed={color === c}
              onClick={() => onPick(c)}
            />
          ))}
        </div>
      )}
      {failed && <small role="alert">{tr("Draft storage full. Save your work now.")}</small>}
    </div>
  );
}
