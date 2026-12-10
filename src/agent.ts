/**
 * Radar agent — one autonomous scan cycle:
 *
 *  1. SCAN     trending + new + megafilter Solana pools (CoinGecko onchain)
 *  2. DILIGENCE per token: CoinGecko token info + top holders + categories,
 *              Solana RPC mint security + largest accounts
 *  3. SCORE    transparent rule-based risk score (see scoring.ts)
 *  4. ACT      alerts (new pools passing filters, sharp moves with a
 *              data-grounded "why", risk flags), paper-portfolio decisions,
 *              wallet watch revaluation
 *  5. PERSIST  state to data/state.json for the dashboard
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fixturesDir } from "./paths.js";
import type { RadarConfig } from "./config.js";
import type { MarketDataProvider } from "./coingecko.js";
import type { SolanaProvider } from "./solana.js";
import { toWalletHoldings } from "./solana.js";
import { poolAgeHours, scoreToken, verdictFor } from "./scoring.js";
import { evaluateEntries, evaluateExits } from "./paper.js";
import type {
  Alert,
  PoolSnapshot,
  RadarState,
  TokenMemo,
  WalletWatch,
} from "./types.js";

const FIXTURES_DIR = fixturesDir();

/**
 * Clock. Live mode uses wall-clock time. Demo mode anchors to the fixture
 * recording time (plus 15 minutes per scan) so pool ages and hold times in
 * the recorded snapshot stay coherent instead of drifting with real time.
 */
export function radarNow(cfg: RadarConfig, scanCount: number): Date {
  if (!cfg.demoMode) return new Date();
  try {
    const meta = JSON.parse(readFileSync(join(FIXTURES_DIR, "meta.json"), "utf8"));
    const base = Date.parse(meta.recordedAt);
    if (Number.isFinite(base)) return new Date(base + scanCount * 15 * 60_000);
  } catch {
    // fall through
  }
  return new Date();
}

export function demoWalletAddress(): string | null {
  try {
    const meta = JSON.parse(readFileSync(join(FIXTURES_DIR, "meta.json"), "utf8"));
    return typeof meta.demoWallet === "string" ? meta.demoWallet : null;
  } catch {
    return null;
  }
}

interface Candidate {
  tokenAddress: string;
  bestPool: PoolSnapshot;
  vias: Set<PoolSnapshot["discoveredVia"]>;
}

function mergeCandidates(pools: PoolSnapshot[]): Candidate[] {
  const byToken = new Map<string, Candidate>();
  for (const pool of pools) {
    const existing = byToken.get(pool.baseTokenAddress);
    if (!existing) {
      byToken.set(pool.baseTokenAddress, {
        tokenAddress: pool.baseTokenAddress,
        bestPool: pool,
        vias: new Set([pool.discoveredVia]),
      });
    } else {
      existing.vias.add(pool.discoveredVia);
      if ((pool.liquidityUsd ?? 0) > (existing.bestPool.liquidityUsd ?? 0)) {
        existing.bestPool = pool;
      }
    }
  }
  return [...byToken.values()];
}

async function buildMemo(
  candidate: Candidate,
  market: MarketDataProvider,
  solana: SolanaProvider,
  now: Date,
  demoData: boolean,
): Promise<TokenMemo> {
  const addr = candidate.tokenAddress;
  const [tokenInfo, security] = await Promise.all([
    market.getTokenInfo(addr),
    solana.getMintSecurity(addr),
  ]);

  // Holder concentration: CoinGecko top_holders first, Solana RPC as cross-check/fallback.
  let holders = await market.getTopHolders(addr);
  if (!holders) {
    holders = await solana.getHolderConcentration(addr, security?.supplyUi ?? null);
  }

  const comparables = tokenInfo
    ? await market.getCategoryComparables(tokenInfo.categories)
    : [];

  const risk = scoreToken({ pool: candidate.bestPool, tokenInfo, holders, security, now });
  const symbol = tokenInfo?.symbol ?? candidate.bestPool.baseTokenSymbol;
  return {
    tokenAddress: addr,
    symbol,
    name: tokenInfo?.name ?? candidate.bestPool.baseTokenName,
    generatedAt: now.toISOString(),
    demoData,
    pool: candidate.bestPool,
    tokenInfo,
    holders,
    security,
    comparables,
    risk,
    verdict: verdictFor(risk, symbol),
  };
}

let alertSeq = 0;
function alertId(now: Date): string {
  alertSeq += 1;
  return `alert-${now.getTime()}-${alertSeq}`;
}

function fmtUsd(n: number | null): string {
  if (n === null) return "unknown";
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(4)}`;
}

function sharpMoveExplanation(memo: TokenMemo): { explanation: string; evidence: Alert["evidence"] } {
  const pool = memo.pool;
  const evidence: Alert["evidence"] = [];
  const parts: string[] = [];
  const ch24 = pool?.priceChange24hPct ?? null;
  const ch1 = pool?.priceChange1hPct ?? null;
  const dir = (ch24 ?? ch1 ?? 0) >= 0 ? "up" : "down";
  parts.push(
    `${memo.symbol ?? "Token"} is ${dir} ${ch24 !== null ? `${Math.abs(ch24).toFixed(1)}% in 24h` : ""}${ch1 !== null ? ` (${ch1 >= 0 ? "+" : ""}${ch1.toFixed(1)}% in the last hour)` : ""}.`,
  );
  if (pool) {
    evidence.push({ label: "24h price change", value: `${(ch24 ?? 0).toFixed(1)}%`, source: pool.source });
    evidence.push({ label: "1h price change", value: `${(ch1 ?? 0).toFixed(1)}%`, source: pool.source });
  }
  // Category context: is the whole category moving, or just this token?
  for (const comp of memo.comparables) {
    if (comp.marketCapChange24hPct !== null) {
      const cat = comp.marketCapChange24hPct;
      parts.push(
        `Its ${comp.categoryName} category moved ${cat >= 0 ? "+" : ""}${cat.toFixed(1)}% in 24h, so ${Math.abs((ch24 ?? 0) - cat) > 25 ? "most of this move is token-specific rather than category-wide" : "the move broadly tracks its category"}.`,
      );
      evidence.push({ label: `${comp.categoryName} category 24h`, value: `${cat.toFixed(1)}%`, source: comp.source });
    }
  }
  // Pool activity: volume pace and buy/sell balance.
  if (pool?.volume1hUsd != null && pool?.volume24hUsd != null && pool.volume24hUsd > 0) {
    const pace = pool.volume1hUsd / (pool.volume24hUsd / 24);
    parts.push(`Trading pace is ${pace.toFixed(1)}× the 24h hourly average (${fmtUsd(pool.volume1hUsd)} in the last hour vs ${fmtUsd(pool.volume24hUsd)} over 24h).`);
    evidence.push({ label: "Volume pace (1h vs 24h avg)", value: `${pace.toFixed(1)}×`, source: pool.source });
  }
  if (pool?.buys24h != null && pool?.sells24h != null) {
    parts.push(`24h flow: ${pool.buys24h.toLocaleString("en-US")} buys vs ${pool.sells24h.toLocaleString("en-US")} sells (${pool.buys24h >= pool.sells24h ? "net buying pressure" : "net selling pressure"}).`);
    evidence.push({ label: "Buys vs sells (24h)", value: `${pool.buys24h} buys / ${pool.sells24h} sells`, source: pool.source });
  }
  if (pool?.liquidityUsd != null) {
    evidence.push({ label: "Liquidity", value: fmtUsd(pool.liquidityUsd), source: pool.source });
  }
  evidence.push({ label: "Radar risk score", value: `${memo.risk.score}/100 (grade ${memo.risk.grade})`, source: "Radar scoring rules" });
  return { explanation: parts.join(" "), evidence };
}

function generateAlerts(
  memos: TokenMemo[],
  viasByToken: Map<string, Set<PoolSnapshot["discoveredVia"]>>,
  now: Date,
  demoData: boolean,
): Alert[] {
  const alerts: Alert[] = [];
  for (const memo of memos) {
    const vias = viasByToken.get(memo.tokenAddress) ?? new Set();
    const ageH = poolAgeHours(memo.pool, now);
    // "New" means discovered in new_pools or a genuinely young pool (<72h);
    // megafilter alone does not make an old pool new.
    const isNew = vias.has("new_pools") || (ageH !== null && ageH < 72);
    const liq = memo.pool?.liquidityUsd ?? null;

    if (isNew && memo.risk.score >= 70 && (liq ?? 0) >= 50_000) {
      alerts.push({
        id: alertId(now), kind: "new_pool_passed_filters", createdAt: now.toISOString(),
        tokenAddress: memo.tokenAddress, symbol: memo.symbol,
        title: `New Solana pool passed Radar's filters: ${memo.symbol ?? memo.tokenAddress}`,
        explanation: `${memo.symbol ?? "Token"} launched recently and already clears Radar's safety bar (score ${memo.risk.score}/100, liquidity ${fmtUsd(liq)}, top-10 holders ${memo.holders?.top10Pct?.toFixed(1) ?? "unknown"}%). ${memo.verdict}`,
        evidence: [
          { label: "Risk score", value: `${memo.risk.score}/100`, source: "Radar scoring rules" },
          { label: "Liquidity", value: fmtUsd(liq), source: memo.pool?.source ?? "" },
          { label: "Pool created", value: memo.pool?.poolCreatedAt ?? "unknown", source: memo.pool?.source ?? "" },
        ],
        demoData,
      });
    }

    const ch1 = memo.pool?.priceChange1hPct ?? null;
    const ch24 = memo.pool?.priceChange24hPct ?? null;
    if ((ch1 !== null && Math.abs(ch1) >= 15) || (ch24 !== null && Math.abs(ch24) >= 50)) {
      const { explanation, evidence } = sharpMoveExplanation(memo);
      alerts.push({
        id: alertId(now), kind: "sharp_move", createdAt: now.toISOString(),
        tokenAddress: memo.tokenAddress, symbol: memo.symbol,
        title: `Sharp move: ${memo.symbol ?? memo.tokenAddress} ${ch24 !== null ? `${ch24 >= 0 ? "+" : ""}${ch24.toFixed(1)}% (24h)` : ""}`,
        explanation, evidence, demoData,
      });
    }

    if (memo.risk.score < 35 || (isNew && memo.security?.mintAuthority)) {
      const worst = [...memo.risk.components].filter((x) => x.delta < 0).sort((a, b) => a.delta - b.delta)[0];
      alerts.push({
        id: alertId(now), kind: "risk_flag", createdAt: now.toISOString(),
        tokenAddress: memo.tokenAddress, symbol: memo.symbol,
        title: `Risk flag: ${memo.symbol ?? memo.tokenAddress} scores ${memo.risk.score}/100`,
        explanation: `${memo.verdict} ${worst ? `Largest single factor: ${worst.evidence}.` : ""}`,
        evidence: memo.risk.components
          .filter((x) => x.delta < 0)
          .slice(0, 4)
          .map((x) => ({ label: x.rule, value: `${x.delta} pts — ${x.evidence}`, source: x.source })),
        demoData,
      });
    }
  }
  return alerts;
}

async function buildWalletWatch(
  walletAddress: string,
  market: MarketDataProvider,
  solana: SolanaProvider,
  memos: TokenMemo[],
  now: Date,
  demoData: boolean,
): Promise<WalletWatch> {
  const [balances, solPrice] = await Promise.all([
    solana.getWalletBalances(walletAddress),
    market.getSolPriceUsd(),
  ]);
  const mintAddrs = balances.holdings.map((h) => h.mintAddress);
  const prices = await market.getTokenPricesUsd(mintAddrs);
  const symbols = new Map<string, string | null>();
  for (const memo of memos) symbols.set(memo.tokenAddress, memo.symbol);
  for (const addr of mintAddrs) {
    if (!symbols.has(addr)) {
      const info = await market.getTokenInfo(addr);
      symbols.set(addr, info?.symbol ?? null);
      if (info?.priceUsd != null && prices.get(addr)?.priceUsd == null) {
        prices.set(addr, { priceUsd: info.priceUsd, source: info.source });
      }
    }
  }
  const holdings = toWalletHoldings(balances.holdings, prices, symbols);
  const solValue = balances.solBalance !== null && solPrice.priceUsd !== null
    ? balances.solBalance * solPrice.priceUsd
    : null;
  const holdingsValue = holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0);
  return {
    walletAddress,
    solBalance: balances.solBalance,
    solPriceUsd: solPrice.priceUsd,
    solValueUsd: solValue,
    holdings,
    totalValueUsd: solValue !== null ? solValue + holdingsValue : null,
    checkedAt: now.toISOString(),
    demoData,
    source: `${balances.source}; prices: ${solPrice.source}`,
  };
}

export interface ScanSummary {
  scannedTokens: number;
  newAlerts: number;
  paperDecisions: number;
  demoData: boolean;
  at: string;
}

export async function runScanCycle(
  cfg: RadarConfig,
  market: MarketDataProvider,
  solana: SolanaProvider,
  state: RadarState,
): Promise<{ state: RadarState; summary: ScanSummary }> {
  const now = radarNow(cfg, state.scanCount);
  const demoData = cfg.demoMode;

  // 1) SCAN
  const [trending, fresh, mega] = await Promise.all([
    market.getTrendingPools(),
    market.getNewPools(),
    market.getMegafilterPools(),
  ]);
  const candidates = mergeCandidates([...trending, ...fresh, ...mega]);
  const viasByToken = new Map(candidates.map((c) => [c.tokenAddress, c.vias]));

  // 2) DILIGENCE + 3) SCORE
  // Bounded concurrency: each memo is independent network work (CoinGecko +
  // Solana RPC). Results are collected in candidate order so downstream
  // sorting and decisions stay deterministic.
  const memoSlots: TokenMemo[] = new Array(candidates.length);
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(5, candidates.length) }, async () => {
    while (nextIdx < candidates.length) {
      const i = nextIdx++;
      memoSlots[i] = await buildMemo(candidates[i], market, solana, now, demoData);
    }
  });
  await Promise.all(workers);
  const memos: TokenMemo[] = memoSlots;
  memos.sort((a, b) => b.risk.score - a.risk.score);
  const memoMap = new Map(memos.map((m) => [m.tokenAddress, m]));

  // 4a) ALERTS (dedupe against the previous scan's alert keys)
  const prevAlertKeys = new Set(
    state.alerts
      .filter((a) => a.createdAt === state.lastScanAt)
      .map((a) => `${a.tokenAddress}|${a.kind}`),
  );
  const freshAlerts = generateAlerts(memos, viasByToken, now, demoData).filter(
    (a) => !prevAlertKeys.has(`${a.tokenAddress}|${a.kind}`),
  );

  // 4b) PAPER PORTFOLIO: exits first, then entries
  const exitDecisions = evaluateExits(state.paper, memoMap, now, demoData);
  const entryDecisions = evaluateEntries(state.paper, memos, now, demoData);
  const tradeDecisions = [...exitDecisions, ...entryDecisions].filter(
    (d) => d.action === "enter" || d.action === "exit",
  );
  for (const d of tradeDecisions) {
    freshAlerts.push({
      id: alertId(now), kind: "paper_trade", createdAt: now.toISOString(),
      tokenAddress: d.tokenAddress, symbol: d.symbol,
      title: `Paper ${d.action}: ${d.symbol ?? d.tokenAddress}`,
      explanation: d.reason, evidence: d.evidence, demoData,
    });
  }

  // 4c) WALLET WATCH
  const walletAddress = cfg.watchWallet ?? (demoData ? demoWalletAddress() : null);
  let walletWatch: WalletWatch | null = state.walletWatch;
  if (walletAddress) {
    const prev = state.walletWatch;
    walletWatch = await buildWalletWatch(walletAddress, market, solana, memos, now, demoData);
    if (
      prev?.totalValueUsd != null &&
      walletWatch.totalValueUsd != null &&
      prev.totalValueUsd > 0 &&
      Math.abs(walletWatch.totalValueUsd - prev.totalValueUsd) / prev.totalValueUsd > 0.05
    ) {
      const deltaPct = ((walletWatch.totalValueUsd - prev.totalValueUsd) / prev.totalValueUsd) * 100;
      freshAlerts.push({
        id: alertId(now), kind: "wallet_move", createdAt: now.toISOString(),
        tokenAddress: null, symbol: null,
        title: `Watched wallet moved ${deltaPct >= 0 ? "+" : ""}${deltaPct.toFixed(1)}%`,
        explanation: `Wallet ${walletAddress} is now worth ${fmtUsd(walletWatch.totalValueUsd)} (was ${fmtUsd(prev.totalValueUsd)} at the previous scan). Balances come from Solana RPC; prices from CoinGecko.`,
        evidence: [
          { label: "Total value", value: fmtUsd(walletWatch.totalValueUsd), source: walletWatch.source },
          { label: "Previous value", value: fmtUsd(prev.totalValueUsd), source: prev.source },
        ],
        demoData,
      });
    }
  }

  // 5) PERSIST (in-memory here; caller saves)
  state.memos = memos;
  state.alerts = [...freshAlerts, ...state.alerts].slice(0, 200);
  state.walletWatch = walletWatch;
  state.lastScanAt = now.toISOString();
  state.scanCount += 1;
  state.demoData = demoData;

  return {
    state,
    summary: {
      scannedTokens: memos.length,
      newAlerts: freshAlerts.length,
      paperDecisions: exitDecisions.length + entryDecisions.length,
      demoData,
      at: now.toISOString(),
    },
  };
}
