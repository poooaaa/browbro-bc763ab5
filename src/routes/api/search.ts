import { createFileRoute } from "@tanstack/react-router";

import { apiGuard, fetchJsonWithTimeout, isSafeHttpUrl, json } from "@/lib/brow.server";

const noStore = { "Cache-Control": "no-store" };

export const Route = createFileRoute("/api/search")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const blocked = apiGuard(request, true);
        if (blocked) return blocked;
        const rawQuery = new URL(request.url).searchParams.get("q");
        if (rawQuery === null) {
          return json({ error: "Missing query parameter q" }, 400);
        }

        const query = rawQuery.trim().slice(0, 200);
        if (!query) {
          return json({ items: [], total: 0 });
        }

        const customKey = (request.headers.get("x-cyber-api-key") || "").trim();
        const apiKey = customKey || (process.env["CYBER_API_KEY"] || "").trim();

        if (!apiKey) {
          return json(
            { error: "missing_key", message: "api key required. type #setting and enter." },
            401,
          );
        }

        const url =
          "https://web.cyber.co/v1/search?q=" +
          encodeURIComponent(query) +
          "&limit=100&include_content=false";

        try {
          const { ok, status, data } = await fetchJsonWithTimeout(
            url,
            {
              Authorization: `Bearer ${apiKey}`,
              Accept: "application/json",
              // The search service refuses requests that carry no browser identity (403).
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            },
            10000,
          );
          const payload = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;

          if (!ok) {
            const reason =
              typeof payload["reason"] === "string" ? payload["reason"] : "SEARCH_ERROR";
            const message =
              typeof payload["message"] === "string"
                ? payload["message"]
                : `search failed (${status})`;
            return json(
              { error: reason, message },
              status >= 400 && status < 600 ? status : 502,
              noStore,
            );
          }

          const resultObj =
            payload["result"] && typeof payload["result"] === "object"
              ? (payload["result"] as Record<string, unknown>)
              : {};
          const rawItems: unknown[] = Array.isArray(resultObj["items"]) ? resultObj["items"] : [];

          const items: { title: string; url: string; description: string }[] = [];
          for (const entry of rawItems) {
            if (!entry || typeof entry !== "object") continue;
            const item = entry as Record<string, unknown>;
            const rawUrl = typeof item["url"] === "string" ? item["url"].trim() : "";
            const parsed = isSafeHttpUrl(rawUrl);
            if (!parsed) continue;
            const title =
              typeof item["title"] === "string" && item["title"].trim()
                ? item["title"].trim()
                : parsed.hostname;
            const description =
              typeof item["description"] === "string" ? item["description"].trim() : "";
            items.push({ title, url: parsed.href, description });
          }

          return json({ items, total: items.length }, 200, noStore);
        } catch {
          return json(
            { error: "SEARCH_UNAVAILABLE", message: "search service unavailable" },
            502,
            noStore,
          );
        }
      },
    },
  },
});
