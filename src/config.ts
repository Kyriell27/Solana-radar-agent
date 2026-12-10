/**
 * Radar configuration.
 *
 * Mode selection:
 *  - If COINGECKO_API_KEY is set, Radar runs in LIVE mode against the real
 *    CoinGecko API and a real Solana RPC endpoint.
 *  - If COINGECKO_API_KEY is unset (or RADAR_DEMO=1), Radar runs in DEMO mode
 *    using bundled recorded fixture responses. Every figure in demo mode is
 *    labeled "demo data" in the UI and CLI output. Demo data is never
 *    presented as live market data.
 */

export type CoinGeckoPlan = "pro" | "demo";

export interface RadarConfig {
  demoMode: boolean;
  coingeckoApiKey: string | null;
  coingeckoPlan: CoinGeckoPlan;
  coingeckoBaseUrl: string;
  solanaRpcUrl: string;
  watchWallet: string | null;
  port: number;
  scanIntervalMinutes: number;
  paperStartingCapitalUsd: number;
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function loadConfig(): RadarConfig {
  const apiKey = (process.env.COINGECKO_API_KEY ?? "").trim() || null;
  const forceDemo = process.env.RADAR_DEMO === "1";
  const demoMode = forceDemo || apiKey === null;

  const planRaw = (process.env.COINGECKO_PLAN ?? "pro").toLowerCase();
  const coingeckoPlan: CoinGeckoPlan = planRaw === "demo" ? "demo" : "pro";

  const coingeckoBaseUrl =
    process.env.COINGECKO_BASE_URL ??
    (coingeckoPlan === "pro"
      ? "https://pro-api.coingecko.com/api/v3"
      : "https://api.coingecko.com/api/v3");

  return {
    demoMode,
    coingeckoApiKey: apiKey,
    coingeckoPlan,
    coingeckoBaseUrl,
    solanaRpcUrl:
      process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com",
    watchWallet: (process.env.WATCH_WALLET ?? "").trim() || null,
    port: envInt("PORT", 4173),
    scanIntervalMinutes: envInt("SCAN_INTERVAL_MINUTES", 15),
    paperStartingCapitalUsd: envInt("PAPER_STARTING_CAPITAL_USD", 10000),
  };
}
