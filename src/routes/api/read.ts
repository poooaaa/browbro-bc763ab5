import { createFileRoute } from "@tanstack/react-router";

import { apiGuard, fetchPageText, json } from "@/lib/brow.server";

const MAX_PAGES = 6;

// Reads the text of the top websites in the web results, so browbro ai has more
// than the short search snippets to work with.
export const Route = createFileRoute("/api/read")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const blocked = apiGuard(request, true);
        if (blocked) return blocked;
        let urls: string[] = [];
        try {
          const body: unknown = await request.json();
          if (body && typeof body === "object" && "urls" in body && Array.isArray(body.urls)) {
            urls = body.urls
              .filter((u): u is string => typeof u === "string" && u.length <= 2000)
              .slice(0, MAX_PAGES);
          }
        } catch {
          return json({ error: "invalid body" }, 400);
        }
        if (!urls.length) return json({ pages: [] }, 200, { "Cache-Control": "no-store" });
        const texts = await Promise.all(urls.map((url) => fetchPageText(url).catch(() => "")));
        const pages: { url: string; text: string }[] = [];
        urls.forEach((url, index) => {
          const text = texts[index] ?? "";
          if (text) pages.push({ url, text });
        });
        return json({ pages }, 200, { "Cache-Control": "no-store" });
      },
    },
  },
});
