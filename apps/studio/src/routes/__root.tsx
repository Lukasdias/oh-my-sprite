import {
  createRootRoute,
  HeadContent,
  Scripts,
  Outlet,
} from "@tanstack/react-router";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { useState } from "react";
import css from "../style.css?url";
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "oh-my-sprite" },
    ],
    links: [{ rel: "stylesheet", href: css }],
  }),
  shellComponent: Root,
});
function Root({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { networkMode: "always", retry: false, staleTime: 15000 },
          mutations: { networkMode: "always", retry: false },
        },
      }),
  );
  return (
    <html lang="pt-BR">
      <head>
        <HeadContent />
      </head>
      <body>
        <QueryClientProvider client={client}>
          <MotionConfig
            reducedMotion="user"
            transition={{
              type: "spring",
              stiffness: 440,
              damping: 34,
              mass: 0.85,
            }}
          >
            {children}
          </MotionConfig>
        </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  );
}
