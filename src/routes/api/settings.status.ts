import { createFileRoute } from "@tanstack/react-router";

import {
  apiGuard,
  isSettingsPasswordConfigured,
  isValidSession,
  json,
  readBearerToken,
} from "@/lib/brow.server";

export const Route = createFileRoute("/api/settings/status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const blocked = apiGuard(request, true);
        if (blocked) return blocked;
        return json(
          {
            configured: isSettingsPasswordConfigured(),
            authenticated: isValidSession(readBearerToken(request)),
          },
          200,
          { "Cache-Control": "no-store" },
        );
      },
    },
  },
});
