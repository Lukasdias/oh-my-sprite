import { Projects, useProjects } from "./Projects";
import { draftKey, projectId } from "./api";
import { Spinner } from "./Spinner";
import i18n, { tr } from "./i18n";
import { BrandedStudio, Logo } from "./Splash";
import { Workspace, useJobs, Progress, type EditorProps } from "./Workspace";
import { Animation } from "./Animation";
import { Tiles } from "./Tiles";
import { Process } from "./Process";
import {
  PixelEditor,
  Enhance,
  Review,
  compose,
  doubled,
  effectLabels,
  wheelZoom,
  pretty,
  type Effect,
} from "./Edit";
import { useWorkflow, saveDrawing, type Step } from "./workflow";
import { imageQuery, frameQuery, historyQuery, optionsQuery } from "./queries";
import {
  useCallback,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { motion, AnimatePresence, type HTMLMotionProps } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import {
  Plus,
  Images,
  Download,
  Settings2,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Play,
  Pause,
  Minus,
  Maximize,
  Grid2X2,
  Sun,
  Contrast,
  Upload,
  Check,
  X,
  RotateCw,
  PanelLeft,
  PanelRight,
  ImagePlus,
  RefreshCw,
  Brush,
  LayoutGrid,
} from "lucide-react";
import {
  angles,
  labels,
  codes,
  request,
  download,
  isSheet,
  title,
  cell,
  animatable,
  type Version,
} from "./api";

function Btn({ children, ...p }: HTMLMotionProps<"button">) {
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
function useUrl(blob?: Blob) {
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
function Thumb({ v }: { v: Version }) {
  const { data } = useQuery(imageQuery(v.id));
  const url = useUrl(data);
  return (
    <div className="thumb">
      {url && (
        <img alt="" className={clsx(isSheet(v) && "stripImg")} src={url} />
      )}
    </div>
  );
}
function Dialog({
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
function Segment({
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
          {value === i && (
            <motion.span layoutId={"tab" + values[0]} className="selected" />
          )}
          <span className="relative">{v}</span>
        </Btn>
      ))}
    </div>
  );
}
export default function Studio() {
  return (
    <BrandedStudio>
      <Workspace Editor={Editor} />
    </BrandedStudio>
  );
}
function Editor({ tab, visible, add, browse, report }: EditorProps) {
  const project = useProjects().data?.find(p => p.id === projectId());
  const [animating, animate] = useState(false);
  const [tiling, tile] = useState(tab.destination === "tilemap");
  const [incoming, setIncoming] = useState<File>();
  const incomingUrl = useUrl(incoming);
  // Once opened, Tiles stays mounted so unsaved maps survive a switch back to sprites.
  const tilesOpened = useRef(false);
  if (tiling) tilesOpened.current = true;
  // Pixel editing and AI candidates replace the stage until saved or dismissed.
  const [tool, setTool] = useState<"" | "pixels">("");
  const [proposal, setProposal] = useState<{
    blob: Blob;
    kind: "effect" | "density";
    effect: Effect;
    size: string;
  }>();
  const [spin, setSpin] = useState(false);
  const [modal, M] = useState(""),
    [notice, N] = useState(""),
    [notes, write] = useState("");
  const {
    step,
    source,
    drawing,
    master,
    parent,
    output,
    version,
    name,
    ready,
    send,
    loading,
    error: loadError,
  } = useWorkflow(tab.file);
  const [index, I] = useState(0);
  const draft = step === "drawing" && !master ? drawing : undefined;
  const reviewing = step === "drawing";
  const starting = step === "concept";
  const completed = step === "sprite";
  const active = step === "spin";
  const [play, go] = useState(false),
    [zoom, Z] = useState(0),
    [bg, B] = useState(0),
    [advanced, setAdvanced] = useState(false);
  const [left, L] = useState(innerWidth >= 960),
    [right, R] = useState(innerWidth >= 960);
  const [area, resize] = useState([480, 480]);
  const file = useRef<HTMLInputElement>(null),
    kind = useRef("concept");
  const options = useQuery(optionsQuery);
  const [limit, setLimit] = useState(50);
  const versions = useQuery({
    ...historyQuery,
    queryKey: [...historyQuery.queryKey, String(limit)],
    queryFn: ({ signal }) =>
      request<Version[]>("versions?limit=" + limit, undefined, false, signal),
  });
  const configured = !!options.data?.provider;
  const list = versions.data ?? [];
  const sheet = !!version && isSheet(version);

  const img = useQuery(imageQuery(version?.id));
  const frames = useQuery(frameQuery(version?.id, img.data, sheet ? 8 : 1));
  const sourceUrl = useUrl(source),
    draftUrl = useUrl(drawing),
    stripUrl = useUrl(img.data);
  const frame = frames.data?.frames[index];
  const [width, height] = version ? cell(version) : [64, 96];
  const editing = !!tool || !!proposal;
  const fit = Math.min((area[0] - 68) / width, (area[1] - 56) / height);
  const scale =
    zoom || (fit < 1 ? Math.max(0.1, fit) : Math.min(8, Math.floor(fit)));
  const target =
    starting || reviewing ? "master" : active && index ? codes[index] : "sheet";
  const subject =
    target === "master"
      ? "sprite"
      : target === "sheet"
        ? tr("8 views")
        : angles()[index].toLowerCase();
  const parameters = new URLSearchParams({
    view: target,
    notes,
    master: master?.id || "",
    previous: version?.id || "",
  });
  const { local, remote, status } = useJobs(tab.id, (e) => N(e.message));
  const importing =
    local.isPending && local.variables?.label === tr("Importing image");
  const opening =
    local.isPending && local.variables?.label === tr("Opening example");
  const busy = !!status || loading;
  const saving = local.isPending && local.variables?.label === tr("Saving version");
  const progress = status || tr("Loading image");
  const stateLabel = notice
    ? tr("Check")
    : ready.spin
      ? tr("8 views")
      : ready.sprite
        ? tr("Ready")
        : ready.drawing
          ? tr("Review")
          : ready.concept
            ? tr("Concept")
            : "";
  useEffect(() => {
    report(stateLabel);
  }, [stateLabel]);
  function run(
    fn: () => Promise<void>,
    label = tr("Preparing image"),
    billable = false,
  ) {
    if (busy) return;
    M("");
    go(false);
    N("");
    if (innerWidth < 960) R(false);
    (billable ? remote : local).mutate({ task: fn, label });
  }
  function select(i: number) {
    go(false);
    I((i + 8) % 8);
  }
  function resetView() {
    select(0);
    Z(0);
    N("");
    setAdvanced(false);
    if (innerWidth < 960) {
      L(false);
      R(false);
    }
  }
  function visit(next: Step) {
    if (busy || !ready[next]) return;
    resetView();
    send({ type: "visit", step: next });
  }
  function open(v: Version) {
    resetView();
    setTool("");
    setProposal(undefined);
    setSpin(false);
    write("");
    send({ type: "open", version: v });
  }
  function pick(type: string) {
    M("");
    kind.current = type;
    file.current!.value = "";
    file.current!.accept =
      type === "concept" ? "image/png,image/jpeg" : "image/png";
    file.current!.click();
  }
  function receive(b: Blob) {
    if (b.size > 20971520) throw Error(tr("Choose an image up to 20 MB."));
    if (!["image/png", "image/jpeg"].includes(b.type))
      throw Error(tr("Choose a PNG or JPEG."));
  }
  function concept(b: File) {
    try {
      receive(b);
      setIncoming(b);
      M("destination");
    } catch (e) {
      N((e as Error).message);
    }
  }
  async function candidate(b: Blob, params = parameters) {
    receive(b);
    if (params.get("view") === "master") {
      if (b.type !== "image/png")
        throw Error(tr("Use a transparent PNG for the drawing."));
      const bitmap = await createImageBitmap(b).catch(() => {
        throw Error(tr("Could not open this PNG. Try another image."));
      });
      bitmap.close();
      resetView();
      send({
        type: "review",
        drawing: b,
        source,
        parent: master?.id ?? parent,
      });
      return;
    }
    const v = await request<Version>("turn/assemble?" + params, b);
    send({ type: "spin", sheet: v });
    setAdvanced(false);
    N(
      v.warnings?.length
        ? tr("Check the edges. Some views touch the frame boundary.")
        : "",
    );
  }
  async function generate(params: URLSearchParams) {
    const b = await request<Blob>(
      "turn/generate?" + params,
      params.get("view") === "master" ? source : new Blob([]),
      true,
    );
    await candidate(b, params);
  }
  function approve(confirmed = false) {
    if (spin && configured && !confirmed) {
      M("approveSpin");
      return;
    }
    run(
      async () => {
        if (!source || !draft) return;
        const front = await saveDrawing(source, draft, parent);
        resetView();
        send({ type: "approve", front });
        if (spin) {
          if (confirmed)
            await generate(
              new URLSearchParams({ view: "sheet", master: front.id, notes }),
            );
          else M("spin");
        }
      },
      confirmed ? tr("Generating 8 views") : tr("Saving sprite"),
      confirmed,
    );
  }
  function create() {
    go(false);
    M("pay");
  }
  function demo() {
    run(async () => {
      const [c, m, s] = await Promise.all(
        ["concept", "master", "sheet"].map((n) =>
          request<Blob>("turn/demo/" + n),
        ),
      );
      const a = await saveDrawing(c, m);
      const v = await request<Version>(
        "turn/assemble?view=sheet&master=" + a.id,
        s,
      );
      resetView();
      write("");
      send({ type: "demo", source: c, drawing: m, front: a, sheet: v });
    }, tr("Opening example"));
  }
  function savePixels(png: Blob) {
    if (!version) return;
    const at = index,
      parent = version,
      strip = img.data;
    run(async () => {
      const body = sheet && strip ? await compose(strip, png, at, width) : png;
      const v = await request<Version>(
        "sprites/" + parent.id + "/revise?kind=pixels",
        body,
      );
      localStorage.removeItem(draftKey("pixels:" + parent.id + ":" + at));
      open(v);
      if (sheet) I(at);
    }, tr("Saving version"));
  }
  function enhance(effect: Effect, size: string, notes: string) {
    if (!version) return;
    const id = version.id;
    run(
      async () => {
        const blob = await request<Blob>(
          "sprites/" + id + "/enhance?" + new URLSearchParams({ effect, size, notes }),
          new Blob([]),
          true,
        );
        setProposal({
          blob,
          effect,
          size,
          kind: effect === "none" ? "density" : "effect",
        });
      },
      effect === "none" ? tr("Increasing pixel density") : tr("Applying effect"),
      true,
    );
  }
  function double() {
    if (!frame) return;
    run(async () => {
      setProposal({
        blob: await doubled(frame),
        effect: "none",
        size: "128x192",
        kind: "density",
      });
    }, tr("Doubling pixels"));
  }
  function accept() {
    if (!version || !proposal) return;
    const { blob, kind, effect } = proposal,
      id = version.id;
    run(async () => {
      const v = await request<Version>(
        "sprites/" + id + "/revise?" + new URLSearchParams({ kind, effect }),
        blob,
      );
      open(v);
    }, tr("Saving version"));
  }
  useEffect(() => {
    if (!visible) {
      go(false);
      return;
    }
  }, [visible]);
  const zoomRef = useRef(scale);
  zoomRef.current = scale;
  const observeStage = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const obs = new ResizeObserver(([e]) =>
      resize([e.contentRect.width, e.contentRect.height]),
    );
    obs.observe(el);
    // Same steps as the zoom buttons in the status bar.
    const off = wheelZoom(el, (d) => {
      const z = zoomRef.current;
      Z(d > 0 ? Math.min(16, Math.floor(z) + 1) : Math.max(1, Math.ceil(z) - 1));
    });
    return () => {
      obs.disconnect();
      off();
    };
  }, []);
  useEffect(() => {
    if (!play || !active) return;
    const t = setInterval(() => I((i) => (i + 1) % 8), 440);
    return () => clearInterval(t);
  }, [play, active]);
  const initialized = useRef(false);
  useEffect(() => {
    if (!initialized.current && versions.data) {
      initialized.current = true;
      if (tab.version) open(tab.version);
      else if (!source && !draft && !output && list.length) open(list[0]);
    }
  }, [versions.data]);
  useEffect(() => {
    if (animating || tiling || !visible || !active || busy || modal || editing) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element).closest("input,textarea,button")) return;
      if (e.key === "ArrowRight") select(index + 1);
      if (e.key === "ArrowLeft") select(index - 1);
      if (e.key === " ") {
        e.preventDefault();
        go((p) => !p);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [index, active, busy, modal, visible, animating, tiling, editing]);
  // Keep unsaved pixel edits mounted while another tab is shown.
  if (!visible && !animating && !tool && !tilesOpened.current) return null;
  const error =
    notice ||
    [loadError, options.error, versions.error, frames.error, img.error].find(
      Boolean,
    )?.message;
  const preview = reviewing ? draftUrl : starting ? sourceUrl : undefined;
  const next: Step | undefined =
    starting && ready.drawing
      ? "drawing"
      : reviewing && ready.sprite
        ? "sprite"
        : completed && ready.spin
          ? "spin"
          : undefined;
  const nextLabel = {
    drawing: tr("View drawing"),
    sprite: tr("View sprite"),
    spin: tr("View turn"),
    concept: tr("View concept"),
  };
  const createLabel =
    target === "master"
      ? tr("Generate drawing")
      : target === "sheet"
        ? tr("Create 8 views")
        : tr("Redo") + " " + subject;
  const importLabel =
    target === "master"
      ? tr("Import drawing")
      : target === "sheet"
        ? tr("Import 8 views")
        : tr("Replace view");
  const guide = starting
    ? next
      ? tr("Original concept")
      : tr("Create a drawing from this image.")
    : reviewing
      ? master
        ? tr("Approved drawing")
        : tr("Review the drawing before creating the sprite.")
      : active
        ? tr("Use the arrow keys to change direction.")
        : master
          ? tr("Sprite ready to export.")
          : tr("Saved image");
  const canGenerate = target === "master" ? !!source : !!master;
  const actions = (
    <>
      <Btn
        className="blue"
        disabled={busy || !configured}
        aria-busy={remote.isPending}
        onClick={create}
      >
        {remote.isPending && <Spinner />}
        {remote.isPending ? progress : createLabel}
      </Btn>
      {!configured && (
        <small role="status">
          {tr("Configure an image API key in .env and restart Studio.")}
        </small>
      )}
      <Btn
        className="soft"
        disabled={busy}
        aria-busy={importing}
        onClick={() => pick("art")}
      >
        {importing ? <Spinner /> : <Upload />}
        {importing ? progress : importLabel}
      </Btn>
    </>
  );

  // Tiles is always the first child so React keeps it mounted across views.
  const tiles = tilesOpened.current ? (
    <div className="studio" style={{ display: visible && tiling ? undefined : "none" }}>
      <Tiles
        concept={source}
        configured={configured}
        tabId={tab.id}
        visible={visible && tiling}
        close={() => tile(false)}
      />
    </div>
  ) : null;
  if (tiling) return <>{tiles}</>;
  if (!visible && !animating && !tool) return <>{tiles}</>;
  if (animating && version)
    return (
      <>
      {tiles}
      <div className="studio" style={{ display: visible ? undefined : "none" }}>
        <Animation
          source={version.id}
          initialIndex={sheet ? index : 0}
          views={frames.data?.frames ?? []}
          configured={configured}
          tabId={tab.id}
          visible={visible}
          cell={[width, height]}
          close={() => animate(false)}
        />
      </div>
      </>
    );
  return (
    <>
    {tiles}
    <div
      className="studio"
      style={{ display: visible ? undefined : "none" }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!modal && !editing && e.dataTransfer.files[0]) {
          const b = e.dataTransfer.files[0];
          concept(b);
        }
      }}
    >
      <input
        hidden
        ref={file}
        type="file"
        onChange={(e) => {
          const b = e.target.files?.[0];
          if (!b) return;
          if (kind.current === "concept") concept(b);
          else run(() => candidate(b), tr("Importing image"));
        }}
      />
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="brand flex items-center gap-2">
            <Logo />
            <strong>
              oh-my-<span>sprite</span>
            </strong>
          </div>
          <Btn
            data-tip={tr("Show versions")}
            aria-label={tr("Show versions")}
            aria-pressed={left}
            onClick={() => {
              L(!left);
              if (innerWidth < 960) R(false);
            }}
          >
            <PanelLeft />
          </Btn>
          <Btn
            className="soft"
            aria-label={tr("New concept")}
            onClick={() => pick("concept")}
          >
            <Plus />
            <span className="hidden sm:inline">{tr("New concept")}</span>
          </Btn>
        </div>
        <div className="flex gap-2 items-center">
          <Btn
            aria-label={tr("Settings")}
            data-tip={tr("Settings")}
            onClick={() => M("prefs")}
          >
            <Settings2 />
            {project && project.id !== "default" && <span className="hidden md:block truncate max-w-28">{project.name}</span>}
          </Btn>
          <Btn
            aria-label={tr("Show adjustments")}
            data-tip={tr("Show adjustments")}
            aria-pressed={right}
            onClick={() => {
              R(!right);
              if (innerWidth < 960) L(false);
            }}
          >
            <PanelRight />
          </Btn>
          <Btn
            className="soft"
            aria-label={tr("Tiles")}
            data-tip={tr("Generate tilesets and paint tilemaps from a concept")}
            disabled={busy || editing}
            onClick={() => {
              go(false);
              tile(true);
            }}
          >
            <LayoutGrid /> <span className="hidden sm:inline">{tr("Tiles")}</span>
          </Btn>
          {version && animatable(version) && (
              <Btn
                className="soft"
                data-tip={tr("Open the animation editor for this view")}
                disabled={busy || !frame || editing}
                onClick={() => {
                  go(false);
                  animate(true);
                }}
              >
                <Play /> {tr("Animate")}{" "}
              </Btn>
            )}
          <Btn
            className={frame ? "blue" : "soft"}
            disabled={!frame || busy || editing}
            onClick={() => {
              go(false);
              M("export");
            }}
          >
            <Download />
            {tr("Export")} <ChevronDown size={13} />
          </Btn>
        </div>
      </header>
      <div className="body flex min-h-0 flex-1">
        <AnimatePresence initial={false}>
          {left && (
            <motion.aside
              key="library"
              className="library"
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 226, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
            >
              <div className="pane">
                <div className="groupTitle">
                  {tr("Reference")}{" "}
                  <Btn
                    aria-label={tr("Import reference")}
                    onClick={() => pick("concept")}
                  >
                    <Plus />
                  </Btn>
                </div>
                <Btn
                  className="ref"
                  disabled={busy}
                  onClick={() => (source ? M("source") : pick("concept"))}
                >
                  {sourceUrl ? (
                    <img src={sourceUrl} alt={tr("Reference art")} />
                  ) : (
                    <>
                      <ImagePlus />
                      {tr("Import image")}{" "}
                    </>
                  )}
                </Btn>
                {name && <p className="truncate my-2 text-xs">{name}</p>}
                {!tab.id && options.data?.demo && (
                  <Btn
                    className="demo"
                    disabled={busy}
                    aria-busy={opening}
                    onClick={demo}
                  >
                    {opening ? <Spinner /> : <Images />}
                    {opening ? progress : tr("Open example")}{" "}
                  </Btn>
                )}
                <div className="groupTitle mt-4">
                  {tr("Versions")}{" "}
                  <Btn
                    data-tip={tr("Refresh")}
                    aria-label={tr("Refresh versions")}
                    disabled={versions.isFetching}
                    aria-busy={versions.isFetching}
                    onClick={() => versions.refetch()}
                  >
                    {versions.isFetching ? (
                      <Spinner />
                    ) : (
                      <RefreshCw size={14} />
                    )}
                  </Btn>
                </div>
                {!list.length && <p>{tr("Your sprites will appear here.")}</p>}
                {list.map((v) => (
                  <Btn
                    key={v.id}
                    className={clsx(
                      "version",
                      v.id === output?.id && "current",
                    )}
                    onClick={() => browse(v)}
                  >
                    <Thumb v={v} />
                    <span className="truncate">
                      {title(v)} · {v.id.slice(0, 6)}
                      {v.parent_id && (
                        <small>
                          {tr("From")} {v.parent_id.slice(0, 6)}
                        </small>
                      )}
                      <small>
                        {new Date(
                          v.created.replace(" ", "T") + "Z",
                        ).toLocaleString(i18n.language, {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </small>
                    </span>
                  </Btn>
                ))}
                {list.length === limit && (
                  <Btn onClick={() => setLimit(limit + 50)}>
                    {tr("Show more versions")}{" "}
                  </Btn>
                )}
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
        <main className="flex flex-col flex-1 min-w-0 min-h-0">
          <div className="bar flex items-center justify-between">
            <Process step={step} ready={ready} busy={busy} visit={visit} />
            <div className="flex gap-1">
              {[Grid2X2, Sun, Contrast].map((Icon, i) => (
                <Btn
                  aria-label={
                    [
                      tr("Checkerboard"),
                      tr("Light background"),
                      tr("Dark background"),
                    ][i]
                  }
                  key={i}
                  aria-pressed={bg === i}
                  onClick={() => B(i)}
                >
                  <Icon />
                </Btn>
              ))}
            </div>
          </div>
          {tool === "pixels" && frame && version ? (
            <PixelEditor
              key={version.id + ":" + index}
              draftId={draftKey("pixels:" + version.id + ":" + index)}
              src={frame}
              width={width}
              height={height}
              limit={version.colors ?? 32}
              label={sheet ? angles()[index] : title(version)}
              saving={saving}
              visible={visible}
              onSave={savePixels}
              onCancel={() => setTool("")}
            />
          ) : proposal && frame ? (
            <Review
              before={frame}
              after={proposal.blob}
              busy={busy}
              saving={saving}
              title={
                proposal.kind === "effect"
                  ? tr("Review the effect: {{effect}}", {
                      effect: effectLabels()[proposal.effect],
                    }) +
                    (proposal.size !== width + "x" + height
                      ? " · " + pretty(proposal.size)
                      : "")
                  : tr("Review the new pixel density: {{size}}", {
                      size: pretty(proposal.size),
                    })
              }
              onAccept={accept}
              onReject={() => setProposal(undefined)}
            />
          ) : (
          <>
          <div
            className={clsx("stage", ["checks", "paper", "night"][bg])}
            ref={observeStage}
          >
            <div className="ruler topRule" />
            <div className="ruler sideRule" />
            <div className="scroll" aria-busy={busy}>
              <div className="bed">
                {preview ? (
                  <img
                    className="preview"
                    src={preview}
                    alt={
                      reviewing
                        ? tr("Drawing under review")
                        : tr("Original concept")
                    }
                    style={{ maxHeight: area[1] - 52, maxWidth: area[0] - 40 }}
                  />
                ) : frame ? (
                  <motion.div
                    key={version?.id}
                    className="art"
                    initial={{ scale: 0.96, opacity: 0 }}
                    animate={{
                      scale: 1,
                      opacity: 1,
                      width: width * scale,
                      height: height * scale,
                    }}
                  >
                    <img className="pix" src={frame} alt={angles()[index]} />
                  </motion.div>
                ) : (
                  !version &&
                  !source &&
                  !drawing &&
                  !busy && (
                    <div className="empty">
                      <ImagePlus size={32} />
                      <h2>{tr("Start with an image")}</h2>
                      <p>{tr("Drop an image here to create a sprite or tilemap.")}</p>
                      <Btn className="blue" onClick={() => pick("concept")}>
                        {tr("Choose image")}{" "}
                      </Btn>
                      {options.data?.demo && (
                        <Btn className="soft" disabled={busy} onClick={demo}>
                          {tr("Try example")}{" "}
                        </Btn>
                      )}
                    </div>
                  )
                )}
              </div>
            </div>
            {busy && <Progress label={progress} />}
            {error && (
              <div className="error" role="alert">
                {error}
                <Btn aria-label={tr("Close")} onClick={() => N("")}>
                  <X />
                </Btn>
              </div>
            )}
          </div>
          {(source || drawing || version) && !active && (
            <div className="nextAction">
              {!next && (starting || draft) ? (
                <div className="destination">
                  <Segment
                    values={[tr("Front only"), tr("8 directions")]}
                    value={Number(spin)}
                    onChange={(i) => {
                      if (!busy) setSpin(!!i);
                    }}
                  />
                  <p>
                    {spin
                      ? tr(
                          "Start with the front. Approve it to create all 8 views.",
                        )
                      : guide}
                  </p>
                </div>
              ) : (
                <p role="status">{guide}</p>
              )}
              <div className="choices">
                {next ? (
                  <Btn
                    className="soft"
                    disabled={busy}
                    onClick={() => visit(next)}
                  >
                    {nextLabel[next]}
                    <ChevronRight />
                  </Btn>
                ) : draft ? (
                  <>
                    <Btn
                      className="soft"
                      disabled={busy}
                      onClick={() => pick("art")}
                    >
                      {tr("Replace drawing")}{" "}
                    </Btn>
                    <Btn
                      className="blue"
                      disabled={busy}
                      aria-busy={busy}
                      onClick={() => approve()}
                    >
                      {busy ? <Spinner /> : <Check />}
                      {busy
                        ? progress
                        : spin
                          ? configured
                            ? tr("Approve and generate 8 views")
                            : tr("Approve and assemble turn")
                          : tr("Approve and create sprite")}
                    </Btn>
                  </>
                ) : starting && source ? (
                  actions
                ) : completed && master ? (
                  <Btn
                    className="soft"
                    disabled={busy}
                    onClick={() => M("spin")}
                  >
                    {busy ? <Spinner /> : <RotateCw />}
                    {busy
                      ? progress
                      : spin
                        ? tr("Create 8 views")
                        : tr("Add 360° turn")}
                  </Btn>
                ) : null}
              </div>
            </div>
          )}
          <div className="status flex justify-between items-center">
            <small>
              {version
                ? width + " × " + height + " px"
                : draft
                  ? tr("Drawing under review")
                  : reviewing
                    ? tr("Approved drawing")
                    : tr("Reference image")}
            </small>
            {frame && (
              <div className="flex items-center gap-1">
                <Btn
                  aria-label={tr("Zoom out")}
                  onClick={() => Z(Math.max(1, Math.ceil(scale) - 1))}
                >
                  <Minus />
                </Btn>
                <span>{Math.round(scale * 100)}%</span>
                <Btn
                  aria-label={tr("Zoom in")}
                  onClick={() => Z(Math.min(16, Math.floor(scale) + 1))}
                >
                  <Plus />
                </Btn>
                <Btn
                  data-tip={tr("Fit to screen")}
                  aria-label={tr("Fit to screen")}
                  onClick={() => Z(0)}
                >
                  <Maximize />
                </Btn>
              </div>
            )}
          </div>
          {active && (
            <section className="timeline">
              <div className="flex items-center justify-between mb-2">
                <h2>
                  {tr("Directions ·")} {angles()[index]}
                </h2>
                <div className="flex items-center gap-1">
                  <Btn
                    disabled={busy}
                    aria-label={tr("Previous")}
                    onClick={() => select(index - 1)}
                  >
                    <ChevronLeft />
                  </Btn>
                  <Btn
                    className="soft"
                    disabled={busy}
                    aria-label={play ? tr("Pause") : tr("Play")}
                    onClick={() => go(!play)}
                  >
                    {play ? <Pause /> : <Play />}
                  </Btn>
                  <Btn
                    disabled={busy}
                    aria-label={tr("Next")}
                    onClick={() => select(index + 1)}
                  >
                    <ChevronRight />
                  </Btn>
                </div>
                <small>{index + 1} / 8</small>
              </div>
              <div className="film">
                {frames.data?.frames.map((f, i) => (
                  <Btn
                    key={i}
                    disabled={busy}
                    aria-label={angles()[i]}
                    aria-pressed={i === index}
                    onClick={() => select(i)}
                  >
                    {i === index && (
                      <motion.span layoutId="frame" className="focus" />
                    )}
                    <img src={f} className="pix" alt="" />
                    <small>{labels()[i]}</small>
                  </Btn>
                ))}
              </div>
            </section>
          )}
          </>
          )}
        </main>
        <AnimatePresence initial={false}>
          {right && (
            <motion.aside
              className="inspect"
              key="inspector"
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 268, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
            >
              <div className="pane">
                <div className="groupTitle">
                  {active
                    ? tr("360° turn")
                    : completed
                      ? tr("Final sprite")
                      : reviewing
                        ? tr("Review drawing")
                        : tr("Create drawing")}
                </div>
                <p>
                  {active
                    ? tr("8 views of {{size}} px", { size: width + " × " + height })
                    : completed
                      ? width + " × " + height + tr("px · PNG")
                      : reviewing
                        ? tr("Return to the concept to compare both images.")
                        : tr("Import art and choose the details to preserve.")}
                </p>
                {canGenerate &&
                  (!completed || ready.spin) &&
                  (!starting || ready.drawing) && (
                    <Btn
                      className="soft mt-4"
                      aria-expanded={advanced}
                      disabled={busy}
                      onClick={() => setAdvanced(!advanced)}
                    >
                      <RotateCw />
                      {active
                        ? index
                          ? tr("Edit this view")
                          : tr("Redo turn")
                        : completed
                          ? tr("Redo turn")
                          : tr("New drawing")}
                      <ChevronDown />
                    </Btn>
                  )}
                {(advanced || (starting && !ready.drawing)) && (
                  <label className="block mt-4">
                    {tr("Details")}{" "}
                    <span className="muted">{tr("· optional")}</span>
                    <textarea
                      disabled={busy}
                      value={notes}
                      maxLength={800}
                      onChange={(e) => write(e.target.value)}
                      placeholder={tr(
                        "Example: keep the gold glove on the right arm",
                      )}
                      rows={3}
                    />
                  </label>
                )}
                {advanced && canGenerate && (
                  <div className="grid gap-2 mt-3">{actions}</div>
                )}
                {reviewing && (
                  <p className="mt-4">
                    {master
                      ? tr("The original drawing stays saved.")
                      : tr(
                          "Approval saves the concept and drawing on this computer.",
                        )}
                  </p>
                )}

                {version && (completed || active) && !tool && (
                  <div className="mt-6 edit-tools">
                    <div className="groupTitle">{tr("Edit sprite")}</div>
                    <Btn
                      className="soft w-full"
                      disabled={busy || !frame || !!proposal || (sheet && index === 0)}
                      data-tip={tr("Draw, erase and fill pixels. Saves a new version.")}
                      onClick={() => {
                        go(false);
                        setTool("pixels");
                        if (innerWidth < 960) R(false);
                      }}
                    >
                      <Brush />
                      {sheet ? tr("Edit this view") : tr("Pixel editor")}
                    </Btn>
                    {sheet && index === 0 && (
                      <small className="block mt-2">
                        {tr(
                          "The approved front is locked in the turn. Open the front sprite to edit it.",
                        )}
                      </small>
                    )}
                    {!sheet && animatable(version) && (
                      <Enhance
                        id={version.id}
                        width={width}
                        height={height}
                        configured={configured}
                        busy={busy || !!proposal}
                        generating={remote.isPending}
                        progress={progress}
                        onGenerate={enhance}
                        onDouble={double}
                      />
                    )}
                  </div>
                )}
                {frames.data && (
                  <div className="mt-6">
                    <div className="groupTitle">{tr("Colors")}</div>
                    <div className="palette">
                      {frames.data.colors.map((hex) => (
                        <Btn
                          key={hex}
                          style={{ background: hex }}
                          data-tip={hex}
                          aria-label={tr("Copy") + " " + hex}
                          onClick={async () => {
                            await navigator.clipboard.writeText(hex);
                            N(tr("Color copied:") + " " + hex);
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {modal && (
          <Dialog
            key={modal}
            close={() => {
              setIncoming(undefined);
              M("");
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
                        M("");
                        setIncoming(undefined);
                        add(incoming, destination);
                      }}
                    >
                      {sprite ? <Brush /> : <LayoutGrid />}
                      <span>
                        <b>{label}</b>
                        <small>{sprite
                          ? tr("Draw a character and animate it.")
                          : tr("Use the image as a reference for terrain tiles and paint a map.")}</small>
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
                {!configured && (
                  <p>
                    {tr(
                      "Configure an image API key in .env and restart Studio.",
                    )}
                  </p>
                )}
                <Btn className="blue w-full" onClick={() => M("")}>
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
                      input:
                        target !== "master"
                          ? tr("the approved drawing")
                          : tr("the reference"),
                      subject,
                    },
                  )}{" "}
                  {spin &&
                    target === "master" &&
                    tr(
                      "The turn requires a second paid image, confirmed after review.",
                    )}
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
                <Btn
                  className="soft w-full mt-4"
                  onClick={() => pick("concept")}
                >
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
                    M("");
                  }}
                >
                  {tr("Current image ·")} {width} × {height}
                </Btn>
                {active && (
                  <Btn
                    className="blue"
                    onClick={() => {
                      download(stripUrl, "sprite-360.png");
                      M("");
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
    </div>
    </>
  );
}
