import { createFileRoute } from "@tanstack/react-router";

import { apiGuard, json } from "@/lib/brow.server";

// Backup translator for the ai answer: used only when Google Translate from the
// visitor's browser fails. Runs the google-translate-api-x library on the server.
export const Route = createFileRoute("/api/translate")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const blocked = apiGuard(request, true);
        if (blocked) return blocked;
        let text = "";
        let to: "id" | "en" = "id";
        try {
          const body: unknown = await request.json();
          if (body && typeof body === "object" && "text" in body && typeof body.text === "string") {
            text = body.text.trim();
          }
          if (body && typeof body === "object" && "to" in body && body.to === "en") to = "en";
        } catch {
          return json({ error: "invalid body" }, 400);
        }
        if (!text || text.length > 5000) return json({ error: "invalid text" }, 400);
        try {
          const { translate } = await import("google-translate-api-x");
          const result = await translate(text, { to });
          const out = (result.text || "").trim();
          if (!out) throw new Error("empty");
          return json({ text: out }, 200, { "Cache-Control": "no-store" });
        } catch {
          return json({ error: "translation unavailable" }, 502, { "Cache-Control": "no-store" });
        }
      },
    },
  },
});
