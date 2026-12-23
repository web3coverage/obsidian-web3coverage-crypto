// Offline tests: the real plugin code runs on canned answers, no network. Run: node test/offline.mjs
import esbuild from "esbuild";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
process.env.TZ = "America/New_York";
const require = createRequire(import.meta.url);

class El {
  constructor(tag, o = {}) { this.tag = tag; this.cls = o.cls || ""; this.text = o.text ?? ""; this.href = o.href; this.kids = []; }
  createEl(tag, o) { const e = new El(tag, o); this.kids.push(e); return e; }
  createDiv(o) { return this.createEl("div", o); }
  createSpan(o) { return this.createEl("span", o); }
  empty() { this.kids = []; this.text = ""; }
  all(tag) { return this.kids.flatMap((k) => [...(k.tag === tag ? [k] : []), ...k.all(tag)]); }
  str() { return [this.text, ...this.kids.map((k) => k.str())].filter(Boolean).join(" | "); }
}
let reply, calls = [];
const notices = [];
globalThis.__obsidian = {
  Plugin: class { blocks = {}; commands = []; registerMarkdownCodeBlockProcessor(n, f) { this.blocks[n] = f; } addCommand(c) { this.commands.push(c); } },
  Notice: class { constructor(t) { notices.push(t); } },
  requestUrl: async (o) => { const b = JSON.parse(o.body); calls.push(b.params); await new Promise((r) => setTimeout(r, 5)); return reply(b.params); },
};
const out = await esbuild.build({ entryPoints: [fileURLToPath(new URL("../src/main.ts", import.meta.url))], bundle: true, write: false, format: "cjs", target: "es2018",
  plugins: [{ name: "o", setup(b) { b.onResolve({ filter: /^obsidian$/ }, () => ({ path: "o", namespace: "o" })); b.onLoad({ filter: /.*/, namespace: "o" }, () => ({ contents: "module.exports = globalThis.__obsidian" })); } }] });
const load = async () => { const m = { exports: {} }; new Function("module", "exports", "require", out.outputFiles[0].text)(m, m.exports, require); const p = new m.exports.default(); await p.onload(); calls = []; return p; };
const ok = (d) => ({ status: 200, json: { result: { structuredContent: d } } });
const coin = (o) => ({ symbol: "BTC", name: "Bitcoin", price_usd: 45332.5, change_24h_pct: 1.34, market_cap_usd: 9e11, url: "https://web3coverage.com/en/coin/bitcoin?utm_source=mcp", ...o });
const render = async (name, src) => { const p = await load(); const el = new El("div"); await p.blocks[name](src, el, {}); return el; };
let bad = 0;
const t = async (name, f) => { try { const r = await f(); if (r !== true) throw new Error(String(r)); console.log("ok   " + name); } catch (e) { bad++; console.log("FAIL " + name + ": " + e.message); } };

await t("prices keep two decimals", async () => { reply = () => ok({ coins: [coin()] }); const s = (await render("web3-prices", "BTC")).str(); return s.includes("$45,332.50") || s; });
await t("tiny prices have no exponent", async () => { reply = () => ok({ coins: [coin({ price_usd: 3.215e-7 })] }); const s = (await render("web3-prices", "BTC")).str(); return s.includes("$0.0000003215") || s; });
await t("missing 24h change is not coloured", async () => { reply = () => ok({ coins: [coin({ change_24h_pct: null })] }); const e = await render("web3-prices", "BTC"); const c = e.all("td")[2].cls; return !/up|down/.test(c) || c; });
await t("$BTC is accepted", async () => { reply = () => ok({ coins: [coin()] }); await render("web3-prices", "$BTC, $eth"); return JSON.stringify(calls[0].arguments) === '{"symbols":["BTC","ETH"]}' || JSON.stringify(calls[0]); });
await t("unlock without share or symbol has no null", async () => { reply = () => ok({ unlocks: [{ token: "Foo", symbol: null, date_utc: "2027-01-01T00:00:00.000Z", value_usd: null, pct_of_supply: null }] }); const s = (await render("web3-unlocks", "")).str(); return (!s.includes("null") && s.includes("Foo")) || s; });
await t("unlock date is the UTC date", async () => { reply = () => ok({ unlocks: [{ token: "Foo", symbol: "FOO", date_utc: "2027-01-01T00:00:00.000Z", value_usd: 1e6, pct_of_supply: 1 }] }); const e = await render("web3-unlocks", ""); const d = e.all("td")[1].text; return d === "1/1/2027" || d; });
await t("limits match the server", async () => { reply = () => ok({ unlocks: [], items: [] }); const p = await load(); await p.blocks["web3-unlocks"]("days: 90", new El("div")); await p.blocks["web3-news"]("limit: 50", new El("div")); return (calls[0].arguments.days === 60 && calls[1].arguments.limit === 30) || JSON.stringify(calls); });
await t("same block twice sends one request", async () => { reply = () => ok({ coins: [coin()] }); const p = await load(); await Promise.all([1, 2, 3].map(() => p.blocks["web3-prices"]("BTC", new El("div"), {}))); return calls.length === 1 || "requests: " + calls.length; });
await t("a failed request is not cached", async () => { const p = await load(); reply = () => ({ status: 500, json: {} }); const a = new El("div"); await p.blocks["web3-prices"]("BTC", a, {}); reply = () => ok({ coins: [coin()] }); const b = new El("div"); await p.blocks["web3-prices"]("BTC", b, {}); return (a.str().includes("unavailable (500)") && b.str().includes("BTC")) || a.str() + " // " + b.str(); });
await t("429 message", async () => { reply = () => ({ status: 429, json: {} }); const s = (await render("web3-prices", "")).str(); return s.includes("Too many requests") || s; });
await t("no network gives a clear message", async () => { reply = () => { throw new Error("net::ERR_INTERNET_DISCONNECTED"); }; const s = (await render("web3-prices", "")).str(); return s.includes("No connection") || s; });
await t("html instead of json gives a clear message", async () => { reply = () => ({ status: 200, get json() { return JSON.parse("<html>"); } }); const s = (await render("web3-prices", "")).str(); return s.includes("Unexpected response") || s; });
await t("tool error text is shown", async () => { reply = () => ({ status: 200, json: { result: { isError: true, content: [{ type: "text", text: "Error: data unavailable" }] } } }); const s = (await render("web3-prices", "")).str(); return s.includes("data unavailable") || s; });
await t("brief without index and dominance has no null", async () => {
  reply = (p) => ok(p.name === "get_market_overview" ? { total_market_cap_usd: 1.7e12, btc_dominance_pct: null, fear_greed_index: null, page: "https://web3coverage.com/en/charts" } : p.name === "get_crypto_news" ? { items: [] } : { coins: [coin({ change_24h_pct: null })] });
  const p = await load(); let text = ""; await p.commands[0].editorCallback({ replaceSelection: (x) => { text = x; } }); return (text && !/null|\(\s*24h\)/.test(text)) || text; });
await t("brief uses the local date", async () => {
  reply = (p) => ok(p.name === "get_crypto_news" ? { items: [] } : p.name === "get_market_overview" ? { total_market_cap_usd: 1, btc_dominance_pct: 1, fear_greed_index: 1, page: "" } : { coins: [] });
  const p = await load(); const D = Date; globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super("2026-12-23T03:00:00Z"); } };
  let text = ""; try { await p.commands[0].editorCallback({ replaceSelection: (x) => { text = x; } }); } finally { globalThis.Date = D; } return text.includes("2026-12-22") || text.split("\n")[0]; });
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
