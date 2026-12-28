import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { reportLovableError } from "../lib/lovable-error-reporting";

const messageStyle = { padding: "48px 8px", textAlign: "center", fontFamily: "arial" } as const;

function NotFoundComponent() {
  return (
    <div style={messageStyle}>
      <p>page not found</p>
      <Link to="/">go home</Link>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div style={messageStyle}>
      <p>this page didn't load</p>
      <a
        href="/"
        onClick={(event) => {
          event.preventDefault();
          router.invalidate();
          reset();
        }}
      >
        try again
      </a>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Tailwind's stylesheet is not loaded: simple brow relies on the browser's default styles.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "color-scheme", content: "dark" },
      { name: "robots", content: "noindex, nofollow, noarchive, nosnippet, noimageindex" },
      { title: "simple brow" },
      { name: "description", content: "Simple lightweight web and image search interface." },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

// Presentational attributes of the original page.
const bodyAttributes = {
  bgcolor: "#2b2b2b",
  text: "#e8e8e8",
  link: "#8ab4f8",
  vlink: "#c58af9",
  alink: "#8ab4f8",
} as Record<string, string>;

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body {...bodyAttributes}>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
