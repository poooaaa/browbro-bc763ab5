import { createFileRoute } from "@tanstack/react-router";

import {
  apiGuard,
  isSettingsPasswordConfigured,
  issueSessionToken,
  json,
  readPassword,
  verifySettingsPassword,
} from "@/lib/brow.server";

const noStore = { "Cache-Control": "no-store" };

export const Route = createFileRoute("/api/settings/verify")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const blocked = apiGuard(request, true);
        if (blocked) return blocked;
        if (!isSettingsPasswordConfigured()) {
          return json({ error: "not_configured", message: "set password first" }, 409, noStore);
        }
        const raw = await readPassword(request);
        if (raw.length > 128 || !verifySettingsPassword(raw)) {
          return json({ error: "wrong_password", message: "wrong password" }, 401, noStore);
        }
        return json({ ok: true, token: issueSessionToken() }, 200, noStore);
      },
    },
  },
});
