import { createFileRoute } from "@tanstack/react-router";

import { apiGuard, fetchPageOgImage, isSafeHttpUrl, json } from "@/lib/brow.server";

export const Route = createFileRoute("/api/og")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const blocked = apiGuard(request, true);
        if (blocked) return blocked;
        const rawUrl = new URL(request.url).searchParams.get("url");
        if (!rawUrl || !rawUrl.trim()) {
          return json({ image: null }, 400);
        }
        const parsed = isSafeHttpUrl(rawUrl.trim());
        if (!parsed) {
          return json({ image: null }, 400);
        }
        const image = await fetchPageOgImage(parsed.href);
        // The browser cache replaces the original in-memory cache (10 minutes).
        return json({ image }, 200, { "Cache-Control": "private, max-age=600" });
      },
    },
  },
});
