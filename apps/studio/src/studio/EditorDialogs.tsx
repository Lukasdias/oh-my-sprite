import { Brush, ChevronRight, LayoutGrid } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { codes, download } from "../api";
import i18n, { tr } from "../i18n";
import { Projects } from "../Projects";

import { Btn, Dialog } from "./Controls";
import { type EditorModel } from "./useSpriteEditor";

export function EditorDialogs({
  modal,
  setIncoming,
  setModal,
  incoming,
  incomingUrl,
  add,
  actions,
  configured,
  options,
  approve,
  target,
  subject,
  spin,
  run,
  generate,
  parameters,
  sourceUrl,
  pick,
  frame,
  index,
  width,
  height,
  active,
  stripUrl,
  version,
}: EditorModel["editorDialogs"]) {
  return (
    <AnimatePresence>
      {modal && (
        <Dialog
          key={modal}
          close={() => {
            setIncoming(undefined);
            setModal("");
          }}
          title={
            (
              {
                destination: tr("What do you want to create?"),
                spin: tr("Create 360° turn"),
                prefs: tr("Settings"),
                pay: tr("Confirm generation"),
                approveSpin: tr("Generate 8 directions"),
                source: tr("Reference"),
                export: tr("Export PNG"),
              } as Record<string, string>
            )[modal]
          }
        >
          {modal === "destination" && incoming && (
            <div className="concept-choice">
              <div className="concept-file">
                {incomingUrl && <img className="checks" src={incomingUrl} alt="" />}
                <span className="truncate">{incoming.name}</span>
              </div>
              {(["sprite", "tilemap"] as const).map((destination) => {
                const sprite = destination === "sprite";
                const label = sprite ? tr("Sprite") : tr("Tilemap");
                return (
                  <Btn
                    key={destination}
                    aria-label={label}
                    onClick={() => {
                      setModal("");
                      setIncoming(undefined);
                      add(incoming, destination);
                    }}
                  >
                    {sprite ? <Brush /> : <LayoutGrid />}
                    <span>
                      <b>{label}</b>
                      <small>
                        {sprite
                          ? tr("Draw a character and animate it.")
                          : tr("Use the image as a reference for terrain tiles and paint a map.")}
                      </small>
                    </span>
                    <ChevronRight />
                  </Btn>
                );
              })}
            </div>
          )}
          {modal === "spin" && (
            <>
              <p>
                {tr(
                  "Use the approved front to create the other directions. If you have all eight views, import a PNG with 4 columns and 2 rows.",
                )}{" "}
              </p>
              <div className="grid gap-2">{actions}</div>
            </>
          )}
          {modal === "prefs" && (
            <>
              <Projects />
              <label className="language">
                {tr("Language")}
                <select
                  aria-label={tr("Language settings")}
                  value={i18n.language}
                  onChange={(e) => {
                    localStorage.setItem("studio-language", e.target.value);
                    void i18n.changeLanguage(e.target.value);
                  }}
                >
                  <option value="pt-BR">Português (Brasil)</option>
                  <option value="en">English</option>
                </select>
              </label>
              {!configured && <p>{tr("Configure an image API key in .env and restart Studio.")}</p>}
              <Btn className="blue w-full" onClick={() => setModal("")}>
                {tr("Done")}{" "}
              </Btn>
            </>
          )}
          {modal === "approveSpin" && (
            <>
              <p>
                {tr(
                  "Save the front and send it with your notes to the configured image service? Generating all 8 views incurs one API charge.",
                )}{" "}
              </p>
              <Btn
                className="blue w-full"
                disabled={!options.data?.provider}
                onClick={() => approve(true)}
              >
                {tr("Confirm and generate")}{" "}
              </Btn>
            </>
          )}
          {modal === "pay" && (
            <>
              <p>
                {tr(
                  "Send {{input}} and your notes to the configured image service to generate {{subject}}? This incurs one API charge.",
                  {
                    input: target !== "master" ? tr("the approved drawing") : tr("the reference"),
                    subject,
                  },
                )}{" "}
                {spin &&
                  target === "master" &&
                  tr("The turn requires a second paid image, confirmed after review.")}
              </p>
              <Btn
                className="blue w-full"
                disabled={!options.data?.provider}
                onClick={() =>
                  run(
                    () => generate(parameters),
                    target === "master"
                      ? tr("Generating drawing")
                      : tr("Generating") + " " + subject,
                    true,
                  )
                }
              >
                {tr("Confirm and generate")}{" "}
              </Btn>
            </>
          )}
          {modal === "source" && (
            <>
              <img
                src={sourceUrl}
                className="max-h-96 object-contain mx-auto"
                alt={tr("Reference")}
              />
              <Btn className="soft w-full mt-4" onClick={() => pick("concept")}>
                {tr("Replace image")}{" "}
              </Btn>
            </>
          )}
          {modal === "export" && (
            <div className="grid gap-2">
              <Btn
                className="soft"
                onClick={() => {
                  download(frame!, "sprite-" + codes[index] + ".png");
                  setModal("");
                }}
              >
                {tr("Current image ·")} {width} × {height}
              </Btn>
              {active && (
                <Btn
                  className="blue"
                  onClick={() => {
                    download(stripUrl, "sprite-360.png");
                    setModal("");
                  }}
                >
                  {tr("8 views · {{size}}", {
                    size: version!.width + " × " + version!.height,
                  })}
                </Btn>
              )}
            </div>
          )}
        </Dialog>
      )}
    </AnimatePresence>
  );
}
