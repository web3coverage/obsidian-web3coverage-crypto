import { Editor, MarkdownPostProcessorContext, Notice, Plugin } from "obsidian";
import {
  Coin,
  NewsItem,
  Prices,
  Unlock,
  callTool,
  clampInt,
  marketBrief,
  parseOptions,
  parseSymbols,
  pct,
  tag,
  usd,
} from "./api";

export default class Web3coverageCryptoPlugin extends Plugin {
  async onload() {
    this.registerMarkdownCodeBlockProcessor("web3-prices", (source, el, ctx) => this.renderPrices(source, el, ctx));
    this.registerMarkdownCodeBlockProcessor("web3-news", (source, el) => this.renderNews(source, el));
    this.registerMarkdownCodeBlockProcessor("web3-unlocks", (source, el) => this.renderUnlocks(source, el));

    this.addCommand({
      id: "insert-market-brief",
      name: "Insert market brief",
      editorCallback: async (editor: Editor) => {
        try {
          const text = await marketBrief();
          editor.replaceSelection(text);
        } catch (e) {
          new Notice(`web3coverage: ${(e as Error).message}`);
        }
      },
    });
  }

  private loading(el: HTMLElement): HTMLElement {
    const box = el.createDiv({ cls: "web3coverage-block" });
    box.createDiv({ cls: "web3coverage-muted", text: "Loading data from web3coverage..." });
    return box;
  }

  private error(box: HTMLElement, e: unknown) {
    box.empty();
    box.createDiv({ cls: "web3coverage-error", text: `web3coverage: ${(e as Error).message}` });
  }

  private footer(box: HTMLElement, url: string, campaign: string) {
    const f = box.createDiv({ cls: "web3coverage-footer" });
    f.createSpan({ text: "Data: " });
    f.createEl("a", { text: "web3coverage", href: tag(url, campaign) });
  }

  private async renderPrices(source: string, el: HTMLElement, _ctx: MarkdownPostProcessorContext) {
    const box = this.loading(el);
    try {
      const symbols = parseSymbols(source.replace(/limit\s*:\s*\d+/i, ""));
      const opts = parseOptions(source);
      const data = symbols.length
        ? await callTool<Prices>("get_crypto_prices", { symbols })
        : await callTool<Prices>("get_crypto_prices", { limit: clampInt(opts.limit, 10, 1, 100) });
      box.empty();
      const table = box.createEl("table", { cls: "web3coverage-table" });
      const head = table.createEl("thead").createEl("tr");
      for (const h of ["Coin", "Price", "24h", "Market cap"]) head.createEl("th", { text: h });
      const body = table.createEl("tbody");
      data.coins.forEach((c: Coin) => {
        const tr = body.createEl("tr");
        const name = tr.createEl("td");
        name.createEl("a", { text: c.symbol, href: tag(c.url, "prices"), title: c.name });
        tr.createEl("td", { text: usd(c.price_usd), cls: "web3coverage-num" });
        tr.createEl("td", {
          text: pct(c.change_24h_pct),
          cls: `web3coverage-num${c.change_24h_pct == null ? "" : c.change_24h_pct >= 0 ? " web3coverage-up" : " web3coverage-down"}`,
        });
        tr.createEl("td", { text: usd(c.market_cap_usd), cls: "web3coverage-num" });
      });
      if (data.not_found && data.not_found.length) {
        box.createDiv({ cls: "web3coverage-muted", text: `Not found: ${data.not_found.join(", ")}.` });
      }
      this.footer(box, data.page || "https://web3coverage.com/en/charts", "prices");
    } catch (e) {
      this.error(box, e);
    }
  }

  private async renderNews(source: string, el: HTMLElement) {
    const box = this.loading(el);
    try {
      const opts = parseOptions(source);
      const lang = opts.lang === "ru" ? "ru" : "en";
      const data = await callTool<{ items: NewsItem[] }>("get_crypto_news", { limit: clampInt(opts.limit, 10, 1, 30), lang });
      box.empty();
      const list = box.createEl("ul", { cls: "web3coverage-news" });
      data.items.forEach((n) => {
        const li = list.createEl("li");
        li.createEl("a", { text: n.headline, href: tag(n.summary_url, "news") });
        li.createSpan({ cls: "web3coverage-muted", text: ` ${n.outlet}, ${new Date(n.published_utc).toLocaleString()}` });
      });
      this.footer(box, `https://web3coverage.com/${lang}/`, "news");
    } catch (e) {
      this.error(box, e);
    }
  }

  private async renderUnlocks(source: string, el: HTMLElement) {
    const box = this.loading(el);
    try {
      const opts = parseOptions(source);
      const data = await callTool<{ unlocks: Unlock[]; page: string; window_days: number }>("get_token_unlocks", {
        days: clampInt(opts.days, 30, 1, 60),
        limit: clampInt(opts.limit, 10, 1, 50),
      });
      box.empty();
      const table = box.createEl("table", { cls: "web3coverage-table" });
      const head = table.createEl("thead").createEl("tr");
      for (const h of ["Token", "Date (UTC)", "Value", "Supply"]) head.createEl("th", { text: h });
      const body = table.createEl("tbody");
      data.unlocks
        .slice()
        .sort((a, b) => a.date_utc.localeCompare(b.date_utc))
        .forEach((u) => {
          const tr = body.createEl("tr");
          tr.createEl("td", { text: u.symbol || u.token, title: u.token });
          tr.createEl("td", { text: new Date(u.date_utc).toLocaleDateString(undefined, { timeZone: "UTC" }) });
          tr.createEl("td", { text: usd(u.value_usd), cls: "web3coverage-num" });
          tr.createEl("td", { text: u.pct_of_supply == null ? "" : `${u.pct_of_supply}%`, cls: "web3coverage-num" });
        });
      this.footer(box, data.page || "https://web3coverage.com/en/unlocks", "unlocks");
    } catch (e) {
      this.error(box, e);
    }
  }
}

