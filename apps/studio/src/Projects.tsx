import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { download, projectId, request, type Job } from "./api";
import { tr } from "./i18n";
import { Spinner } from "./Spinner";

type Project = { id: string; name: string; archived: number };
type Snapshot = { id: string; created: string };

function openProject(id: string) {
  location.assign(id === "default" ? "/" : "/?project=" + encodeURIComponent(id));
}

export function useProjects() {
  return useQuery({
    queryKey: ["projects"],
    queryFn: () => request<Project[]>("projects"),
  });
}

export function Projects() {
  const projects = useProjects();
  const current = projects.data?.find((p) => p.id === projectId());
  const [name, setName] = useState("");
  const backups = useQuery({
    queryKey: ["backups"],
    queryFn: () => request<Snapshot[]>("backups"),
  });
  const jobs = useQuery({
    queryKey: ["generation-history"],
    queryFn: () => request<Job[]>("jobs"),
    refetchInterval: 3000,
  });
  const action = useMutation({
    mutationFn: async (path: string) => {
      if (path.includes("?result=")) {
        const url = URL.createObjectURL(await request<Blob>(path));
        download(url, path.split("/")[1].split("?")[0] + ".png");
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        return;
      }
      const result = await request<{ id: string }>(path, new Blob());
      if (path.startsWith("projects?")) {
        await projects.refetch();
        openProject(result.id);
      } else if (path.startsWith("projects/")) await projects.refetch();
      else if (path === "backups") await backups.refetch();
      else await jobs.refetch();
      setName("");
    },
  });
  const error = action.error || projects.error || backups.error || jobs.error;
  const target = encodeURIComponent(name.trim());
  const states: Record<string, string> = {
    queued: tr("Queued"),
    running: tr("Generating"),
    completed: tr("Completed"),
    failed: tr("Failed"),
    cancelled: tr("Cancelled"),
    interrupted: tr("Interrupted"),
  };
  return (
    <fieldset className="project-tools" disabled={action.isPending}>
      <label className="language">
        {tr("Project")}
        <select value={projectId()} onChange={(e) => openProject(e.target.value)}>
          {projects.data
            ?.filter((p) => !p.archived)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </select>
      </label>
      <details>
        <summary>{tr("Manage projects")}</summary>
        <input
          maxLength={80}
          aria-label={tr("Project name")}
          placeholder={tr("Project name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="flex gap-1 flex-wrap">
          <button
            className="blue"
            disabled={!target}
            onClick={() => action.mutate("projects?name=" + target)}
          >
            {tr("Create")}
          </button>
          <button
            className="soft"
            disabled={!target}
            onClick={() => action.mutate("projects/" + projectId() + "?name=" + target)}
          >
            {tr("Rename")}
          </button>
          <button
            className="soft"
            disabled={!target}
            onClick={() => action.mutate("projects?duplicate=true&name=" + target)}
          >
            {tr("Duplicate")}
          </button>
        </div>
        {projects.data
          ?.filter((p) => p.id !== current?.id && p.id !== "default")
          .map((p) => (
            <div key={p.id} className="language">
              <span className="truncate">{p.name}</span>
              <button
                className="soft"
                onClick={() => action.mutate("projects/" + p.id + "?archived=" + !p.archived)}
              >
                {p.archived ? tr("Unarchive") : tr("Archive")}
              </button>
            </div>
          ))}
      </details>
      <details>
        <summary>{tr("Backups")}</summary>
        <p>{tr("Backups include saved artwork and maps. Restore opens a new project.")}</p>
        <button className="blue" onClick={() => action.mutate("backups")}>
          {tr("Back up now")}
        </button>
        {backups.data?.map((b) => (
          <div className="language" key={b.id}>
            {b.created} UTC
            <button
              className="soft"
              onClick={() =>
                action.mutate(
                  "projects?backup=" +
                    b.id +
                    "&name=" +
                    encodeURIComponent((current?.name || "Studio").slice(0, 55) + " " + b.created),
                )
              }
            >
              {tr("Restore copy")}
            </button>
          </div>
        ))}
      </details>
      <details>
        <summary>{tr("Generation history")}</summary>
        {!!jobs.data?.length && (
          <p>
            {tr("Provider attempts in recent history: {{count}}", {
              count: jobs.data.filter((j) => j.provider).length,
            })}
          </p>
        )}
        {!jobs.data?.length && <p>{tr("No generations yet")}</p>}
        {jobs.data?.map((j) => (
          <div className="language" key={j.id}>
            <div>
              <strong>
                {j.operation.endsWith("enhance")
                  ? tr("AI enhance")
                  : j.operation.includes("tiles")
                    ? tr("Tiles")
                    : j.operation.includes("animations")
                      ? tr("Animation")
                      : tr("Sprite")}
              </strong>{" "}
              · {states[j.status]}
              <small className="block">{j.created} UTC</small>
              {j.model && <small className="block">{j.model}</small>}
              {j.estimate_usd != null && (
                <small>
                  {tr("Estimated USD {{amount}} per attempt", { amount: j.estimate_usd })}
                </small>
              )}
              {j.error && <small>{tr("Check provider usage before retrying.")}</small>}
            </div>
            {j.status === "completed" && (
              <button
                className="soft"
                onClick={() => action.mutate("jobs/" + j.id + "?result=true")}
              >
                {tr("Download PNG")}
              </button>
            )}
            {j.status === "queued" && (
              <button className="soft" onClick={() => action.mutate("jobs/" + j.id + "/cancel")}>
                {tr("Cancel")}
              </button>
            )}
            {j.status === "running" && <Spinner />}
          </div>
        ))}
      </details>
      {action.isPending && <Spinner />}
      {error && <p role="alert">{error.message}</p>}
    </fieldset>
  );
}
