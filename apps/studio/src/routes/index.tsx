import { createFileRoute, ClientOnly } from "@tanstack/react-router";
import { Splash } from "../Splash";
import Studio from "../Studio";
export const Route = createFileRoute("/")({
  wrapInSuspense: true,
  component: () => (
    <ClientOnly fallback={<Splash />}>
      <Studio />
    </ClientOnly>
  ),
});
