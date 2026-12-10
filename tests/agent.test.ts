import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.js";
import { FixtureCoinGeckoProvider } from "../src/coingecko.js";
import { FixtureSolanaProvider } from "../src/solana.js";
import { runScanCycle } from "../src/agent.js";
import { freshState } from "../src/state.js";

function demoSetup() {
  delete process.env.COINGECKO_API_KEY;
  process.env.RADAR_DEMO = "1";
  const cfg = loadConfig();
  assert.equal(cfg.demoMode, true);
  return { cfg, market: new FixtureCoinGeckoProvider(), solana: new FixtureSolanaProvider() };
}

test("demo scan cycle: scans, scores, alerts, trades paper, watches wallet", async () => {
  const { cfg, market, solana } = demoSetup();
  const state = freshState(true, cfg.paperStartingCapitalUsd);
  const { summary } = await runScanCycle(cfg, market, solana, state);

  assert.equal(summary.demoData, true);
  assert.equal(summary.scannedTokens, 7);
  assert.equal(state.memos.length, 7);

  const bySymbol = new Map(state.memos.map((m) => [m.symbol, m]));
  // Established tokens are safe; the trap token is not.
  assert.equal(bySymbol.get("BONK")?.risk.grade, "A");
  assert.equal(bySymbol.get("MOONCAT")?.risk.grade, "F");
  assert.ok((bySymbol.get("SOLAR")?.risk.score ?? 0) >= 70, "SOLAR should clear the safety bar");
  assert.ok((bySymbol.get("GOLDX")?.risk.score ?? 100) < 50, "GOLDX should score poorly (mint active)");

  // Every memo figure is sourced and demo-labeled.
  for (const m of state.memos) {
    assert.equal(m.demoData, true);
    assert.ok(m.risk.components.length >= 5);
    for (const c of m.risk.components) assert.ok(c.source.length > 0);
  }

  // Alerts: new pool passed, sharp move with explanation, risk flag.
  const kinds = state.alerts.map((a) => `${a.symbol}:${a.kind}`);
  assert.ok(kinds.includes("SOLAR:new_pool_passed_filters"), JSON.stringify(kinds));
  assert.ok(kinds.includes("POPCAT:sharp_move"), JSON.stringify(kinds));
  assert.ok(kinds.includes("MOONCAT:risk_flag"), JSON.stringify(kinds));
  const sharp = state.alerts.find((a) => a.kind === "sharp_move" && a.symbol === "POPCAT");
  assert.match(sharp?.explanation ?? "", /Meme category moved/);
  assert.ok((sharp?.evidence.length ?? 0) >= 4);

  // Paper portfolio: entries for qualifying tokens, skips for traps.
  const openSymbols = state.paper.positions.filter((p) => p.status === "open").map((p) => p.symbol);
  assert.ok(openSymbols.includes("SOLAR"));
  assert.ok(openSymbols.includes("BONK"));
  assert.ok(!openSymbols.includes("MOONCAT"));
  assert.ok(!openSymbols.includes("GOLDX"));
  assert.ok(state.paper.decisions.some((d) => d.action === "skip" && d.symbol === "MOONCAT"));

  // Wallet watch valued from RPC balances × CoinGecko prices.
  assert.ok(state.walletWatch);
  assert.equal(state.walletWatch?.solBalance, 12.4);
  assert.ok((state.walletWatch?.totalValueUsd ?? 0) > 3000);
  assert.equal(state.walletWatch?.holdings.length, 4);
});

test("second demo scan does not duplicate alerts or positions", async () => {
  const { cfg, market, solana } = demoSetup();
  const state = freshState(true, cfg.paperStartingCapitalUsd);
  await runScanCycle(cfg, market, solana, state);
  const alertsAfterFirst = state.alerts.length;
  const positionsAfterFirst = state.paper.positions.length;
  await runScanCycle(cfg, market, solana, state);
  assert.equal(state.alerts.length, alertsAfterFirst, "alerts should dedupe across scans");
  assert.equal(state.paper.positions.length, positionsAfterFirst, "no duplicate entries");
  assert.ok(state.paper.decisions.some((d) => d.action === "hold"), "second scan should log holds");
});
