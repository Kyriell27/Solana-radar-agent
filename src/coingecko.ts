/**
 * CoinGecko market-data provider.
 *
 * Live mode talks to the real CoinGecko API:
 *  - Analyst/pro keys: https://pro-api.coingecko.com/api/v3 (x-cg-pro-api-key)
 *  - Demo keys:        https://api.coingecko.com/api/v3     (x-cg-demo-api-key)
 *
 * Demo mode serves bundled recorded fixtures from /fixtures so the whole
 * product runs with zero setup. Fixture figures are labeled demo data.
 *
 * Onchain endpoints used (network id "solana"):
 *  - GET /onchain/networks/solana/trending_pools
 *  - GET /onchain/networks/solana/new_pools
 *  - GET /onchain/pools/megafilter?networks=solana...   (Analyst plan)
 *  - GET /onchain/networks/solana/tokens/{address}/info
 *  - GET /onchain/networks/solana/tokens/{address}/top_holders
 *  - GET /onchain/networks/solana/tokens/{address}/pools (fallback liquidity)
 * Core endpoints used:
 *  - GET /coins/categories
 *  - GET /simple/price?ids=...&vs_currencies=usd
 *  - GET /simple/token_price/solana?contract_addresses=...&vs_currencies=usd
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fixturesDir } from "./paths.js";
import type { RadarConfig } from "./config.js";
import type {
  CategoryComparable,
  HolderConcentration,
  PoolSnapshot,
  TokenInfo,
  TopHolder,
} from "./types.js";

const FIXTURES_DIR = fixturesDir();

export function num(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === "number" ? v : Number.parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

/** Parse a CoinGecko onchain pools response (trending/new/megafilter). */
export function parsePoolsResponse(
  json: any,
  via: PoolSnapshot["discoveredVia"],
  source: string,
): PoolSnapshot[] {
  const included = new Map<string, any>();
  for (const inc of json?.included ?? []) {
    if (inc?.id) included.set(inc.id, inc);
  }
  const pools: PoolSnapshot[] = [];
  for (const item of json?.data ?? []) {
    const a = item?.attributes ?? {};
    const baseRel = item?.relationships?.base_token?.data?.id as string | undefined;
    const baseToken = baseRel ? included.get(baseRel) : undefined;
    const baseAddr =
      str(baseToken?.attributes?.address) ??
      (baseRel ? baseRel.replace(/^solana_/, "") : null);
    if (!baseAddr) continue;
    const tx = a.transactions?.h24 ?? {};
    pools.push({
      poolAddress: str(a.address) ?? String(item.id ?? "").replace(/^solana_/, ""),
      poolName: str(a.name) ?? "Unknown pool",
      dexId: str(item?.relationships?.dex?.data?.id),
      baseTokenAddress: baseAddr,
      baseTokenSymbol: str(baseToken?.attributes?.symbol),
      baseTokenName: str(baseToken?.attributes?.name),
      priceUsd: num(a.base_token_price_usd),
      liquidityUsd: num(a.reserve_in_usd),
      fdvUsd: num(a.fdv_usd),
      marketCapUsd: num(a.market_cap_usd),
      volume24hUsd: num(a.volume_usd?.h24),
      volume1hUsd: num(a.volume_usd?.h1),
      priceChange1hPct: num(a.price_change_percentage?.h1),
      priceChange24hPct: num(a.price_change_percentage?.h24),
      buys24h: num(tx.buys),
      sells24h: num(tx.sells),
      poolCreatedAt: str(a.pool_created_at),
      discoveredVia: via,
      source,
    });
  }
  return pools;
}

/** Parse GET /onchain/networks/solana/tokens/{address}/info */
export function parseTokenInfo(json: any, source: string): TokenInfo | null {
  const a = json?.data?.attributes;
  if (!a) return null;
  const cats = Array.isArray(a.categories)
    ? a.categories.filter((c: unknown) => typeof c === "string")
    : [];
  return {
    address: str(a.address) ?? "",
    name: str(a.name),
    symbol: str(a.symbol),
    decimals: num(a.decimals),
    coingeckoCoinId: str(a.coingecko_coin_id),
    priceUsd: num(a.price_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    totalReserveUsd: num(a.total_reserve_in_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    gtScore: num(a.gt_score),
    categories: cats,
    source,
  };
}

/** Parse GET /onchain/networks/solana/tokens/{address}/top_holders */
export function parseTopHolders(json: any, source: string): HolderConcentration | null {
  // Live Analyst shape: data.attributes.holders[] {rank,address,label,amount,percentage}
  // Recorded-fixture shape: data[] rows with attributes{address,amount,percentage}
  const liveRows = json?.data?.attributes?.holders;
  const rows = Array.isArray(liveRows) ? liveRows : json?.data;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const parsed = rows.map((r: any) => ({
    address: str(r?.address ?? r?.attributes?.address) ?? "",
    amountUi: num(r?.amount ?? r?.attributes?.amount),
    percentage: num(r?.percentage ?? r?.attributes?.percentage),
    label: typeof r?.label === "string" ? r.label : null,
  }));
  // LP pool positions are locked liquidity, not dump-risk wallets; the live
  // API labels them "LP". Exclude them from concentration figures.
  const holders: TopHolder[] = parsed
    .filter((h) => h.label !== "LP")
    .map(({ label: _label, ...h }) => h);
  const pcts = holders.map((h) => h.percentage).filter((p): p is number => p !== null);
  return {
    topHolders: holders,
    top1Pct: pcts.length ? Math.max(...pcts) : null,
    top10Pct: pcts.length ? pcts.slice(0, 10).reduce((s, p) => s + p, 0) : null,
    holderCountEstimate: null,
    source,
  };
}

/** Parse GET /coins/categories into comparable rows for the given category ids. */
export function parseCategories(json: any, wantedIds: string[], source: string): CategoryComparable[] {
  if (!Array.isArray(json)) return [];
  const wanted = new Set(wantedIds);
  return json
    .filter((c: any) => wanted.has(c?.id))
    .map((c: any) => ({
      categoryId: String(c.id),
      categoryName: str(c.name) ?? String(c.id),
      marketCapChange24hPct: num(c.market_cap_change_24h),
      volume24hUsd: num(c.volume_24h),
      topCoins: Array.isArray(c.top_3_coins) ? c.top_3_coins.slice(0, 3) : [],
      source,
    }));
}

export interface MarketDataProvider {
  readonly demoData: boolean;
  getTrendingPools(): Promise<PoolSnapshot[]>;
  getNewPools(): Promise<PoolSnapshot[]>;
  getMegafilterPools(): Promise<PoolSnapshot[]>;
  getTokenInfo(address: string): Promise<TokenInfo | null>;
  getTopHolders(address: string): Promise<HolderConcentration | null>;
  getCategoryComparables(categoryIds: string[]): Promise<CategoryComparable[]>;
  getSolPriceUsd(): Promise<{ priceUsd: number | null; source: string }>;
  getTokenPricesUsd(addresses: string[]): Promise<Map<string, { priceUsd: number | null; source: string }>>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class LiveCoinGeckoProvider implements MarketDataProvider {
  readonly demoData = false;
  constructor(private cfg: RadarConfig) {}

  private async get(path: string): Promise<any> {
    const url = `${this.cfg.coingeckoBaseUrl}${path}`;
    const headers: Record<string, string> = { accept: "application/json" };
    if (this.cfg.coingeckoApiKey) {
      headers[this.cfg.coingeckoPlan === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] =
        this.cfg.coingeckoApiKey;
    }
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
        if (res.status === 429 || res.status >= 500) {
          lastError = new Error(`CoinGecko HTTP ${res.status} for ${path}`);
          await sleep(800 * 2 ** attempt);
          continue;
        }
        if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status} for ${path}`);
        return await res.json();
      } catch (err) {
        lastError = err;
        await sleep(500 * 2 ** attempt);
      }
    }
    throw lastError instanceof Error ? lastError : new Error(`CoinGecko request failed: ${path}`);
  }

  async getTrendingPools(): Promise<PoolSnapshot[]> {
    const src = "CoinGecko GET /onchain/networks/solana/trending_pools";
    return parsePoolsResponse(await this.get("/onchain/networks/solana/trending_pools"), "trending_pools", src);
  }

  async getNewPools(): Promise<PoolSnapshot[]> {
    const src = "CoinGecko GET /onchain/networks/solana/new_pools";
    return parsePoolsResponse(await this.get("/onchain/networks/solana/new_pools"), "new_pools", src);
  }

  async getMegafilterPools(): Promise<PoolSnapshot[]> {
    // Megafilter is an Analyst-plan endpoint; degrade gracefully when unavailable.
    const src = "CoinGecko GET /onchain/pools/megafilter (networks=solana)";
    try {
      const q = new URLSearchParams({
        networks: "solana",
        sort: "h24_volume_usd_desc",
        pool_created_hour_min: "0",
        pool_created_hour_max: "72",
        reserve_in_usd_min: "10000",
      });
      return parsePoolsResponse(await this.get(`/onchain/pools/megafilter?${q}`), "megafilter", src);
    } catch {
      return [];
    }
  }

  async getTokenInfo(address: string): Promise<TokenInfo | null> {
    const src = `CoinGecko GET /onchain/networks/solana/tokens/${address}/info`;
    try {
      return parseTokenInfo(await this.get(`/onchain/networks/solana/tokens/${address}/info`), src);
    } catch {
      return null;
    }
  }

  async getTopHolders(address: string): Promise<HolderConcentration | null> {
    const src = `CoinGecko GET /onchain/networks/solana/tokens/${address}/top_holders`;
    try {
      return parseTopHolders(await this.get(`/onchain/networks/solana/tokens/${address}/top_holders`), src);
    } catch {
      return null;
    }
  }

  async getCategoryComparables(categoryIds: string[]): Promise<CategoryComparable[]> {
    if (categoryIds.length === 0) return [];
    const src = "CoinGecko GET /coins/categories";
    try {
      return parseCategories(await this.get("/coins/categories"), categoryIds, src);
    } catch {
      return [];
    }
  }

  async getSolPriceUsd(): Promise<{ priceUsd: number | null; source: string }> {
    const src = "CoinGecko GET /simple/price?ids=solana&vs_currencies=usd";
    try {
      const json = await this.get("/simple/price?ids=solana&vs_currencies=usd");
      return { priceUsd: num(json?.solana?.usd), source: src };
    } catch {
      return { priceUsd: null, source: src };
    }
  }

  async getTokenPricesUsd(addresses: string[]): Promise<Map<string, { priceUsd: number | null; source: string }>> {
    const out = new Map<string, { priceUsd: number | null; source: string }>();
    if (addresses.length === 0) return out;
    const src = "CoinGecko GET /simple/token_price/solana";
    try {
      const q = new URLSearchParams({ contract_addresses: addresses.join(","), vs_currencies: "usd" });
      const json = await this.get(`/simple/token_price/solana?${q}`);
      for (const addr of addresses) {
        // Solana addresses are case-sensitive base58 and the live API returns
        // them case-preserved; recorded fixtures key them lowercased.
        const hit = json?.[addr] ?? json?.[addr.toLowerCase()];
        out.set(addr, { priceUsd: num(hit?.usd), source: src });
      }
    } catch {
      for (const addr of addresses) out.set(addr, { priceUsd: null, source: src });
    }
    return out;
  }
}

function loadFixture(name: string): any {
  return JSON.parse(readFileSync(join(FIXTURES_DIR, name), "utf8"));
}

export class FixtureCoinGeckoProvider implements MarketDataProvider {
  readonly demoData = true;
  private tokens = loadFixture("tokens.json");
  private topHolders = loadFixture("top_holders.json");
  private categories = loadFixture("categories.json");
  private simplePrice = loadFixture("simple_price.json");
  private tokenPrice = loadFixture("token_price.json");

  async getTrendingPools(): Promise<PoolSnapshot[]> {
    return parsePoolsResponse(loadFixture("trending_pools.json"), "trending_pools",
      "DEMO fixture: recorded CoinGecko GET /onchain/networks/solana/trending_pools");
  }

  async getNewPools(): Promise<PoolSnapshot[]> {
    return parsePoolsResponse(loadFixture("new_pools.json"), "new_pools",
      "DEMO fixture: recorded CoinGecko GET /onchain/networks/solana/new_pools");
  }

  async getMegafilterPools(): Promise<PoolSnapshot[]> {
    return parsePoolsResponse(loadFixture("megafilter.json"), "megafilter",
      "DEMO fixture: recorded CoinGecko GET /onchain/pools/megafilter");
  }

  async getTokenInfo(address: string): Promise<TokenInfo | null> {
    const raw = this.tokens[address];
    if (!raw) return null;
    return parseTokenInfo(raw, `DEMO fixture: recorded CoinGecko GET /onchain/networks/solana/tokens/${address}/info`);
  }

  async getTopHolders(address: string): Promise<HolderConcentration | null> {
    const raw = this.topHolders[address];
    if (!raw) return null;
    return parseTopHolders(raw, `DEMO fixture: recorded CoinGecko GET /onchain/networks/solana/tokens/${address}/top_holders`);
  }

  async getCategoryComparables(categoryIds: string[]): Promise<CategoryComparable[]> {
    return parseCategories(this.categories, categoryIds, "DEMO fixture: recorded CoinGecko GET /coins/categories");
  }

  async getSolPriceUsd(): Promise<{ priceUsd: number | null; source: string }> {
    return { priceUsd: num(this.simplePrice?.solana?.usd), source: "DEMO fixture: recorded CoinGecko GET /simple/price" };
  }

  async getTokenPricesUsd(addresses: string[]): Promise<Map<string, { priceUsd: number | null; source: string }>> {
    const out = new Map<string, { priceUsd: number | null; source: string }>();
    for (const addr of addresses) {
      out.set(addr, {
        priceUsd: num((this.tokenPrice?.[addr] ?? this.tokenPrice?.[addr.toLowerCase()])?.usd),
        source: "DEMO fixture: recorded CoinGecko GET /simple/token_price/solana",
      });
    }
    return out;
  }
}

export function createMarketDataProvider(cfg: RadarConfig): MarketDataProvider {
  return cfg.demoMode ? new FixtureCoinGeckoProvider() : new LiveCoinGeckoProvider(cfg);
}
