// Server logic of simple brow, ported from the original Express server.
// The server keeps no memory between requests, so the original in-process caches,
// rate limiters and lockouts are replaced by HTTP cache headers and stateless tokens.
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const MAX_OG_BYTES = 200 * 1024;
const MAX_REDIRECTS = 3;
const MAX_FAVICON_BYTES = 64 * 1024;
const MAX_IMG_BYTES = 4 * 1024 * 1024;
const SESSION_TTL_MS = 30 * 60 * 1000;
const SCRAPER_UA_REGEX =
  /\b(curl|wget|python-requests|python-urllib|scrapy|httpclient|go-http-client|libwww-perl|axios|node-fetch|postmanruntime|insomnia|headlesschrome|phantomjs|puppeteer|playwright|selenium|httrack|bytespider|ahrefsbot|semrushbot|mj12bot|dotbot|petalbot)\b/i;
const ALLOWED_FAVICON_TYPES = new Set([
  "image/png",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const ALLOWED_IMG_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function isLatinQuery(text: string): boolean {
  return /^[\x20-\x7E\u00C0-\u024F]+$/.test(text);
}

function hasCjkOrHangul(text: string): boolean {
  return /[\u3040-\u30FF\u31F0-\u31FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF]/.test(
    text,
  );
}

function normalizeSuggestions(items: unknown, query: string): string[] {
  if (!Array.isArray(items)) return [];
  const qLower = query.toLowerCase();
  const latinOnly = isLatinQuery(qLower);
  const seen = new Set<string>();
  const preferred: string[] = [];
  const exact: string[] = [];

  for (const raw of items) {
    if (typeof raw !== "string") continue;
    const text = raw.trim().toLowerCase();
    if (!text || seen.has(text)) continue;
    if (latinOnly && hasCjkOrHangul(text)) continue;
    seen.add(text);
    if (text === qLower) exact.push(text);
    else preferred.push(text);
  }

  return preferred.concat(exact).slice(0, 7);
}

export function isSafeHttpUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed;
  } catch {
    return null;
  }
}

function ipFamily(address: string): 0 | 4 | 6 {
  if (/^(\d{1,3})(\.\d{1,3}){3}$/.test(address)) {
    return address.split(".").every((p) => Number(p) <= 255) ? 4 : 0;
  }
  if (address.includes(":") && /^[0-9a-f:.]+$/i.test(address)) return 6;
  return 0;
}

function isPrivateIp(address: string): boolean {
  const family = ipFamily(address);
  if (family === 4) {
    const parts = address.split(".").map(Number);
    const a = parts[0] ?? 0;
    const b = parts[1] ?? 0;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (family === 6) {
    const lower = address.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("::ffff:")) {
      return isPrivateIp(lower.slice(7));
    }
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (
      lower.startsWith("fe8") ||
      lower.startsWith("fe9") ||
      lower.startsWith("fea") ||
      lower.startsWith("feb")
    ) {
      return true;
    }
    if (lower.startsWith("ff")) return true;
    return false;
  }
  return true;
}

// DNS over HTTPS replaces the original dns.lookup: the server has no system resolver.
async function resolveAddresses(host: string): Promise<string[]> {
  const out: string[] = [];
  const lookups = (["A", "AAAA"] as const).map(async (type) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(
        "https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(host) + "&type=" + type,
        { signal: controller.signal, headers: { Accept: "application/dns-json" } },
      );
      if (!res.ok) return;
      const data = (await res.json()) as { Answer?: { type?: number; data?: string }[] };
      for (const answer of data.Answer ?? []) {
        if ((answer.type === 1 || answer.type === 28) && typeof answer.data === "string") {
          out.push(answer.data);
        }
      }
    } catch {
      // ignored: an empty result fails closed below
    } finally {
      clearTimeout(timer);
    }
  });
  await Promise.all(lookups);
  return out;
}

async function assertPublicHost(parsed: URL): Promise<boolean> {
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return false;
  }
  if (ipFamily(host)) {
    return !isPrivateIp(host);
  }
  const records = await resolveAddresses(host);
  if (!records.length) return false;
  return records.every((address) => !isPrivateIp(address));
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&#38;/g, "&")
    .replace(/&#x26;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function extractOgImage(html: string, baseUrl: string): string | null {
  const metaRegex = /<meta\s+[^>]*>/gi;
  let match: RegExpExecArray | null;
  let fallbackUrl: string | null = null;

  while ((match = metaRegex.exec(html)) !== null) {
    const tag = match[0];
    const attrs: Record<string, string> = {};
    const attrRegex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
    let am: RegExpExecArray | null;
    while ((am = attrRegex.exec(tag)) !== null) {
      const key = (am[1] ?? "").toLowerCase();
      const val = am[2] ?? am[3] ?? am[4] ?? "";
      attrs[key] = val;
    }

    const prop = (attrs["property"] || attrs["name"] || "").toLowerCase();
    const content = attrs["content"] ? decodeHtmlEntities(attrs["content"].trim()) : "";
    if (!content) continue;

    if (prop === "og:image:secure_url" || prop === "og:image") {
      try {
        const resolved = new URL(content, baseUrl);
        if (resolved.protocol === "http:" || resolved.protocol === "https:") {
          return resolved.href;
        }
      } catch {
        continue;
      }
    } else if (prop === "og:image:url" && !fallbackUrl) {
      try {
        const resolved = new URL(content, baseUrl);
        if (resolved.protocol === "http:" || resolved.protocol === "https:") {
          fallbackUrl = resolved.href;
        }
      } catch {
        continue;
      }
    }
  }

  return fallbackUrl;
}

export async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 4000,
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchGoogleSuggestions(
  query: string,
  hl: string,
  gl: string,
): Promise<string[]> {
  const url =
    "https://suggestqueries.google.com/complete/search?client=firefox&hl=" +
    encodeURIComponent(hl) +
    "&gl=" +
    encodeURIComponent(gl) +
    "&q=" +
    encodeURIComponent(query);
  const { ok, status, data } = await fetchJsonWithTimeout(
    url,
    {
      "User-Agent": "Mozilla/5.0",
      Accept: "application/json",
      "Accept-Language": `${hl}-${gl},${hl};q=0.9,en;q=0.8`,
    },
    4000,
  );
  if (!ok) {
    throw new Error(`Upstream HTTP ${status}`);
  }
  if (Array.isArray(data) && Array.isArray(data[1])) {
    return normalizeSuggestions(data[1], query);
  }
  return [];
}

async function readLimited(res: Response, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!res.body) return null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    total += chunk.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(chunk.value);
  }
  if (!total) return null;
  const body = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function fetchPageOgImage(startUrl: string): Promise<string | null> {
  let current = isSafeHttpUrl(startUrl);
  if (!current) return null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const isPublic = await assertPublicHost(current);
    if (!isPublic) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(current.href, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; SimpleBrowBot/1.0; +https://example.com)",
          Accept: "text/html,application/xhtml+xml",
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) return null;
        try {
          current = isSafeHttpUrl(new URL(location, current.href).href);
        } catch {
          return null;
        }
        if (!current) return null;
        continue;
      }

      if (!res.ok) return null;
      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
        return null;
      }

      if (!res.body) return null;
      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8", { fatal: false });
      let html = "";
      let totalBytes = 0;

      while (totalBytes < MAX_OG_BYTES) {
        const chunk = await reader.read();
        if (chunk.done) break;
        totalBytes += chunk.value.byteLength;
        html += decoder.decode(chunk.value, { stream: true });
        if (/<\/head>/i.test(html)) {
          await reader.cancel().catch(() => {});
          break;
        }
      }
      html += decoder.decode();

      const ogUrl = extractOgImage(html, current.href);
      if (!ogUrl) return null;
      const parsedOg = isSafeHttpUrl(ogUrl);
      if (!parsedOg) return null;
      if (!(await assertPublicHost(parsedOg))) return null;
      return parsedOg.href;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

export function isValidPublicDomain(raw: string): string | null {
  const domain = raw.trim().toLowerCase().replace(/\.$/, "");
  if (!domain || domain.length > 253) return null;
  if (ipFamily(domain)) return null;
  if (
    domain === "localhost" ||
    domain.endsWith(".localhost") ||
    domain.endsWith(".local") ||
    domain.endsWith(".internal")
  ) {
    return null;
  }
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) {
    return null;
  }
  return domain;
}

export async function fetchFaviconBuffer(
  domain: string,
): Promise<{ body: Uint8Array<ArrayBuffer>; contentType: string } | null> {
  const url = "https://www.google.com/s2/favicons?domain=" + encodeURIComponent(domain) + "&sz=64";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0",
        Accept: "image/png,image/webp,image/x-icon,image/*;q=0.8",
      },
    });
    if (!res.ok || !res.body) return null;
    const rawType = (res.headers.get("content-type") || "").split(";")[0]?.trim().toLowerCase() ?? "";
    if (!ALLOWED_FAVICON_TYPES.has(rawType)) return null;
    const body = await readLimited(res, MAX_FAVICON_BYTES);
    if (!body) return null;
    return { body, contentType: rawType };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSafeImageBuffer(
  startUrl: string,
): Promise<{ body: Uint8Array<ArrayBuffer>; contentType: string } | null> {
  let current = isSafeHttpUrl(startUrl);
  if (!current) return null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const isPublic = await assertPublicHost(current);
    if (!isPublic) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(current.href, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; SimpleBrowBot/1.0; +https://example.com)",
          Accept: "image/png,image/webp,image/avif,image/jpeg,image/gif;q=0.9,*/*;q=0.1",
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) return null;
        try {
          current = isSafeHttpUrl(new URL(location, current.href).href);
        } catch {
          return null;
        }
        if (!current) return null;
        continue;
      }

      if (!res.ok || !res.body) return null;
      const rawType = (res.headers.get("content-type") || "").split(";")[0]?.trim().toLowerCase() ?? "";
      if (!ALLOWED_IMG_TYPES.has(rawType)) return null;

      const contentLen = Number(res.headers.get("content-length") || 0);
      if (contentLen > MAX_IMG_BYTES) return null;

      const body = await readLimited(res, MAX_IMG_BYTES);
      if (!body) return null;
      return { body, contentType: rawType };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

// --- Request guard (same-origin browser requests only) ---

function expectedHosts(request: Request): Set<string> {
  const hosts = new Set<string>();
  const forwarded = request.headers.get("x-forwarded-host");
  if (forwarded && forwarded.trim()) {
    for (const part of forwarded.split(",")) {
      if (part.trim()) hosts.add(part.trim().toLowerCase());
    }
  }
  const host = request.headers.get("host");
  if (host && host.trim()) hosts.add(host.trim().toLowerCase());
  try {
    hosts.add(new URL(request.url).host.toLowerCase());
  } catch {
    // ignored
  }
  return hosts;
}

function isOriginAllowed(request: Request): boolean {
  const hosts = expectedHosts(request);
  const secFetchSite = (request.headers.get("sec-fetch-site") || "").toLowerCase();
  if (secFetchSite === "cross-site") return false;

  const origin = (request.headers.get("origin") || "").trim();
  if (origin && hosts.size) {
    try {
      if (!hosts.has(new URL(origin).host.toLowerCase())) return false;
    } catch {
      return false;
    }
  }

  const referer = (request.headers.get("referer") || "").trim();
  if (!origin && referer && hosts.size) {
    try {
      if (!hosts.has(new URL(referer).host.toLowerCase())) return false;
    } catch {
      return false;
    }
  }

  return true;
}

function isBlockedScraper(request: Request): boolean {
  const ua = request.headers.get("user-agent") || "";
  if (!ua.trim()) return true;
  return SCRAPER_UA_REGEX.test(ua);
}

/** Returns a 403 response when the request must be refused, otherwise null. */
export function apiGuard(request: Request, requireCustomHeader: boolean): Response | null {
  if (isBlockedScraper(request) || !isOriginAllowed(request)) {
    return json({ error: "forbidden" }, 403);
  }
  if (requireCustomHeader && request.headers.get("x-requested-with") !== "simple-brow") {
    return json({ error: "forbidden" }, 403);
  }
  return null;
}

// --- Settings password (stateless signed session tokens) ---

// Password claimed through the setup screen when no SETTINGS_PASSCODE secret is set.
// Like the original it lives only in server memory and is lost when the server restarts.
let claimedPassSalt: Buffer | null = null;
let claimedPassHash: Buffer | null = null;

function envPasscode(): string {
  return (process.env["SETTINGS_PASSCODE"] || "").trim();
}

function digest(key: string | Buffer, value: string): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

function sessionKey(): Buffer | null {
  const raw = envPasscode();
  if (raw) return digest(raw, "simple-brow-session");
  if (claimedPassHash) return digest(claimedPassHash, "simple-brow-session");
  return null;
}

export function isSettingsPasswordConfigured(): boolean {
  return Boolean(envPasscode() || (claimedPassSalt && claimedPassHash));
}

export function verifySettingsPassword(candidate: string): boolean {
  if (!candidate) return false;
  const raw = envPasscode();
  if (raw) {
    return timingSafeEqual(digest("simple-brow-compare", raw), digest("simple-brow-compare", candidate));
  }
  if (claimedPassSalt && claimedPassHash) {
    return timingSafeEqual(claimedPassHash, scryptSync(candidate, claimedPassSalt, 32));
  }
  return false;
}

export function claimSettingsPassword(password: string): void {
  const salt = randomBytes(16);
  claimedPassSalt = salt;
  claimedPassHash = scryptSync(password, salt, 32);
}

export function issueSessionToken(): string {
  const key = sessionKey();
  if (!key) return "";
  const payload = String(Date.now() + SESSION_TTL_MS) + "." + randomBytes(16).toString("base64url");
  return payload + "." + digest(key, payload).toString("base64url");
}

export function readBearerToken(request: Request): string {
  const header = request.headers.get("authorization");
  if (!header || !header.startsWith("Bearer ")) return "";
  return header.slice(7).trim();
}

export function isValidSession(token: string): boolean {
  if (!token) return false;
  const key = sessionKey();
  if (!key) return false;
  const cut = token.lastIndexOf(".");
  if (cut <= 0) return false;
  const payload = token.slice(0, cut);
  const given = Buffer.from(token.slice(cut + 1), "base64url");
  const expected = digest(key, payload);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  const exp = Number(payload.split(".")[0]);
  return Number.isFinite(exp) && Date.now() < exp;
}

export async function readPassword(request: Request): Promise<string> {
  try {
    const text = await request.text();
    if (text.length > 8 * 1024) return "";
    const body = JSON.parse(text) as { password?: unknown } | null;
    return body && typeof body.password === "string" ? body.password : "";
  } catch {
    return "";
  }
}

/* ---------- page reader for browbro ai ---------- */

const MAX_PAGE_BYTES = 350 * 1024;
const MAX_PAGE_TEXT = 3200;

function decodeTextEntities(input: string): string {
  return decodeHtmlEntities(input)
    .replace(/&nbsp;/gi, " ")
    .replace(/&(?:mdash|#8212|#x2014);/gi, "—")
    .replace(/&(?:ndash|#8211|#x2013);/gi, "–")
    .replace(/&(?:rsquo|lsquo|#8217|#8216|#x2019|#x2018);/gi, "'")
    .replace(/&(?:rdquo|ldquo|#8220|#8221|#x201c|#x201d);/gi, '"')
    .replace(/&(?:hellip|#8230);/gi, "…")
    .replace(/&#(\d{2,6});/g, (_m, code: string) => {
      const n = Number(code);
      return n > 31 && n < 0x10ffff ? String.fromCodePoint(n) : " ";
    })
    .replace(/&[a-z]{2,8};/gi, " ");
}

// Readable paragraphs of an HTML page: menus, scripts and short fragments are left out.
export function extractPageText(html: string, maxChars = MAX_PAGE_TEXT): string {
  const body = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(
      /<(script|style|noscript|template|svg|nav|footer|header|aside|form|figure|button|select)\b[\s\S]*?<\/\1>/gi,
      " ",
    );
  const out: string[] = [];
  let total = 0;
  const pattern = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(body)) !== null) {
    const text = decodeTextEntities((match[1] ?? "").replace(/<[^>]+>/g, " "))
      .replace(/\[\s*\d+\s*\]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (text.length < 70 || text.split(" ").length < 10) continue;
    if (!/[.!?]["')\]]?$/.test(text)) continue;
    out.push(text);
    total += text.length + 2;
    if (total >= maxChars) break;
  }
  return out.join("\n\n").slice(0, maxChars);
}

export async function fetchPageText(startUrl: string, timeoutMs = 4000): Promise<string> {
  let current = isSafeHttpUrl(startUrl);
  if (!current) return "";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!(await assertPublicHost(current))) return "";
      const res: Response = await fetch(current.href, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "en,id;q=0.8",
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        await res.body?.cancel().catch(() => {});
        if (!location) return "";
        let next: URL | null = null;
        try {
          next = isSafeHttpUrl(new URL(location, current.href).href);
        } catch {
          return "";
        }
        if (!next) return "";
        current = next;
        continue;
      }
      if (!res.ok || !res.body) return "";
      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
        await res.body.cancel().catch(() => {});
        return "";
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8", { fatal: false });
      let html = "";
      let totalBytes = 0;
      while (totalBytes < MAX_PAGE_BYTES) {
        const chunk = await reader.read();
        if (chunk.done) break;
        totalBytes += chunk.value.byteLength;
        html += decoder.decode(chunk.value, { stream: true });
      }
      await reader.cancel().catch(() => {});
      html += decoder.decode();
      return extractPageText(html);
    }
    return "";
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}
