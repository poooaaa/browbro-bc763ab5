import { createFileRoute } from "@tanstack/react-router";

import { apiGuard, fetchSafeImageBuffer, isSafeHttpUrl } from "@/lib/brow.server";

export const Route = createFileRoute("/api/img")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const blocked = apiGuard(request, false);
        if (blocked) return blocked;
        const rawUrl = new URL(request.url).searchParams.get("url");
        if (!rawUrl || !rawUrl.trim()) return new Response(null, { status: 400 });
        const parsed = isSafeHttpUrl(rawUrl.trim());
        if (!parsed) return new Response(null, { status: 400 });

        const fetched = await fetchSafeImageBuffer(parsed.href);
        if (!fetched) return new Response(null, { status: 404 });
        return new Response(fetched.body, {
          headers: {
            "Content-Type": fetched.contentType,
            "Cache-Control": "private, max-age=1800",
          },
        });
      },
    },
  },
});
