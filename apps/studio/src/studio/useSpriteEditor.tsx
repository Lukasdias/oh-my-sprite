import { Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { angles, codes, projectId, request, type Version } from "../api";
import { useSpriteEdits } from "./useSpriteEdits";
import { tr } from "../i18n";
import { useProjects } from "../Projects";
import { Spinner } from "../Spinner";
import { saveDrawing, useWorkflow, type Step } from "../workflow";
import { useJobs, type EditorProps } from "../Workspace";
import { useSpriteImages } from "./useSpriteImages";
import { useStageZoom } from "./useStageZoom";

import { Btn, useUrl } from "./Controls";

export function useSpriteEditor({ tab, visible, add, browse, report }: EditorProps) {
  const project = useProjects().data?.find((p) => p.id === projectId());
  const [animating, animate] = useState(false);
  const [tiling, tile] = useState(tab.destination === "tilemap");
  const [incoming, setIncoming] = useState<File>();
  const incomingUrl = useUrl(incoming);
  // Once opened, Tiles stays mounted so unsaved maps survive a switch back to sprites.
  const tilesOpened = useRef(false);
  if (tiling) tilesOpened.current = true;
  // Pixel editing and AI candidates replace the stage until saved or dismissed.
  const [spin, setSpin] = useState(false);
  const [modal, setModal] = useState(""),
    [notice, setNotice] = useState(""),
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
  const [index, setIndex] = useState(0);
  const draft = step === "drawing" && !master ? drawing : undefined;
  const reviewing = step === "drawing";
  const starting = step === "concept";
  const completed = step === "sprite";
  const active = step === "spin";
  const [play, go] = useState(false),
    [bg, setBackground] = useState(0),
    [advanced, setAdvanced] = useState(false);
  const [left, setLeft] = useState(innerWidth >= 960),
    [right, setRight] = useState(innerWidth >= 960);

  const file = useRef<HTMLInputElement>(null),
    kind = useRef("concept");
  const {
    options,
    limit,
    setLimit,
    versions,
    configured,
    list,
    sheet,
    img,
    frames,
    sourceUrl,
    draftUrl,
    stripUrl,
    frame,
    width,
    height,
  } = useSpriteImages(version, index, source, drawing);
  const { tool, setTool, proposal, setProposal, savePixels, enhance, double, accept } =
    useSpriteEdits({
      version,
      frame,
      strip: img.data,
      sheet,
      index,
      setIndex,
      run,
      open,
    });
  const editing = !!tool || !!proposal;
  const { scale, area, observeStage, setZoom } = useStageZoom(width, height);
  const target = starting || reviewing ? "master" : active && index ? codes[index] : "sheet";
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
  const { local, remote, status } = useJobs(tab.id, (e) => setNotice(e.message));
  const importing = local.isPending && local.variables?.label === tr("Importing image");
  const opening = local.isPending && local.variables?.label === tr("Opening example");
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
  function run(fn: () => Promise<void>, label = tr("Preparing image"), billable = false) {
    if (busy) return;
    setModal("");
    go(false);
    setNotice("");
    if (innerWidth < 960) setRight(false);
    (billable ? remote : local).mutate({ task: fn, label });
  }
  function select(i: number) {
    go(false);
    setIndex((i + 8) % 8);
  }
  function resetView() {
    select(0);
    setZoom(0);
    setNotice("");
    setAdvanced(false);
    if (innerWidth < 960) {
      setLeft(false);
      setRight(false);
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
    setModal("");
    kind.current = type;
    file.current!.value = "";
    file.current!.accept = type === "concept" ? "image/png,image/jpeg" : "image/png";
    file.current!.click();
  }
  function receive(b: Blob) {
    if (b.size > 20971520) throw Error(tr("Choose an image up to 20 MB."));
    if (!["image/png", "image/jpeg"].includes(b.type)) throw Error(tr("Choose a PNG or JPEG."));
  }
  function concept(b: File) {
    try {
      receive(b);
      setIncoming(b);
      setModal("destination");
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  async function candidate(b: Blob, params = parameters) {
    receive(b);
    if (params.get("view") === "master") {
      if (b.type !== "image/png") throw Error(tr("Use a transparent PNG for the drawing."));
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
    setNotice(
      v.warnings?.length ? tr("Check the edges. Some views touch the frame boundary.") : "",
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
      setModal("approveSpin");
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
            await generate(new URLSearchParams({ view: "sheet", master: front.id, notes }));
          else setModal("spin");
        }
      },
      confirmed ? tr("Generating 8 views") : tr("Saving sprite"),
      confirmed,
    );
  }
  function create() {
    go(false);
    setModal("pay");
  }
  function demo() {
    run(async () => {
      const [c, m, s] = await Promise.all(
        ["concept", "master", "sheet"].map((n) => request<Blob>("turn/demo/" + n)),
      );
      const a = await saveDrawing(c, m);
      const v = await request<Version>("turn/assemble?view=sheet&master=" + a.id, s);
      resetView();
      write("");
      send({ type: "demo", source: c, drawing: m, front: a, sheet: v });
    }, tr("Opening example"));
  }
  useEffect(() => {
    if (!visible) {
      go(false);
      return;
    }
  }, [visible]);
  useEffect(() => {
    if (!play || !active) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % 8), 440);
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

  const error =
    notice ||
    [loadError, options.error, versions.error, frames.error, img.error].find(Boolean)?.message;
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
        <small role="status">{tr("Configure an image API key in .env and restart Studio.")}</small>
      )}
      <Btn className="soft" disabled={busy} aria-busy={importing} onClick={() => pick("art")}>
        {importing ? <Spinner /> : <Upload />}
        {importing ? progress : importLabel}
      </Btn>
    </>
  );

  return {
    editorHeader: {
      left,
      setLeft,
      setRight,
      pick,
      setModal,
      project,
      right,
      busy,
      editing,
      go,
      tile,
      version,
      frame,
      animate,
    },
    versionPanel: {
      left,
      pick,
      busy,
      source,
      setModal,
      sourceUrl,
      name,
      tab,
      options,
      opening,
      demo,
      progress,
      versions,
      list,
      output,
      browse,
      limit,
      setLimit,
    },
    spriteStage: {
      step,
      ready,
      busy,
      visit,
      bg,
      setBackground,
      tool,
      frame,
      version,
      index,
      width,
      height,
      sheet,
      saving,
      visible,
      savePixels,
      setTool,
      proposal,
      accept,
      setProposal,
      observeStage,
      preview,
      reviewing,
      area,
      scale,
      source,
      drawing,
      pick,
      options,
      demo,
      progress,
      error,
      setNotice,
      active,
      next,
      starting,
      draft,
      spin,
      setSpin,
      guide,
      nextLabel,
      approve,
      configured,
      actions,
      completed,
      master,
      setModal,
      setZoom,
      select,
      play,
      go,
      frames,
    },
    inspector: {
      right,
      active,
      completed,
      reviewing,
      width,
      height,
      canGenerate,
      ready,
      starting,
      advanced,
      busy,
      setAdvanced,
      index,
      notes,
      write,
      actions,
      master,
      version,
      tool,
      frame,
      proposal,
      sheet,
      go,
      setTool,
      setRight,
      configured,
      remote,
      progress,
      enhance,
      double,
      frames,
      setNotice,
    },
    editorDialogs: {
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
    },
    tilesOpened,
    visible,
    tiling,
    source,
    configured,
    tab,
    tile,
    animating,
    tool,
    version,
    sheet,
    index,
    frames,
    width,
    height,
    animate,
    modal,
    editing,
    concept,
    file,
    kind,
    run,
    candidate,
  };
}
export type EditorModel = ReturnType<typeof useSpriteEditor>;
