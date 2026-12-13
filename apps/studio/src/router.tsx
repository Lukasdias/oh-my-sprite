import { tr } from "./i18n";
import { createRouter, type ErrorComponentProps } from "@tanstack/react-router";
import mark from "./ember.svg?url";
import { routeTree } from "./routeTree.gen";
export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: false,
    defaultErrorComponent: StudioError,
  });
}

function StudioError({ error, reset }: ErrorComponentProps) {
  return (
    <main className="recovery" aria-labelledby="recovery-title">
      <section>
        <div className="recovery-brand">
          <img src={mark} alt="" width="48" height="48" />
          <strong>
            oh-my-<span>sprite</span>
          </strong>
        </div>
        <h1 id="recovery-title">{tr("Studio encountered an error")}</h1>
        <p role="alert">
          {tr(
            "Try opening the editor again. If the problem persists, reload the page. Unsaved changes may be lost.",
          )}{" "}
        </p>
        <div className="recovery-actions">
          <button type="button" onClick={() => reset()}>
            {tr("Try again")}{" "}
          </button>
          <button type="button" onClick={() => window.location.reload()}>
            {tr("Reload page")}{" "}
          </button>
        </div>
        <details>
          <summary>{tr("Technical details")}</summary>
          <pre>{error instanceof Error ? error.message : String(error)}</pre>
        </details>
      </section>
    </main>
  );
}
declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
