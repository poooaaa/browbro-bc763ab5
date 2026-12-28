import { createFileRoute } from "@tanstack/react-router";

import { apiGuard, json } from "@/lib/brow.server";

export const Route = createFileRoute("/api/settings/lock")({
  server: {
    handlers: {
      // Tokens are stateless: the browser drops its token, and it expires on its own.
      POST: async ({ request }) => {
        const blocked = apiGuard(request, true);
        if (blocked) return blocked;
        return json({ ok: true }, 200, { "Cache-Control": "no-store" });
      },
    },
  },
});
