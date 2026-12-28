import { createFileRoute } from "@tanstack/react-router";

import {
  apiGuard,
  claimSettingsPassword,
  isSettingsPasswordConfigured,
  issueSessionToken,
  json,
  readPassword,
} from "@/lib/brow.server";

const noStore = { "Cache-Control": "no-store" };

export const Route = createFileRoute("/api/settings/setup")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const blocked = apiGuard(request, true);
        if (blocked) return blocked;
        if (isSettingsPasswordConfigured()) {
          return json({ error: "already_configured", message: "password already set" }, 409, noStore);
        }
        const raw = await readPassword(request);
        if (raw.length < 4 || raw.length > 128) {
          return json(
            { error: "invalid_password", message: "password min 4 characters" },
            400,
            noStore,
          );
        }
        claimSettingsPassword(raw);
        return json({ ok: true, token: issueSessionToken() }, 200, noStore);
      },
    },
  },
});
