import { createFileRoute, ClientOnly } from "@tanstack/react-router";
import Studio from "../Studio";
export const Route = createFileRoute("/")({
  wrapInSuspense: true,
  component: () => (
    <ClientOnly>
      <Studio />
    </ClientOnly>
  ),
});
