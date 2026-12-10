import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateEntries, evaluateExits, newPaperState, paperEquity } from "../src/paper.js";
import type { TokenMemo } from "../src/types.js";

const T0 = new Date("2026-12-11T07:30:00Z");

function memo(over: {
  addr?: string; score?: number; price?: number; liq?: number; top10?: number;
  mintRevoked?: boolean; vol?: number; via?: "trending_pools" | "new_pools";
} = {}): TokenMemo {
  const score = over.score ?? 85;
  return {
    tokenAddress: over.addr ?? "GoodMint",
    symbol: "GOOD", name: "Good Token", generatedAt: T0.toISOString(), demoData: true,
    pool: {
      poolAddress: "P", poolName: "GOOD / SOL", dexId: "raydium",
      baseTokenAddress: over.addr ?? "GoodMint", baseTokenSymbol: "GOOD", baseTokenName: "Good Token",
      priceUsd: over.price ?? 2, liquidityUsd: over.liq ?? 500_000, fdvUsd: 10_000_000, marketCapUsd: 10_000_000,
      volume24hUsd: over.vol ?? 800_000, volume1hUsd: 50_000, priceChange1hPct: 1, priceChange24hPct: 5,
      buys24h: 1000, sells24h: 900, poolCreatedAt: "2026-12-10T00:00:00Z",
      discoveredVia: over.via ?? "trending_pools", source: "test pool source",
    },
    tokenInfo: null,
    holders: { topHolders: [], top1Pct: 5, top10Pct: over.top10 ?? 22, holderCountEstimate: null, source: "test holders" },
    security: {
      mintAddress: over.addr ?? "GoodMint",
      mintAuthority: over.mintRevoked === false ? "DevWallet" : null,
      freezeAuthority: null, supplyUi: 1_000_000, decimals: 6, source: "test rpc",
    },
    comparables: [],
    risk: {
      score, grade: score >= 80 ? "A" : score >= 65 ? "B" : score >= 50 ? "C" : score >= 35 ? "D" : "F",
      riskLevel: "Low", components: [],
    },
    verdict: "test",
  };
}

test("entry: a memo passing every gate opens a 10% position", () => {
  const paper = newPaperState(10_000);
  const decisions = evaluateEntries(paper, [memo()], T0, true);
  assert.equal(paper.positions.length, 1);
  assert.equal(paper.positions[0].costBasisUsd, 1000);
  assert.equal(paper.cashUsd, 9000);
  assert.equal(decisions[0].action, "enter");
  assert.ok(decisions[0].evidence.length >= 4);
});

test("entry: active mint authority is a hard gate", () => {
  const paper = newPaperState(10_000);
  evaluateEntries(paper, [memo({ mintRevoked: false, via: "new_pools" })], T0, true);
  assert.equal(paper.positions.length, 0);
  assert.equal(paper.decisions[0].action, "skip");
  assert.match(paper.decisions[0].reason, /mint authority not revoked/);
});

test("entry: low score, thin liquidity and concentration each block entry", () => {
  for (const bad of [memo({ score: 60 }), memo({ liq: 20_000 }), memo({ top10: 55 }), memo({ vol: 10_000 })]) {
    const paper = newPaperState(10_000);
    evaluateEntries(paper, [bad], T0, true);
    assert.equal(paper.positions.length, 0);
  }
});

test("entry: at most 5 open positions, best scores win slots", () => {
  const paper = newPaperState(10_000);
  const memos = Array.from({ length: 7 }, (_, i) => memo({ addr: `Mint${i}`, score: 95 - i }));
  evaluateEntries(paper, memos, T0, true);
  assert.equal(paper.positions.filter((p) => p.status === "open").length, 5);
  assert.ok(paper.positions.some((p) => p.tokenAddress === "Mint0"));
  assert.ok(!paper.positions.some((p) => p.tokenAddress === "Mint6"));
});

test("exit: take profit at +50%", () => {
  const paper = newPaperState(10_000);
  evaluateEntries(paper, [memo({ price: 2 })], T0, true);
  const later = new Date(T0.getTime() + 2 * 3_600_000);
  evaluateExits(paper, new Map([["GoodMint", memo({ price: 3.1 })]]), later, true);
  const pos = paper.positions[0];
  assert.equal(pos.status, "closed");
  assert.match(pos.exitReason ?? "", /Take profit/);
  assert.ok((pos.realizedPnlUsd ?? 0) > 500);
  assert.ok(paper.cashUsd > 10_000);
});

test("exit: stop loss at -25%", () => {
  const paper = newPaperState(10_000);
  evaluateEntries(paper, [memo({ price: 2 })], T0, true);
  const later = new Date(T0.getTime() + 3_600_000);
  evaluateExits(paper, new Map([["GoodMint", memo({ price: 1.4 })]]), later, true);
  assert.equal(paper.positions[0].status, "closed");
  assert.match(paper.positions[0].exitReason ?? "", /Stop loss/);
  assert.ok((paper.positions[0].realizedPnlUsd ?? 0) < 0);
});

test("exit: score collapse and max-hold both close positions", () => {
  const paper = newPaperState(10_000);
  evaluateEntries(paper, [memo({ price: 2 })], T0, true);
  evaluateExits(paper, new Map([["GoodMint", memo({ price: 2, score: 42 })]]), new Date(T0.getTime() + 3_600_000), true);
  assert.match(paper.positions[0].exitReason ?? "", /Risk score fell/);

  const paper2 = newPaperState(10_000);
  evaluateEntries(paper2, [memo({ price: 2 })], T0, true);
  evaluateExits(paper2, new Map([["GoodMint", memo({ price: 2.1 })]]), new Date(T0.getTime() + 80 * 3_600_000), true);
  assert.match(paper2.positions[0].exitReason ?? "", /Max hold/);
});

test("hold: no exit rule triggered logs a hold decision with evidence", () => {
  const paper = newPaperState(10_000);
  evaluateEntries(paper, [memo({ price: 2 })], T0, true);
  const decisions = evaluateExits(paper, new Map([["GoodMint", memo({ price: 2.2 })]]), new Date(T0.getTime() + 3_600_000), true);
  assert.equal(paper.positions[0].status, "open");
  assert.equal(decisions[0].action, "hold");
});

test("paperEquity: cash + open value, realized/unrealized split", () => {
  const paper = newPaperState(10_000);
  evaluateEntries(paper, [memo({ price: 2 })], T0, true);
  const eq = paperEquity(paper, new Map([["GoodMint", 2.5]]));
  assert.equal(eq.cashUsd, 9000);
  assert.equal(eq.openValueUsd, 1250);
  assert.equal(eq.equityUsd, 10_250);
  assert.equal(eq.unrealizedPnlUsd, 250);
  assert.equal(eq.realizedPnlUsd, 0);
});
