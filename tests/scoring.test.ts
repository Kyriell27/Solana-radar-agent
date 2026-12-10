import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreToken, verdictFor } from "../src/scoring.js";
import type { HolderConcentration, MintSecurity, PoolSnapshot, TokenInfo } from "../src/types.js";

const NOW = new Date("2026-12-11T07:30:00Z");

function pool(over: Partial<PoolSnapshot> = {}): PoolSnapshot {
  return {
    poolAddress: "PoolAddr", poolName: "TEST / SOL", dexId: "raydium",
    baseTokenAddress: "TestMint", baseTokenSymbol: "TEST", baseTokenName: "Test",
    priceUsd: 1, liquidityUsd: 2_000_000, fdvUsd: 100_000_000, marketCapUsd: 100_000_000,
    volume24hUsd: 5_000_000, volume1hUsd: 200_000, priceChange1hPct: 1, priceChange24hPct: 4,
    buys24h: 1000, sells24h: 900, poolCreatedAt: "2025-01-01T00:00:00Z",
    discoveredVia: "trending_pools", source: "test source", ...over,
  };
}
function info(over: Partial<TokenInfo> = {}): TokenInfo {
  return {
    address: "TestMint", name: "Test", symbol: "TEST", decimals: 6, coingeckoCoinId: null,
    priceUsd: 1, fdvUsd: 100_000_000, marketCapUsd: 100_000_000, totalReserveUsd: 2_000_000,
    volume24hUsd: 5_000_000, gtScore: 70, categories: [], source: "test info source", ...over,
  };
}
function holders(top1: number, top10: number): HolderConcentration {
  return { topHolders: [], top1Pct: top1, top10Pct: top10, holderCountEstimate: null, source: "test holders source" };
}
function security(mint: string | null, freeze: string | null): MintSecurity {
  return { mintAddress: "TestMint", mintAuthority: mint, freezeAuthority: freeze, supplyUi: 1_000_000, decimals: 6, source: "test rpc source" };
}

test("clean established token scores A", () => {
  const r = scoreToken({ pool: pool(), tokenInfo: info(), holders: holders(3, 18), security: security(null, null), now: NOW });
  assert.ok(r.score >= 90, `expected >=90, got ${r.score}`);
  assert.equal(r.grade, "A");
  assert.equal(r.riskLevel, "Low");
});

test("active mint + freeze authorities are heavily penalized", () => {
  const clean = scoreToken({ pool: pool(), tokenInfo: info(), holders: holders(3, 18), security: security(null, null), now: NOW });
  const dirty = scoreToken({ pool: pool(), tokenInfo: info(), holders: holders(3, 18), security: security("DevWallet", "DevWallet"), now: NOW });
  assert.equal(clean.score - dirty.score, 45);
  const mintComp = dirty.components.find((c) => c.rule === "Mint authority active");
  assert.equal(mintComp?.delta, -25);
  assert.match(mintComp?.evidence ?? "", /DevWallet/);
});

test("unknown security applies an explicit uncertainty penalty", () => {
  const r = scoreToken({ pool: pool(), tokenInfo: info(), holders: holders(3, 18), security: null, now: NOW });
  const comp = r.components.find((c) => c.rule === "Mint security unknown");
  assert.equal(comp?.delta, -10);
});

test("holder concentration tiers", () => {
  const mild = scoreToken({ pool: pool(), tokenInfo: info(), holders: holders(6, 28), security: security(null, null), now: NOW });
  const severe = scoreToken({ pool: pool(), tokenInfo: info(), holders: holders(28, 72), security: security(null, null), now: NOW });
  const mildPenalty = mild.components.filter((c) => c.delta < 0).reduce((s, c) => s + c.delta, 0);
  const severePenalty = severe.components.filter((c) => c.delta < 0).reduce((s, c) => s + c.delta, 0);
  assert.equal(mildPenalty, -10); // top1>5 (-4) + top10>25 (-6)
  assert.equal(severePenalty, -35); // top1>20 (-15) + top10>50 (-20)
});

test("thin liquidity and brand-new pool penalties stack", () => {
  const r = scoreToken({
    pool: pool({ liquidityUsd: 6_000, poolCreatedAt: "2026-12-11T07:00:00Z", volume24hUsd: 40_000 }),
    tokenInfo: info(), holders: holders(3, 18), security: security(null, null), now: NOW,
  });
  assert.equal(r.components.find((c) => c.rule === "Thin liquidity")?.delta, -25);
  assert.equal(r.components.find((c) => c.rule === "Brand-new pool")?.delta, -12);
});

test("extreme volatility and FDV overhang penalties", () => {
  const r = scoreToken({
    pool: pool({ priceChange24hPct: 312 }),
    tokenInfo: info({ fdvUsd: 900_000_000, marketCapUsd: 100_000_000 }),
    holders: holders(3, 18), security: security(null, null), now: NOW,
  });
  assert.equal(r.components.find((c) => c.rule === "Extreme volatility")?.delta, -10);
  assert.equal(r.components.find((c) => c.rule === "FDV overhang")?.delta, -8);
});

test("score is clamped to 0..100 and every component cites a source", () => {
  const r = scoreToken({
    pool: pool({ liquidityUsd: 100, poolCreatedAt: "2026-12-11T07:29:00Z", priceChange24hPct: 900, volume24hUsd: 1 }),
    tokenInfo: info({ gtScore: 5 }), holders: holders(60, 95), security: security("Dev", "Dev"), now: NOW,
  });
  assert.equal(r.score, 0);
  assert.equal(r.grade, "F");
  for (const c of r.components) assert.ok(c.source.length > 0, `component ${c.rule} missing source`);
});

test("verdict names the worst factor", () => {
  const r = scoreToken({ pool: pool(), tokenInfo: info(), holders: holders(3, 18), security: security("DevWallet", null), now: NOW });
  const v = verdictFor(r, "TEST");
  assert.match(v, /TEST/);
  assert.match(v, /mint authority/i);
});
