// browbro ai pipeline around the owner's GrafKata algorithm.
// 1. clean every source (search snippets + page text)   2. split into sentences
// 3. rank all sentences against the query (BM25 + centrality + position)
// 4. feed the best ones to GrafKata                      5. polish its output
// 6. when GrafKata has nothing usable, answer with the best ranked sentences instead,
//    so an answer always appears as long as the web results contain text.
import { franc } from "franc-min";
import { eng as ENG_STOPWORDS, ind as IND_STOPWORDS } from "stopword";

export interface AiArticle {
  id: string;
  title: string;
  text: string;
  /** position in the web results (0 = first); page text keeps its result's rank */
  rank: number;
  /** full page text rather than a search snippet */
  page?: boolean;
}

export interface RankedSentence {
  text: string;
  articleId: string;
  order: number;
  score: number;
  terms: string[];
  english: boolean;
}

export interface ComposedAnswer {
  text: string;
  mode: "grafkata" | "extract";
  sources: number;
}

const EN_STOP = new Set(ENG_STOPWORDS.map((w) => w.toLowerCase()));
const ID_STOP = new Set(IND_STOPWORDS.map((w) => w.toLowerCase()));
for (const w of ["what", "how", "why", "who", "when", "where", "which", "does", "did", "do"]) {
  EN_STOP.add(w);
}
for (const w of ["apa", "bagaimana", "cara", "kenapa", "mengapa", "siapa", "kapan", "dimana"]) {
  ID_STOP.add(w);
}
// Words both languages share must not count as a sign of either one.
const ID_ONLY = new Set([...ID_STOP].filter((w) => !EN_STOP.has(w)));
const EN_ONLY = new Set([...EN_STOP].filter((w) => !ID_STOP.has(w)));

const MAX_PICK = 48;
const MAX_ANSWER_SENTENCES = 5;
const MAX_ANSWER_CHARS = 900;

const DATE_PREFIX =
  /^\s*(?:(?:[A-Z][a-z]{2,8}\.? \d{1,2},? \d{4})|(?:\d{1,2} [A-Za-z]{3,9}\.? \d{4})|(?:\d{4}-\d{2}-\d{2})|(?:\d+ (?:minutes?|hours?|days?|weeks?|months?|years?|menit|jam|hari|minggu|bulan|tahun) (?:ago|yang lalu|lalu)))\s*(?:[—–·:|-]+|\.{3}|…)\s*/;
const BOILERPLATE =
  /\b(cookies?|privacy policy|terms of (?:use|service)|all rights reserved|sign up|sign in|log in|subscribe|newsletter|click here|read more|learn more|javascript|baca juga|selengkapnya|klik di sini|hak cipta|daftar sekarang)\b/i;
const ABBREVIATION = /\b(?:Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|vs|etc|e\.g|i\.e|No|Inc|Ltd|Co|U\.S|approx|dll|dsb|dst|yg)\.$/;

export function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? [];
}

function contentTerms(text: string): string[] {
  return wordsOf(text).filter((w) => w.length > 1 && !EN_STOP.has(w) && !ID_STOP.has(w));
}

// Light stemming so "bees"/"bee" and "membuat"/"buat" count as the same word when ranking.
function stem(word: string): string {
  let w = word;
  if (w.length > 5 && /^(?:meng|peng|mem|pem|men|pen)/.test(w)) w = w.replace(/^(?:meng|peng|mem|pem|men|pen)/, "");
  else if (w.length > 5 && /^(?:me|di|ber|ter|pe)/.test(w)) w = w.replace(/^(?:ber|ter|me|di|pe)/, "");
  if (w.length > 5 && /(?:nya|kan|lah)$/.test(w)) w = w.replace(/(?:nya|kan|lah)$/, "");
  if (w.length > 5 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith("es")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

function stems(text: string): string[] {
  return contentTerms(text).map(stem);
}

export function looksEnglish(text: string): boolean {
  const words = wordsOf(text);
  if (!words.length) return false;
  const letters = text.replace(/[^\p{L}]/gu, "");
  if (!letters) return false;
  const latin = letters.replace(/[^a-zA-Z]/g, "").length / letters.length;
  if (latin < 0.85) return false;
  let en = 0;
  let id = 0;
  for (const w of words) {
    if (EN_ONLY.has(w)) en++;
    else if (ID_ONLY.has(w)) id++;
  }
  if (en !== id && en + id >= 2) return en > id;
  if (text.length >= 40) {
    const guess = franc(text, { minLength: 10 });
    if (guess !== "und") return guess === "eng" || guess === "sco";
  }
  return en >= id;
}

export function looksIndonesian(text: string): boolean {
  const words = wordsOf(text);
  let en = 0;
  let id = 0;
  for (const w of words) {
    if (EN_ONLY.has(w)) en++;
    else if (ID_ONLY.has(w)) id++;
  }
  return id > en && id >= Math.max(2, words.length * 0.12);
}

/** Search snippets come with dates in front and are often cut off with "..." */
export function cleanSourceText(raw: string): string {
  let text = raw.replace(/\s+/g, " ").trim();
  for (let i = 0; i < 2; i++) text = text.replace(DATE_PREFIX, "");
  text = text.replace(/\s*(?:›|»|\|)\s*/g, " ");
  // "..." in the middle joins unrelated fragments; at the end it marks a cut-off sentence.
  const fragments = text.split(/\s*(?:\.{3,}|…)\s*/);
  const cutOff = /(?:\.{3,}|…)\s*$/.test(text);
  const kept: string[] = [];
  fragments.forEach((fragment, index) => {
    let part = fragment.trim();
    if (!part) return;
    const last = index === fragments.length - 1 || (cutOff && index === fragments.length - 2);
    if (!/[.!?]["')\]]?$/.test(part)) {
      if (last || cutOff) {
        // keep only the complete sentences of a cut-off fragment
        const end = Math.max(part.lastIndexOf(". "), part.lastIndexOf("! "), part.lastIndexOf("? "));
        if (end < 0) return;
        part = part.slice(0, end + 1);
      } else {
        part += ".";
      }
    }
    kept.push(part);
  });
  return kept.join(" ").trim();
}

export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\n") {
      const piece = text.slice(start, i).trim();
      if (piece) out.push(piece);
      start = i + 1;
      continue;
    }
    if (ch !== "." && ch !== "!" && ch !== "?") continue;
    let end = i + 1;
    while (end < text.length && /["')\]]/.test(text[end] ?? "")) end++;
    if (end < text.length && !/\s/.test(text[end] ?? "")) continue;
    const next = text.slice(end).trimStart()[0] ?? "";
    if (next && !/[\p{Lu}\p{N}"'(\[]/u.test(next)) continue;
    const piece = text.slice(start, end).trim();
    if (ch === "." && (ABBREVIATION.test(piece) || /\b\p{Lu}\.$/u.test(piece))) continue;
    if (piece) out.push(piece);
    start = end;
    i = end - 1;
  }
  const tail = text.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

function isUsableSentence(sentence: string): boolean {
  const words = wordsOf(sentence);
  if (words.length < 6 || words.length > 48) return false;
  if (sentence.length > 380) return false;
  if (BOILERPLATE.test(sentence)) return false;
  if (/https?:\/\/|www\.|@\w+\.\w+/.test(sentence)) return false;
  const letters = sentence.replace(/[^\p{L}]/gu, "").length;
  if (letters / sentence.length < 0.62) return false;
  // headlines and menus: almost every word capitalised, or no lowercase verb-like word at all
  const tokens = sentence.split(/\s+/);
  const capitalised = tokens.filter((t) => /^\p{Lu}/u.test(t)).length;
  if (tokens.length >= 6 && capitalised / tokens.length > 0.7) return false;
  if (/[?]$/.test(sentence)) return false;
  return /[.!]["')\]]?$/.test(sentence);
}

function jaccard(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let shared = 0;
  for (const term of setA) if (setB.has(term)) shared++;
  return shared / (setA.size + setB.size - shared);
}

/** Every usable sentence of every source, best first. */
export function rankSentences(query: string, articles: AiArticle[], extraQuery = ""): RankedSentence[] {
  const queryTerms = [...new Set([...stems(query), ...stems(extraQuery)])];
  const all: RankedSentence[] = [];
  const seen = new Set<string>();
  const titleTerms = new Map<string, Set<string>>();
  const rankOf = new Map<string, AiArticle>();

  for (const article of articles) {
    rankOf.set(article.id, article);
    titleTerms.set(article.id, new Set(stems(article.title)));
    const cleaned = article.page ? article.text : cleanSourceText(article.text);
    let order = 0;
    for (const sentence of splitSentences(cleaned)) {
      if (!isUsableSentence(sentence)) continue;
      const terms = stems(sentence);
      if (terms.length < 3) continue;
      const key = [...new Set(terms)].sort().join(" ");
      if (seen.has(key)) continue;
      seen.add(key);
      all.push({
        text: sentence,
        articleId: article.id,
        order: order++,
        score: 0,
        terms,
        english: looksEnglish(sentence),
      });
    }
  }
  if (!all.length) return [];

  const total = all.length;
  const docFreq = new Map<string, number>();
  let lengthSum = 0;
  for (const s of all) {
    lengthSum += s.terms.length;
    for (const term of new Set(s.terms)) docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
  }
  const avgLength = lengthSum / total;
  const maxRank = Math.max(1, ...articles.map((a) => a.rank));

  let bestBm25 = 0;
  const bm25: number[] = [];
  const central: number[] = [];
  let bestCentral = 0;
  for (const s of all) {
    const counts = new Map<string, number>();
    for (const term of s.terms) counts.set(term, (counts.get(term) ?? 0) + 1);
    let score = 0;
    for (const term of queryTerms) {
      const tf = counts.get(term) ?? 0;
      if (!tf) continue;
      const df = docFreq.get(term) ?? 0;
      const idf = Math.log(1 + (total - df + 0.5) / (df + 0.5));
      score += (idf * tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * (s.terms.length / avgLength)));
    }
    bm25.push(score);
    if (score > bestBm25) bestBm25 = score;
    // centrality: how much of this sentence is said by other sources too
    let shared = 0;
    for (const term of counts.keys()) {
      const df = docFreq.get(term) ?? 1;
      if (df > 1) shared += Math.log(df);
    }
    const c = shared / Math.sqrt(counts.size);
    central.push(c);
    if (c > bestCentral) bestCentral = c;
  }

  all.forEach((s, index) => {
    const article = rankOf.get(s.articleId);
    const relevance = bestBm25 > 0 ? (bm25[index] ?? 0) / bestBm25 : 0;
    const centrality = bestCentral > 0 ? (central[index] ?? 0) / bestCentral : 0;
    let score = relevance * 0.55 + centrality * 0.25;
    if (article) {
      score += 0.1 * (1 - article.rank / maxRank);
      const title = titleTerms.get(s.articleId);
      if (title && queryTerms.some((t) => title.has(t))) score += 0.04;
      if (article.page) score -= 0.02;
    }
    if (s.order === 0) score += 0.06;
    // "X is ..." sentences answer most questions directly
    if (/\b(?:is|are|was|were|refers to|means|adalah|merupakan|yaitu|ialah)\b/i.test(s.text) && relevance > 0.3) {
      score += 0.07;
    }
    if (/^(?:this|these|that|those|it|they|he|she|ini|itu|hal ini)\b/i.test(s.text)) score -= 0.08;
    if (/\b(?:we|our|us|you|your|kami|kita|anda)\b/i.test(s.text)) score -= 0.05;
    s.score = score;
  });

  return all.sort((a, b) => b.score - a.score);
}

/** Best sentences that do not repeat each other. */
export function pickDiverse(ranked: RankedSentence[], count: number, overlap = 0.5): RankedSentence[] {
  const picked: RankedSentence[] = [];
  for (const candidate of ranked) {
    if (picked.length >= count) break;
    if (picked.some((p) => jaccard(p.terms, candidate.terms) > overlap)) continue;
    picked.push(candidate);
  }
  return picked;
}

/** GrafKata lowercases names; put the capitals back the way the sources write them. */
export function restoreCasing(text: string, sources: string[]): string {
  const forms = new Map<string, Map<string, number>>();
  for (const source of sources) {
    const tokens = source.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*[\p{L}\p{N}]|[\p{L}\p{N}]/gu) ?? [];
    tokens.forEach((token, index) => {
      if (index === 0) return; // sentence-initial capitals say nothing
      const lower = token.toLowerCase();
      let counts = forms.get(lower);
      if (!counts) forms.set(lower, (counts = new Map()));
      counts.set(token, (counts.get(token) ?? 0) + 1);
    });
  }
  const cased = text.replace(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*[\p{L}\p{N}]|[\p{L}\p{N}]/gu, (token) => {
    const counts = forms.get(token.toLowerCase());
    if (!counts) return token;
    let best = token;
    let bestCount = counts.get(token) ?? 0;
    for (const [form, n] of counts) {
      if (n > bestCount) {
        best = form;
        bestCount = n;
      }
    }
    return best;
  });
  return cased
    .replace(/\bi\b/g, "I")
    .replace(/(^|[.!?]\s+)(\p{Ll})/gu, (_m, lead: string, ch: string) => lead + ch.toUpperCase());
}

function tidy(sentence: string): string {
  let out = sentence.replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim();
  out = out.replace(DATE_PREFIX, "");
  if (out && !/[.!?]["')\]]?$/.test(out)) out += ".";
  return out;
}

function assemble(sentences: string[]): string {
  const out: string[] = [];
  let length = 0;
  for (const sentence of sentences) {
    if (out.length >= MAX_ANSWER_SENTENCES) break;
    if (out.length && length + sentence.length > MAX_ANSWER_CHARS) break;
    out.push(sentence);
    length += sentence.length + 1;
  }
  return out.join(" ");
}

export function extractiveAnswer(ranked: RankedSentence[]): ComposedAnswer | null {
  const picked = pickDiverse(ranked, MAX_ANSWER_SENTENCES, 0.42);
  if (!picked.length) return null;
  const lead = picked[0];
  // after the best sentence, keep sentences of one source together and in reading order
  const rest = picked.slice(1).sort((a, b) =>
    a.articleId === b.articleId ? a.order - b.order : b.score - a.score,
  );
  const text = assemble([lead, ...rest].filter((s) => s !== undefined).map((s) => tidy(s.text)));
  if (!text) return null;
  return { text, mode: "extract", sources: new Set(picked.map((s) => s.articleId)).size };
}

export type Synthesizer = (
  articles: { id: string; title?: string; text: string }[],
  query: string,
  config: { sentenceCount: number },
) => { sentences: { text: string; uniqueSources: string[] }[] };

/**
 * The answer in English from already-ranked sentences. `ranked` must be English
 * (GrafKata only reads English); the caller translates other languages first.
 */
export function composeAnswer(
  query: string,
  ranked: RankedSentence[],
  synthesizeArticles: Synthesizer,
): ComposedAnswer | null {
  if (!ranked.length) return null;
  const top = pickDiverse(ranked, MAX_PICK, 0.8);
  const groups = new Map<string, RankedSentence[]>();
  for (const s of top) {
    const group = groups.get(s.articleId);
    if (group) group.push(s);
    else groups.set(s.articleId, [s]);
  }
  const inputs = [...groups.entries()].map(([id, group]) => ({
    id,
    text: group
      .sort((a, b) => a.order - b.order)
      .map((s) => s.text)
      .join(" "),
  }));
  const sourceTexts = top.map((s) => s.text);

  let produced: { text: string; uniqueSources: string[] }[] = [];
  try {
    produced = synthesizeArticles(inputs, query, { sentenceCount: MAX_ANSWER_SENTENCES + 2 }).sentences;
  } catch {
    produced = [];
  }

  const queryTerms = new Set(stems(query));
  const kept: { text: string; terms: string[]; hits: number; index: number }[] = [];
  const used = new Set<string>();
  produced.forEach((sentence, index) => {
    const text = tidy(restoreCasing(sentence.text, sourceTexts));
    const terms = stems(text);
    const words = wordsOf(text);
    if (words.length < 6 || words.length > 60) return;
    if (BOILERPLATE.test(text) || /[?]$/.test(text)) return;
    if (kept.some((k) => jaccard(k.terms, terms) > 0.55)) return;
    for (const source of sentence.uniqueSources) used.add(source);
    kept.push({ text, terms, hits: new Set(terms.filter((t) => queryTerms.has(t))).size, index });
  });

  const fallback = extractiveAnswer(ranked);
  if (!kept.length) return fallback;

  // open with the sentence that speaks most directly about the query
  let lead = 0;
  kept.forEach((k, i) => {
    const best = kept[lead];
    if (best && k.hits > best.hits) lead = i;
  });
  const first = kept[lead];
  const ordered = first ? [first, ...kept.filter((_k, i) => i !== lead)] : kept;
  const text = assemble(ordered.map((k) => k.text));

  // too thin or off-topic: the plain best sentences serve the visitor better
  const onTopic = queryTerms.size === 0 || ordered.some((k) => k.hits > 0);
  if (fallback && (text.length < 90 || !onTopic)) return fallback;
  return { text, mode: "grafkata", sources: used.size || inputs.length };
}
