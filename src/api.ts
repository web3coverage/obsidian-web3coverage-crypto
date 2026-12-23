import { requestUrl } from "obsidian";

const ENDPOINT = "https://web3coverage.com/mcp";
const SOURCE = "obsidian";
const CACHE_MS = 2 * 60 * 1000;
const cache = new Map<string, { at: number; data: unknown }>();
const pending = new Map<string, Promise<unknown>>();

export interface Coin {
  symbol: string;
  name: string;
  price_usd: number | null;
  change_24h_pct: number | null;
  market_cap_usd: number | null;
  url: string;
}

export interface Prices {
  coins: Coin[];
  not_found?: string[];
  page?: string;
}

export interface Market {
  total_market_cap_usd: number | null;
  volume_24h_usd: number | null;
  btc_dominance_pct: number | null;
  eth_dominance_pct: number | null;
  fear_greed_index: number | null;
  top_gainers_24h: Coin[];
  top_losers_24h: Coin[];
  page: string;
}

export interface NewsItem {
  headline: string;
  outlet: string;
  published_utc: string;
  summary_url: string;
}

export interface Unlock {
  token: string;
  symbol: string | null;
  date_utc: string;
  tokens: number | null;
  value_usd: number | null;
  pct_of_supply: number | null;
}

export async function callTool<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const key = name + JSON.stringify(args);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data as T;
  // Several blocks in one note can ask for the same data at once: they share one request.
  let request = pending.get(key);
  if (!request) {
    request = post(name, args)
      .then((data) => {
        cache.set(key, { at: Date.now(), data });
        return data;
      })
      .finally(() => pending.delete(key));
    pending.set(key, request);
  }
  return (await request) as T;
}

interface Reply {
  result?: { structuredContent?: unknown; isError?: boolean; content?: { text?: string }[] };
  error?: { message?: string };
}

async function post(name: string, args: Record<string, unknown>): Promise<unknown> {
  const res = await requestUrl({
    url: ENDPOINT,
    method: "POST",
    contentType: "application/json",
    headers: {
      accept: "application/json, text/event-stream",
      "user-agent": `web3coverage-${SOURCE}/1.0`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    throw: false,
  }).catch(() => {
    throw new Error("No connection to web3coverage.");
  });
  if (res.status === 429) throw new Error("Too many requests, try again in a few minutes.");
  if (res.status < 200 || res.status >= 300) throw new Error(`web3coverage is unavailable (${res.status}).`);
  let body: Reply;
  try {
    body = res.json as Reply;
  } catch {
    throw new Error("Unexpected response from web3coverage.");
  }
  const data = body?.result?.structuredContent;
  if (body?.error || body?.result?.isError || !data) {
    throw new Error(body?.error?.message || body?.result?.content?.[0]?.text || "No data.");
  }
  return data;
}

export function tag(url: string, campaign: string): string {
  try {
    const u = new URL(url);
    u.searchParams.set("utm_source", SOURCE);
    u.searchParams.set("utm_medium", "addon");
    u.searchParams.set("utm_campaign", campaign);
    return u.toString();
  } catch {
    return url;
  }
}

export function usd(n: number | null | undefined): string {
  if (n === undefined || n === null) return "";
  if (n <= 0) return "$0";
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1) return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  // Four significant digits. toPrecision would print 3.215e-7 for very small prices.
  return `$${n.toFixed(Math.min(20, 3 - Math.floor(Math.log10(n))))}`;
}

export function pct(n: number | null | undefined): string {
  if (n === undefined || n === null) return "";
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
}

/** Parses the body of a web3-prices block: symbols separated by commas, spaces or new lines. */
export function parseSymbols(source: string): string[] {
  return source
    .split(/[\s,;]+/)
    .map((s) => s.trim().replace(/^\$/, "").toUpperCase())
    .filter((s) => /^[A-Z0-9]{1,15}$/.test(s))
    .slice(0, 50);
}

/** Reads "key: value" options from a block body, for example "limit: 5". */
export function parseOptions(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of source.split("\n")) {
    const m = line.match(/^\s*([a-z]+)\s*:\s*(.+?)\s*$/i);
    if (m) out[m[1].toLowerCase()] = m[2];
  }
  return out;
}

export function clampInt(value: string | undefined, def: number, min: number, max: number): number {
  const n = parseInt(value ?? "", 10);
  if (isNaN(n)) return def;
  return Math.min(max, Math.max(min, n));
}

export async function marketBrief(): Promise<string> {
  const [m, p, n] = await Promise.all([
    callTool<Market>("get_market_overview"),
    callTool<Prices>("get_crypto_prices", { symbols: ["BTC", "ETH", "SOL"] }),
    callTool<{ items: NewsItem[] }>("get_crypto_news", { limit: 5, lang: "en" }),
  ]);
  const now = new Date();
  const two = (v: number) => String(v).padStart(2, "0");
  const date = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const lines = [
    `## Crypto market brief, ${date}`,
    "",
    ...(m.total_market_cap_usd == null ? [] : [`- Total market cap: ${usd(m.total_market_cap_usd)}.`]),
    ...(m.btc_dominance_pct == null ? [] : [`- BTC dominance: ${m.btc_dominance_pct}%.`]),
    ...(m.fear_greed_index == null ? [] : [`- Fear and Greed index: ${m.fear_greed_index}.`]),
    ...p.coins
      .filter((c) => c.price_usd != null)
      .map((c) => `- ${c.symbol}: ${usd(c.price_usd)}${c.change_24h_pct == null ? "" : ` (${pct(c.change_24h_pct)} 24h)`}.`),
    "",
    "### Headlines",
    "",
    ...n.items.map((i) => `- [${i.headline.replace(/[[\]]/g, "")}](${tag(i.summary_url, "brief")}) (${i.outlet})`),
    "",
    `Source: [web3coverage](${tag(m.page, "brief")}).`,
    "",
  ];
  return lines.join("\n");
}
