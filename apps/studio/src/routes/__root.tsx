import { Tooltips } from "../Tooltips";
import { useTranslation } from "react-i18next";
import { useEffect } from "react";
import {
  createRootRoute,
  HeadContent,
  Scripts,
  ClientOnly,
} from "@tanstack/react-router";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { useState } from "react";
import mark from "../ember.svg?url";
import { Splash } from "../Splash";
import css from "../style.css?url";
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "oh-my-sprite" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: mark },
      { rel: "stylesheet", href: css },
    ],
  }),
  shellComponent: Root,
});
function Root({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation();
  useEffect(() => {
    const saved = localStorage.getItem("studio-language");
    if (saved === "en" || saved === "pt-BR") void i18n.changeLanguage(saved);
  }, [i18n]);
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
    <html lang={i18n.language}>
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
            <ClientOnly fallback={<Splash />}>
              {children}
              <Tooltips />
            </ClientOnly>
          </MotionConfig>
        </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  );
}
