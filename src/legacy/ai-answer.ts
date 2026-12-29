// AI answer for the web menu: the owner's GrafKata algorithm (no API key) reads every
// website listed in the web results, then the text is translated to Indonesian with
// Google Translate from the visitor's browser.

export interface WebItem {
  title?: string;
  url?: string;
  description?: string;
}

export interface AiAnswer {
  text: string;
  sources: number;
  translated: boolean;
}

const cache = new Map<string, Promise<AiAnswer | null>>();
const MAX_CHUNK = 1200;

export function buildArticles(items: WebItem[]): { id: string; title: string; text: string }[] {
  const articles: { id: string; title: string; text: string }[] = [];
  items.forEach((item, index) => {
    const text = (item.description || "").trim();
    if (!text) return;
    articles.push({ id: "S" + (index + 1), title: (item.title || "").trim(), text });
  });
  return articles;
}

export function splitForTranslate(text: string, max = MAX_CHUNK): string[] {
  const parts = text.match(/[^.!?]+[.!?]*\s*/g) ?? [text];
  const chunks: string[] = [];
  let current = "";
  for (const part of parts) {
    if (current && current.length + part.length > max) {
      chunks.push(current);
      current = "";
    }
    current += part;
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}

async function translateChunk(chunk: string): Promise<string> {
  const res = await fetch(
    "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=id&dt=t&q=" +
      encodeURIComponent(chunk),
    { referrerPolicy: "no-referrer" },
  );
  if (!res.ok) throw new Error("translate " + res.status);
  const data: unknown = await res.json();
  const rows = Array.isArray(data) && Array.isArray(data[0]) ? (data[0] as unknown[]) : [];
  let out = "";
  for (const row of rows) {
    if (Array.isArray(row) && typeof row[0] === "string") out += row[0];
  }
  if (!out.trim()) throw new Error("translate empty");
  return out;
}

// Backup: the google-translate-api-x library, run by the app's own server.
async function translateChunkWithLibrary(chunk: string): Promise<string> {
  const res = await fetch("/api/translate", {
    method: "POST",
    headers: { "content-type": "application/json", "x-requested-with": "simple-brow" },
    body: JSON.stringify({ text: chunk }),
  });
  if (!res.ok) throw new Error("translate library " + res.status);
  const data: unknown = await res.json();
  const out =
    data && typeof data === "object" && "text" in data && typeof data.text === "string"
      ? data.text
      : "";
  if (!out.trim()) throw new Error("translate library empty");
  return out;
}

export async function translateToIndonesian(text: string): Promise<string> {
  const out: string[] = [];
  let useLibrary = false;
  for (const chunk of splitForTranslate(text)) {
    if (!useLibrary) {
      try {
        out.push((await translateChunk(chunk)).trim());
        continue;
      } catch {
        useLibrary = true;
      }
    }
    out.push((await translateChunkWithLibrary(chunk)).trim());
  }
  return out.join(" ");
}

async function compute(query: string, items: WebItem[]): Promise<AiAnswer | null> {
  const articles = buildArticles(items);
  if (!articles.length) return null;
  const { synthesize } = await import("@/lib/grafkata-synthesizer");
  // Let the result list paint before the algorithm runs.
  await new Promise((resolve) => setTimeout(resolve, 30));
  const result = synthesize(articles, query);
  const summary = (result.summary || "").trim();
  if (!summary) return null;
  const used = new Set<string>();
  for (const sentence of result.sentences) {
    for (const source of sentence.uniqueSources) used.add(source);
  }
  const sources = used.size || articles.length;
  try {
    return { text: await translateToIndonesian(summary), sources, translated: true };
  } catch {
    return { text: summary, sources, translated: false };
  }
}

export function aiAnswer(query: string, items: WebItem[]): Promise<AiAnswer | null> {
  let pending = cache.get(query);
  if (!pending) {
    pending = compute(query, items).catch(() => null);
    cache.set(query, pending);
  }
  return pending;
}
