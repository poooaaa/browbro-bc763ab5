import { describe, expect, it } from "vitest";

import { buildArticles, splitForTranslate } from "@/legacy/ai-answer";

describe("ai answer sources", () => {
  it("uses every web result that has text, not one fixed site", () => {
    const articles = buildArticles([
      { title: "A", url: "https://a.com", description: "First site text." },
      { title: "B", url: "https://b.org", description: "" },
      { title: "C", url: "https://c.net", description: "Third site text." },
    ]);
    expect(articles.map((a) => a.title)).toEqual(["A", "C"]);
  });

  it("splits long text into chunks without losing any of it", () => {
    const text = "One sentence here. ".repeat(200);
    const chunks = splitForTranslate(text, 300);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 300)).toBe(true);
    expect(chunks.join("")).toBe(text);
  });
});
