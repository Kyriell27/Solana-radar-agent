/** Radar dashboard server. Usage: npm run dev (http://localhost:4173) */

import express from "express";
import { publicDir } from "./paths.js";
import { loadConfig } from "./config.js";
import { createMarketDataProvider } from "./coingecko.js";
import { createSolanaProvider } from "./solana.js";
import { runScanCycle } from "./agent.js";
import { loadState, saveState } from "./state.js";
import { paperEquity, PAPER_RULES } from "./paper.js";

const cfg = loadConfig();
const market = createMarketDataProvider(cfg);
const solana = createSolanaProvider(cfg);
let state = loadState(cfg.demoMode, cfg.paperStartingCapitalUsd);
let scanning = false;

async function scanOnce(): Promise<void> {
  if (scanning) return;
  scanning = true;
  try {
    const result = await runScanCycle(cfg, market, solana, state);
    state = result.state;
    saveState(state);
    console.log(
      `[radar] scan #${state.scanCount} at ${result.summary.at}: ${result.summary.scannedTokens} tokens, ${result.summary.newAlerts} new alerts (${cfg.demoMode ? "demo" : "live"} mode)`,
    );
  } catch (err) {
    console.error("[radar] scan failed:", err instanceof Error ? err.message : err);
  } finally {
    scanning = false;
  }
}

const app = express();
app.use(express.json());
app.use(express.static(publicDir()));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, demoData: cfg.demoMode, lastScanAt: state.lastScanAt, scanCount: state.scanCount });
});

app.get("/api/state", (_req, res) => {
  const prices = new Map(
    state.memos.map((m) => [m.tokenAddress, m.pool?.priceUsd ?? m.tokenInfo?.priceUsd ?? 0]),
  );
  res.json({
    ...state,
    paperEquity: paperEquity(state.paper, prices),
    paperRules: PAPER_RULES,
    mode: cfg.demoMode ? "demo" : "live",
    attribution: "Data by CoinGecko",
  });
});

app.post("/api/scan", async (_req, res) => {
  await scanOnce();
  res.json({ ok: true, lastScanAt: state.lastScanAt, scanCount: state.scanCount });
});

app.listen(cfg.port, async () => {
  console.log(`[radar] dashboard on http://localhost:${cfg.port} (${cfg.demoMode ? "DEMO mode — recorded fixture data" : "LIVE mode"})`);
  if (!state.lastScanAt) await scanOnce();
  const intervalMs = cfg.scanIntervalMinutes * 60_000;
  setInterval(() => void scanOnce(), intervalMs);
  console.log(`[radar] autonomous scans every ${cfg.scanIntervalMinutes} minutes`);
});
