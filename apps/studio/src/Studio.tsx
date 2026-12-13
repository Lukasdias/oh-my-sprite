import { Workspace, useJobs, Progress, type EditorProps } from "./Workspace";
import { Process } from "./Process";
import { useWorkflow, saveDrawing, type Step } from "./workflow";
import { imageQuery, frameQuery, historyQuery, optionsQuery } from "./queries";
import { useEffect, useState, useRef, type ReactNode } from "react";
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
  Copy,
  X,
  RotateCw,
  PanelLeft,
  PanelRight,
  ImagePlus,
  RefreshCw,
} from "lucide-react";
import {
  auth,
  angles,
  labels,
  codes,
  request,
  download,
  isSheet,
  title,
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
      onCancel={close}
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
          <Btn aria-label="Fechar" onClick={close}>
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
  return <Workspace Editor={Editor} />;
}
function Editor({
  tab,
  visible,
  add,
  browse,
  report,
  provider,
  choose,
}: EditorProps) {
  const [spin, setSpin] = useState(false);
  const [modal, M] = useState(""),
    [notice, N] = useState(""),
    [notes, write] = useState(""),
    [prompt, P] = useState("");
  const {
    step,
    source,
    drawing,
    master,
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
  const stage = useRef<HTMLDivElement>(null),
    file = useRef<HTMLInputElement>(null),
    kind = useRef("concept");
  const options = useQuery(optionsQuery);
  const versions = useQuery(historyQuery);
  const paid = provider ?? Number(!!options.data?.provider);
  const list = versions.data?.visible ?? [];
  const sheet = !!version && isSheet(version);

  const img = useQuery(imageQuery(version?.id));
  const frames = useQuery(frameQuery(version?.id, img.data, sheet ? 8 : 1));
  const sourceUrl = useUrl(source),
    draftUrl = useUrl(drawing),
    stripUrl = useUrl(img.data);
  const frame = frames.data?.frames[index];
  const width = sheet ? 64 : version?.width || 64,
    height = version?.height || 96;
  const fit = Math.min((area[0] - 68) / width, (area[1] - 56) / height);
  const scale =
    zoom || (fit < 1 ? Math.max(0.1, fit) : Math.min(8, Math.floor(fit)));
  const target =
    starting || reviewing ? "master" : active && index ? codes[index] : "sheet";
  const subject =
    target === "master"
      ? "sprite"
      : target === "sheet"
        ? "8 vistas"
        : angles[index].toLowerCase();
  const parameters = new URLSearchParams({
    view: target,
    notes,
    master: master?.id || "",
    previous: version?.id || "",
  });
  const { local, remote, status } = useJobs(tab.id, (e) => N(e.message));
  const busy = !!status || loading;
  const progress = status || "Carregando imagem";
  const stateLabel = notice
    ? "Verificar"
    : ready.spin
      ? "8 vistas"
      : ready.sprite
        ? "Pronto"
        : ready.drawing
          ? "Revisar"
          : ready.concept
            ? "Conceito"
            : "";
  useEffect(() => {
    report(stateLabel);
  }, [stateLabel]);
  function run(
    fn: () => Promise<void>,
    label = "Preparando imagem",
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
    if (b.size > 20971520) throw Error("Escolha uma imagem de até 20 MB.");
    if (!["image/png", "image/jpeg"].includes(b.type))
      throw Error("Escolha um PNG ou JPEG.");
  }
  function concept(b: File) {
    try {
      receive(b);
      M("");
      add(b);
    } catch (e) {
      N((e as Error).message);
    }
  }
  async function candidate(b: Blob, params = parameters) {
    receive(b);
    if (params.get("view") === "master") {
      if (b.type !== "image/png")
        throw Error("Use um PNG transparente para o desenho.");
      const bitmap = await createImageBitmap(b).catch(() => {
        throw Error("Não foi possível abrir o PNG. Tente outra imagem.");
      });
      bitmap.close();
      resetView();
      send({ type: "review", drawing: b, source });
      return;
    }
    const v = await request<Version>("turn/assemble?" + params, b);
    send({ type: "spin", sheet: v });
    setAdvanced(false);
    N(
      v.warnings?.length
        ? "Confira as bordas das vistas. Algumas encostam no limite do quadro."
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
    if (spin && paid && !confirmed) {
      M("approveSpin");
      return;
    }
    run(
      async () => {
        if (!source || !draft) return;
        const front = await saveDrawing(source, draft);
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
      confirmed ? "Gerando 8 vistas" : "Salvando sprite",
      confirmed,
    );
  }
  function create() {
    go(false);
    if (paid) {
      M("pay");
      return;
    }
    run(async () => {
      const r = await request<{ prompt: string }>("turn/prompt?" + parameters);
      P(r.prompt);
      M("prompt");
    });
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
    });
  }
  useEffect(() => {
    if (!visible) {
      go(false);
      return;
    }
    auth();
    const el = stage.current!;
    const obs = new ResizeObserver(([e]) =>
      resize([e.contentRect.width, e.contentRect.height]),
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visible]);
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
    if (!visible || !active || busy || modal) return;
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
  }, [index, active, busy, modal, visible]);
  if (!visible) return null;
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
    drawing: "Ver desenho",
    sprite: "Ver sprite",
    spin: "Ver giro",
    concept: "Ver conceito",
  };
  const createLabel =
    target === "master"
      ? "Gerar desenho"
      : target === "sheet"
        ? "Criar 8 vistas"
        : "Refazer " + subject;
  const importLabel =
    target === "master"
      ? "Importar desenho"
      : target === "sheet"
        ? "Importar 8 vistas"
        : "Substituir vista";
  const guide = starting
    ? next
      ? "Conceito original"
      : paid
        ? "Crie um desenho a partir desta imagem."
        : "Peça um desenho ao seu agente ou importe um PNG."
    : reviewing
      ? master
        ? "Desenho aprovado"
        : "Confira o desenho antes de criar o sprite."
      : active
        ? "Use as setas para mudar a direção."
        : master
          ? "Sprite pronto para exportar."
          : "Imagem salva";
  const canGenerate = target === "master" ? !!source : !!master;
  const actions = (
    <>
      <Btn className={paid ? "blue" : "soft"} disabled={busy} onClick={create}>
        {busy ? progress : paid ? createLabel : "Copiar instruções"}
      </Btn>
      <Btn
        className={paid ? "soft" : "blue"}
        disabled={busy}
        onClick={() => pick("art")}
      >
        <Upload />
        {importLabel}
      </Btn>
    </>
  );
  return (
    <div
      className="studio"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!modal && e.dataTransfer.files[0]) {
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
          else run(() => candidate(b));
        }}
      />
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="brand flex items-center gap-2">
            <svg viewBox="0 0 16 16" width="26" height="26" aria-hidden>
              <path
                fill="#ff925b"
                d="M3 1h2v2h6V1h2v3h2v8h-2v2h-3v-2H6v2H3v-2H1V4h2z"
              />
              <path fill="#17191d" d="M4 6h2v3H4zm6 0h2v3h-2z" />
            </svg>
            <strong>oh-my-sprite</strong>
          </div>
          <Btn
            title="Mostrar versões"
            aria-label="Mostrar versões"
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
            aria-label="Novo sprite"
            onClick={() => pick("concept")}
          >
            <Plus />
            <span className="hidden sm:inline">Novo sprite</span>
          </Btn>
        </div>
        <div className="flex gap-2 items-center">
          <Btn
            aria-label="Configurações"
            title="Configurações"
            onClick={() => M("prefs")}
          >
            <Settings2 />
          </Btn>
          <Btn
            aria-label="Mostrar ajustes"
            title="Mostrar ajustes"
            aria-pressed={right}
            onClick={() => {
              R(!right);
              if (innerWidth < 960) L(false);
            }}
          >
            <PanelRight />
          </Btn>
          <Btn
            className={frame ? "blue" : "soft"}
            disabled={!frame || busy}
            onClick={() => {
              go(false);
              M("export");
            }}
          >
            <Download />
            Exportar
            <ChevronDown size={13} />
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
                  Referência
                  <Btn
                    aria-label="Importar referência"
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
                    <img src={sourceUrl} alt="Arte de referência" />
                  ) : (
                    <>
                      <ImagePlus />
                      Importar imagem
                    </>
                  )}
                </Btn>
                {name && <p className="truncate my-2 text-xs">{name}</p>}
                {!tab.id && options.data?.demo && (
                  <Btn className="demo" disabled={busy} onClick={demo}>
                    <Images />
                    Abrir exemplo
                  </Btn>
                )}
                <div className="groupTitle mt-4">
                  Versões
                  <Btn
                    title="Atualizar"
                    aria-label="Atualizar versões"
                    onClick={() => versions.refetch()}
                  >
                    <RefreshCw size={14} />
                  </Btn>
                </div>
                {!list.length && <p>Seus sprites aparecerão aqui.</p>}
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
                      {title(v)}
                      <small>
                        {new Date(
                          v.created.replace(" ", "T") + "Z",
                        ).toLocaleString("pt-BR", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </small>
                    </span>
                  </Btn>
                ))}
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
                    ["Quadriculado", "Fundo claro", "Fundo escuro"][i]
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
          <div
            className={clsx("stage", ["checks", "paper", "night"][bg])}
            ref={stage}
          >
            <div className="ruler topRule" />
            <div className="ruler sideRule" />
            <div className="scroll" aria-busy={busy}>
              <div className="bed">
                {preview ? (
                  <img
                    className="preview"
                    src={preview}
                    alt={reviewing ? "Desenho em revisão" : "Conceito original"}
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
                    <img className="pix" src={frame} alt={angles[index]} />
                  </motion.div>
                ) : (
                  !version &&
                  !source &&
                  !drawing &&
                  !busy && (
                    <div className="empty">
                      <ImagePlus size={32} />
                      <h2>Comece com uma imagem</h2>
                      <p>Arraste seu personagem para cá</p>
                      <Btn className="blue" onClick={() => pick("concept")}>
                        Escolher imagem
                      </Btn>
                      {options.data?.demo && (
                        <Btn className="soft" disabled={busy} onClick={demo}>
                          Testar com exemplo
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
                <Btn onClick={() => N("")}>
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
                    values={["Só frente", "8 direções"]}
                    value={Number(spin)}
                    onChange={(i) => {
                      if (!busy) setSpin(!!i);
                    }}
                  />
                  <p>
                    {spin
                      ? "Primeiro a frente. Depois da aprovação, as 8 vistas."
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
                      Trocar desenho
                    </Btn>
                    <Btn
                      className="blue"
                      disabled={busy}
                      onClick={() => approve()}
                    >
                      <Check />
                      {busy
                        ? progress
                        : spin
                          ? paid
                            ? "Aprovar e gerar 8 vistas"
                            : "Aprovar e montar giro"
                          : "Aprovar e criar sprite"}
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
                    <RotateCw />
                    {busy
                      ? progress
                      : spin
                        ? "Criar 8 vistas"
                        : "Adicionar giro 360°"}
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
                  ? "Desenho em revisão"
                  : reviewing
                    ? "Desenho aprovado"
                    : "Imagem de referência"}
            </small>
            {frame && (
              <div className="flex items-center gap-1">
                <Btn
                  aria-label="Diminuir"
                  onClick={() => Z(Math.max(1, Math.ceil(scale) - 1))}
                >
                  <Minus />
                </Btn>
                <span>{Math.round(scale * 100)}%</span>
                <Btn
                  aria-label="Aumentar"
                  onClick={() => Z(Math.min(16, Math.floor(scale) + 1))}
                >
                  <Plus />
                </Btn>
                <Btn
                  title="Ajustar à tela"
                  aria-label="Ajustar à tela"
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
                <h2>Direções · {angles[index]}</h2>
                <div className="flex items-center gap-1">
                  <Btn
                    disabled={busy}
                    aria-label="Anterior"
                    onClick={() => select(index - 1)}
                  >
                    <ChevronLeft />
                  </Btn>
                  <Btn
                    className="soft"
                    disabled={busy}
                    aria-label={play ? "Pausar" : "Reproduzir"}
                    onClick={() => go(!play)}
                  >
                    {play ? <Pause /> : <Play />}
                  </Btn>
                  <Btn
                    disabled={busy}
                    aria-label="Próxima"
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
                    aria-label={angles[i]}
                    aria-pressed={i === index}
                    onClick={() => select(i)}
                  >
                    {i === index && (
                      <motion.span layoutId="frame" className="focus" />
                    )}
                    <img src={f} className="pix" alt="" />
                    <small>{labels[i]}</small>
                  </Btn>
                ))}
              </div>
            </section>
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
                    ? "Giro 360°"
                    : completed
                      ? "Sprite final"
                      : reviewing
                        ? "Revisar desenho"
                        : "Criar desenho"}
                </div>
                <p>
                  {active
                    ? "8 vistas de 64 × 96 px"
                    : completed
                      ? width + " × " + height + " px · PNG"
                      : reviewing
                        ? "Volte ao conceito para comparar as duas imagens."
                        : "Importe a arte e escolha os detalhes que deseja manter."}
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
                          ? "Alterar esta vista"
                          : "Refazer giro"
                        : completed
                          ? "Refazer giro"
                          : "Novo desenho"}
                      <ChevronDown />
                    </Btn>
                  )}
                {(advanced || (starting && !ready.drawing)) && (
                  <label className="block mt-4">
                    Detalhes <span className="muted">· opcional</span>
                    <textarea
                      disabled={busy}
                      value={notes}
                      maxLength={800}
                      onChange={(e) => write(e.target.value)}
                      placeholder="Ex.: manter a luva dourada no braço direito"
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
                      ? "O desenho original permanece salvo."
                      : "Ao aprovar, o conceito e o desenho serão salvos neste computador."}
                  </p>
                )}

                {frames.data && (
                  <div className="mt-6">
                    <div className="groupTitle">Cores</div>
                    <div className="palette">
                      {frames.data.colors.map((hex) => (
                        <Btn
                          key={hex}
                          style={{ background: hex }}
                          title={hex}
                          aria-label={"Copiar " + hex}
                          onClick={async () => {
                            await navigator.clipboard.writeText(hex);
                            N("Cor copiada: " + hex);
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}
                <div className="mt-auto pt-5">
                  <Btn className="method" onClick={() => M("prefs")}>
                    <Settings2 />
                    {paid ? "OpenAI · uso pago" : "Agente externo"}
                    <ChevronRight />
                  </Btn>
                  <a href="/convert" className="method">
                    <Images />
                    Conversor de pixels
                    <ChevronRight />
                  </a>
                </div>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {modal && (
          <Dialog
            key={modal}
            close={() => M("")}
            title={
              (
                {
                  spin: "Criar giro 360°",
                  prefs: "Como criar",
                  pay: "Confirmar geração",
                  approveSpin: "Gerar 8 direções",
                  source: "Referência",
                  export: "Exportar PNG",
                  prompt: "Pedido para o agente",
                } as Record<string, string>
              )[modal]
            }
          >
            {modal === "spin" && (
              <>
                <p>
                  Use a frente aprovada para criar as outras direções. Se já
                  tiver as oito vistas, importe um PNG com 4 colunas e 2 linhas.
                </p>
                <div className="grid gap-2">{actions}</div>
              </>
            )}
            {modal === "prefs" && (
              <>
                <Segment
                  values={["Meu agente", "OpenAI API"]}
                  value={paid}
                  onChange={choose}
                />
                <p>
                  {paid
                    ? options.data?.provider
                      ? "O Studio pede sua confirmação antes de cada geração paga. Qualidade baixa para testes."
                      : "Configure a chave da API e reinicie o Studio."
                    : "Copie o pedido, use seu agente de imagem e importe o PNG transparente aqui."}
                </p>
                <Btn className="blue w-full" onClick={() => M("")}>
                  Concluir
                </Btn>
              </>
            )}
            {modal === "approveSpin" && (
              <>
                <p>
                  Salvar a frente e enviá-la com os detalhes para a OpenAI? As 8
                  vistas usam uma imagem paga em qualidade baixa. A frente
                  aprovada fica salva mesmo se o giro falhar.
                </p>
                <Btn
                  className="blue w-full"
                  disabled={!options.data?.provider}
                  onClick={() => approve(true)}
                >
                  Confirmar e gerar
                </Btn>
              </>
            )}
            {modal === "pay" && (
              <>
                <p>
                  Enviar{" "}
                  {target !== "master" ? "o desenho aprovado" : "a referência"}{" "}
                  e os detalhes para a OpenAI e gerar {subject}? A API cobra uma
                  imagem em qualidade baixa, separadamente da assinatura.{" "}
                  {spin &&
                    target === "master" &&
                    "O giro usa uma segunda imagem paga, com confirmação após a revisão."}
                </p>
                <Btn
                  className="blue w-full"
                  disabled={!options.data?.provider}
                  onClick={() =>
                    run(
                      () => generate(parameters),
                      target === "master"
                        ? "Gerando desenho"
                        : "Gerando " + subject,
                      true,
                    )
                  }
                >
                  Confirmar e gerar
                </Btn>
              </>
            )}
            {modal === "source" && (
              <>
                <img
                  src={sourceUrl}
                  className="max-h-96 object-contain mx-auto"
                  alt="Referência"
                />
                <Btn
                  className="soft w-full mt-4"
                  onClick={() => pick("concept")}
                >
                  Trocar imagem
                </Btn>
              </>
            )}
            {modal === "prompt" && (
              <>
                <p>
                  Anexe{" "}
                  {target !== "master" ? "a frente aprovada" : "a referência"}{" "}
                  ao pedido no seu agente e importe o PNG gerado.
                </p>
                <textarea readOnly value={prompt} rows={6} />
                <Btn
                  className="blue w-full mt-3"
                  onClick={async () => {
                    await navigator.clipboard.writeText(prompt);
                    M("");
                  }}
                >
                  <Copy />
                  Copiar pedido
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
                  Imagem atual · {width} × {height}
                </Btn>
                {active && (
                  <Btn
                    className="blue"
                    onClick={() => {
                      download(stripUrl, "sprite-360.png");
                      M("");
                    }}
                  >
                    8 vistas · 512 × 96
                  </Btn>
                )}
              </div>
            )}
          </Dialog>
        )}
      </AnimatePresence>
    </div>
  );
}
