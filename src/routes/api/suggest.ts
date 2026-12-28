import { createFileRoute } from "@tanstack/react-router";

import { apiGuard, fetchGoogleSuggestions, json } from "@/lib/brow.server";

export const Route = createFileRoute("/api/suggest")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const blocked = apiGuard(request, true);
        if (blocked) return blocked;
        const params = new URL(request.url).searchParams;
        const rawQuery = params.get("q");
        if (rawQuery === null) {
          return json({ error: "Missing query parameter q" }, 400);
        }

        const query = rawQuery.trim().slice(0, 200);
        if (!query || query.includes("#")) {
          return json([]);
        }

        const rawHl = (params.get("hl") ?? "id").trim().toLowerCase();
        const rawGl = (params.get("gl") ?? "ID").trim().toUpperCase();
        const hl = /^[a-z]{2}$/.test(rawHl) ? rawHl : "id";
        const gl = /^[A-Z]{2}$/.test(rawGl) ? rawGl : "ID";
        const cache = { "Cache-Control": "private, max-age=30" };

        try {
          return json(await fetchGoogleSuggestions(query, hl, gl), 200, cache);
        } catch {
          return json({ error: "Autocomplete service unavailable" }, 502, cache);
        }
      },
    },
  },
});
