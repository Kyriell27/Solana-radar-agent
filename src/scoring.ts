/**
 * Transparent, rule-based risk scoring.
 *
 * Every token starts at 100. Each rule below subtracts (or, rarely, adds)
 * points based on a measured input, and every component records the exact
 * evidence and data source behind it. There are no hidden weights and no
 * invented numbers: if a figure is unavailable, the rule applies an explicit
 * "unknown" penalty and says so.
 *
 * Higher score = safer. Grades: A ≥80, B ≥65, C ≥50, D ≥35, F <35.
 */

import type {
  HolderConcentration,
  MintSecurity,
  PoolSnapshot,
  RiskScore,
  ScoreComponent,
  TokenInfo,
} from "./types.js";

export interface ScoreInputs {
  pool: PoolSnapshot | null;
  tokenInfo: TokenInfo | null;
  holders: HolderConcentration | null;
  security: MintSecurity | null;
  now: Date;
}

export function poolAgeHours(pool: PoolSnapshot | null, now: Date): number | null {
  if (!pool?.poolCreatedAt) return null;
  const created = Date.parse(pool.poolCreatedAt);
  if (!Number.isFinite(created)) return null;
  return Math.max(0, (now.getTime() - created) / 3_600_000);
}

function fmtUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(2)}`;
}

export function scoreToken(inputs: ScoreInputs): RiskScore {
  const { pool, tokenInfo, holders, security, now } = inputs;
  const c: ScoreComponent[] = [];
  const add = (rule: string, delta: number, evidence: string, source: string) =>
    c.push({ rule, delta, evidence, source });

  // --- Mint / freeze authority (Solana RPC ground truth) ---
  if (security === null) {
    add("Mint security unknown", -10,
      "Solana RPC mint account could not be read; authority status unverified",
      "Solana RPC getAccountInfo (unavailable)");
  } else {
    if (security.mintAuthority !== null) {
      add("Mint authority active", -25,
        `Mint authority ${security.mintAuthority} can still create new supply`,
        security.source);
    } else {
      add("Mint authority revoked", 0, "Mint authority is null (revoked) — supply cannot be inflated", security.source);
    }
    if (security.freezeAuthority !== null) {
      add("Freeze authority active", -20,
        `Freeze authority ${security.freezeAuthority} can freeze holder accounts`,
        security.source);
    } else {
      add("Freeze authority revoked", 0, "Freeze authority is null (revoked)", security.source);
    }
  }

  // --- Holder concentration ---
  if (holders === null || holders.top10Pct === null) {
    add("Holder concentration unknown", -8,
      "Top-holder distribution unavailable from CoinGecko and Solana RPC",
      "CoinGecko top_holders / Solana RPC getTokenLargestAccounts (unavailable)");
  } else {
    const t1 = holders.top1Pct ?? 0;
    const t10 = holders.top10Pct;
    if (t1 > 20) add("Single-wallet dominance", -15, `Largest holder controls ${t1.toFixed(1)}% of supply`, holders.source);
    else if (t1 > 10) add("Largest holder concentration", -8, `Largest holder controls ${t1.toFixed(1)}% of supply`, holders.source);
    else if (t1 > 5) add("Largest holder concentration", -4, `Largest holder controls ${t1.toFixed(1)}% of supply`, holders.source);
    else add("Largest holder concentration", 0, `Largest holder controls ${t1.toFixed(1)}% of supply`, holders.source);

    if (t10 > 50) add("Top-10 holder concentration", -20, `Top 10 holders control ${t10.toFixed(1)}% of supply — exit liquidity can vanish in one dump`, holders.source);
    else if (t10 > 35) add("Top-10 holder concentration", -12, `Top 10 holders control ${t10.toFixed(1)}% of supply`, holders.source);
    else if (t10 > 25) add("Top-10 holder concentration", -6, `Top 10 holders control ${t10.toFixed(1)}% of supply`, holders.source);
    else add("Top-10 holder concentration", 0, `Top 10 holders control ${t10.toFixed(1)}% of supply`, holders.source);
  }

  // --- Liquidity depth ---
  const liq = pool?.liquidityUsd ?? tokenInfo?.totalReserveUsd ?? null;
  const liqSource = pool?.source ?? tokenInfo?.source ?? "CoinGecko pool reserve_in_usd (unavailable)";
  if (liq === null) {
    add("Liquidity unknown", -10, "Pool reserve (liquidity) unavailable", liqSource);
  } else if (liq < 10_000) add("Thin liquidity", -25, `Pool liquidity is ${fmtUsd(liq)} — a small sell can crash the price`, liqSource);
  else if (liq < 50_000) add("Thin liquidity", -15, `Pool liquidity is ${fmtUsd(liq)}`, liqSource);
  else if (liq < 100_000) add("Modest liquidity", -8, `Pool liquidity is ${fmtUsd(liq)}`, liqSource);
  else if (liq < 500_000) add("Liquidity depth", -3, `Pool liquidity is ${fmtUsd(liq)}`, liqSource);
  else add("Liquidity depth", 0, `Pool liquidity is ${fmtUsd(liq)}`, liqSource);

  // --- Volume health (24h volume vs liquidity) ---
  const vol24 = pool?.volume24hUsd ?? tokenInfo?.volume24hUsd ?? null;
  if (liq !== null && vol24 !== null && liq > 0) {
    const ratio = vol24 / liq;
    if (ratio < 0.05) add("Dead pool", -8, `24h volume is only ${(ratio * 100).toFixed(1)}% of liquidity — almost no trading`, pool?.source ?? liqSource);
    else if (ratio > 20) add("Churn anomaly", -8, `24h volume is ${ratio.toFixed(1)}× liquidity — churn consistent with wash-style activity`, pool?.source ?? liqSource);
    else add("Volume health", 0, `24h volume is ${ratio.toFixed(2)}× liquidity`, pool?.source ?? liqSource);
  }

  // --- Pool age ---
  const ageH = poolAgeHours(pool, now);
  if (ageH !== null) {
    if (ageH < 1) add("Brand-new pool", -12, `Pool is ${ageH.toFixed(1)}h old — no track record yet`, pool?.source ?? "");
    else if (ageH < 6) add("Very new pool", -6, `Pool is ${ageH.toFixed(1)}h old`, pool?.source ?? "");
    else if (ageH < 24) add("New pool", -3, `Pool is ${ageH.toFixed(1)}h old`, pool?.source ?? "");
    else add("Pool age", 0, `Pool is ${(ageH / 24).toFixed(0)} days old`, pool?.source ?? "");
  }

  // --- Volatility (24h price change) ---
  const chg = pool?.priceChange24hPct ?? null;
  if (chg !== null) {
    const abs = Math.abs(chg);
    if (abs > 200) add("Extreme volatility", -10, `24h price change is ${chg.toFixed(1)}%`, pool?.source ?? "");
    else if (abs > 100) add("High volatility", -6, `24h price change is ${chg.toFixed(1)}%`, pool?.source ?? "");
    else if (abs > 50) add("Elevated volatility", -3, `24h price change is ${chg.toFixed(1)}%`, pool?.source ?? "");
    else add("Volatility", 0, `24h price change is ${chg.toFixed(1)}%`, pool?.source ?? "");
  }

  // --- FDV vs market-cap gap (future unlock overhang) ---
  const fdv = tokenInfo?.fdvUsd ?? pool?.fdvUsd ?? null;
  const mcap = tokenInfo?.marketCapUsd ?? pool?.marketCapUsd ?? null;
  if (fdv !== null && mcap !== null && mcap > 0) {
    const gap = fdv / mcap;
    if (gap > 4) add("FDV overhang", -8, `Fully-diluted value is ${gap.toFixed(1)}× market cap — large locked supply can unlock into the market`, tokenInfo?.source ?? pool?.source ?? "");
    else if (gap > 2) add("FDV overhang", -4, `Fully-diluted value is ${gap.toFixed(1)}× market cap`, tokenInfo?.source ?? pool?.source ?? "");
    else add("FDV overhang", 0, `Fully-diluted value is ${gap.toFixed(2)}× market cap`, tokenInfo?.source ?? pool?.source ?? "");
  }

  // --- Buy/sell balance (distribution pressure) ---
  const buys = pool?.buys24h ?? null;
  const sells = pool?.sells24h ?? null;
  if (buys !== null && sells !== null && buys + sells > 100 && sells > buys * 1.5) {
    add("Distribution pressure", -5, `24h sells (${sells}) exceed buys (${buys}) by more than 1.5×`, pool?.source ?? "");
  }

  // --- CoinGecko GT score (their composite trust signal) ---
  const gt = tokenInfo?.gtScore ?? null;
  if (gt !== null) {
    if (gt < 30) add("Low GT score", -10, `CoinGecko GT score is ${gt.toFixed(1)}/100`, tokenInfo?.source ?? "");
    else if (gt < 50) add("Low GT score", -5, `CoinGecko GT score is ${gt.toFixed(1)}/100`, tokenInfo?.source ?? "");
    else if (gt >= 80) add("High GT score", 3, `CoinGecko GT score is ${gt.toFixed(1)}/100`, tokenInfo?.source ?? "");
    else add("GT score", 0, `CoinGecko GT score is ${gt.toFixed(1)}/100`, tokenInfo?.source ?? "");
  }

  const raw = 100 + c.reduce((s, x) => s + x.delta, 0);
  const score = Math.max(0, Math.min(100, raw));
  const grade = score >= 80 ? "A" : score >= 65 ? "B" : score >= 50 ? "C" : score >= 35 ? "D" : "F";
  const riskLevel = grade === "A" ? "Low" : grade === "B" ? "Medium" : grade === "C" ? "High" : "Critical";
  return { score, grade, riskLevel, components: c };
}

export function verdictFor(risk: RiskScore, symbol: string | null): string {
  const name = symbol ?? "This token";
  const negatives = risk.components.filter((x) => x.delta < 0).sort((a, b) => a.delta - b.delta);
  const worst = negatives[0];
  switch (risk.grade) {
    case "A":
      return worst
        ? `${name} passes Radar's safety screen (score ${risk.score}/100), with one watch item: ${worst.evidence.toLowerCase()}. Still size positions for memecoin-grade volatility.`
        : `${name} passes Radar's safety screen (score ${risk.score}/100). Authorities and holder distribution look clean; still size positions for memecoin-grade volatility.`;
    case "B":
      return `${name} is tradeable with caution (score ${risk.score}/100). Main watch item: ${worst ? worst.evidence.toLowerCase() : "moderate risk factors"}.`;
    case "C":
      return `${name} carries high risk (score ${risk.score}/100). Biggest factor: ${worst ? worst.evidence.toLowerCase() : "multiple risk factors"}. Radar would not open a paper position here.`;
    case "D":
      return `${name} is dangerous (score ${risk.score}/100). Biggest factor: ${worst ? worst.evidence.toLowerCase() : "severe risk factors"}. Avoid until the flagged issues change.`;
    default:
      return `${name} fails Radar's safety screen outright (score ${risk.score}/100). Biggest factor: ${worst ? worst.evidence.toLowerCase() : "severe risk factors"}. Treat as a likely trap for new buyers.`;
  }
}
