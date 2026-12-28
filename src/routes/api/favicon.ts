import { createFileRoute } from "@tanstack/react-router";

import { apiGuard, fetchFaviconBuffer, isValidPublicDomain } from "@/lib/brow.server";

export const Route = createFileRoute("/api/favicon")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const blocked = apiGuard(request, false);
        if (blocked) return blocked;
        const rawDomain = new URL(request.url).searchParams.get("domain");
        if (rawDomain === null) return new Response(null, { status: 400 });
        const domain = isValidPublicDomain(rawDomain);
        if (!domain) return new Response(null, { status: 400 });

        const fetched = await fetchFaviconBuffer(domain);
        if (!fetched) return new Response(null, { status: 404 });
        return new Response(fetched.body, {
          headers: {
            "Content-Type": fetched.contentType,
            "Cache-Control": "private, max-age=3600",
          },
        });
      },
    },
  },
});
