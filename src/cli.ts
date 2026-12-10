/** Radar CLI. Usage: npm run scan */

import { loadConfig } from "./config.js";
import { createMarketDataProvider } from "./coingecko.js";
import { createSolanaProvider } from "./solana.js";
import { runScanCycle } from "./agent.js";
import { loadState, saveState } from "./state.js";
import { paperEquity } from "./paper.js";

async function main(): Promise<void> {
  const cmd = process.argv[2] ?? "scan";
  if (cmd !== "scan") {
    console.error(`Unknown command "${cmd}". Usage: npm run scan`);
    process.exit(1);
  }

  const cfg = loadConfig();
  const market = createMarketDataProvider(cfg);
  const solana = createSolanaProvider(cfg);
  const state = loadState(cfg.demoMode, cfg.paperStartingCapitalUsd);

  console.log(`Radar scan cycle — mode: ${cfg.demoMode ? "DEMO (recorded fixture data, labeled as such)" : "LIVE"}`);
  const { summary } = await runScanCycle(cfg, market, solana, state);
  saveState(state);

  console.log(`\nScanned ${summary.scannedTokens} Solana tokens at ${summary.at}`);
  console.log("\nToken memos (safest first):");
  for (const m of state.memos) {
    const liq = m.pool?.liquidityUsd != null ? `$${Math.round(m.pool.liquidityUsd).toLocaleString("en-US")}` : "?";
    console.log(
      `  ${(m.symbol ?? "?").padEnd(8)} score ${String(m.risk.score).padStart(3)}/100 (${m.risk.grade})  liquidity ${liq.padStart(10)}  via ${m.pool?.discoveredVia ?? "-"}${m.demoData ? "  [demo data]" : ""}`,
    );
  }

  const fresh = state.alerts.filter((a) => a.createdAt === summary.at);
  console.log(`\nAlerts this cycle: ${fresh.length}`);
  for (const a of fresh) console.log(`  • [${a.kind}] ${a.title}`);

  const prices = new Map(state.memos.map((m) => [m.tokenAddress, m.pool?.priceUsd ?? m.tokenInfo?.priceUsd ?? 0]));
  const eq = paperEquity(state.paper, prices);
  console.log(
    `\nPaper portfolio: equity $${eq.equityUsd.toFixed(2)} (cash $${eq.cashUsd.toFixed(2)}, open $${eq.openValueUsd.toFixed(2)}, realized $${eq.realizedPnlUsd.toFixed(2)}, unrealized $${eq.unrealizedPnlUsd.toFixed(2)})`,
  );
  const recentDecisions = state.paper.decisions.filter((d) => d.at === summary.at);
  for (const d of recentDecisions) console.log(`  • [${d.action}] ${d.symbol ?? d.tokenAddress}: ${d.reason}`);

  if (state.walletWatch) {
    console.log(
      `\nWallet watch ${state.walletWatch.walletAddress}: total ${state.walletWatch.totalValueUsd !== null ? `$${state.walletWatch.totalValueUsd.toFixed(2)}` : "unknown"}${state.walletWatch.demoData ? " [demo data]" : ""}`,
    );
  }
  console.log("\nData by CoinGecko. State saved to data/state.json — run `npm run dev` for the dashboard.");
}

main().catch((err) => {
  console.error("Radar scan failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
