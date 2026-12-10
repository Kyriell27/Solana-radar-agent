/** Shared domain types for Radar. Every numeric figure carries its source. */

export interface Sourced<T> {
  value: T;
  /** Human-readable source, e.g. "CoinGecko GET /onchain/networks/solana/trending_pools" */
  source: string;
}

export interface PoolSnapshot {
  poolAddress: string;
  poolName: string;
  dexId: string | null;
  baseTokenAddress: string;
  baseTokenSymbol: string | null;
  baseTokenName: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null; // reserve_in_usd
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  volume1hUsd: number | null;
  priceChange1hPct: number | null;
  priceChange24hPct: number | null;
  buys24h: number | null;
  sells24h: number | null;
  poolCreatedAt: string | null;
  discoveredVia: "trending_pools" | "new_pools" | "megafilter";
  source: string;
}

export interface TokenInfo {
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  coingeckoCoinId: string | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  totalReserveUsd: number | null;
  volume24hUsd: number | null;
  gtScore: number | null;
  categories: string[];
  source: string;
}

export interface TopHolder {
  address: string;
  amountUi: number | null;
  percentage: number | null; // share of supply, 0-100
}

export interface HolderConcentration {
  topHolders: TopHolder[];
  top1Pct: number | null;
  top10Pct: number | null;
  holderCountEstimate: number | null;
  source: string;
}

export interface MintSecurity {
  mintAddress: string;
  mintAuthority: string | null; // null = revoked
  freezeAuthority: string | null; // null = revoked
  supplyUi: number | null;
  decimals: number | null;
  source: string;
}

export interface CategoryComparable {
  categoryId: string;
  categoryName: string;
  marketCapChange24hPct: number | null;
  volume24hUsd: number | null;
  topCoins: string[];
  source: string;
}

export interface ScoreComponent {
  rule: string;
  delta: number;
  evidence: string;
  source: string;
}

export type RiskGrade = "A" | "B" | "C" | "D" | "F";

export interface RiskScore {
  score: number; // 0-100, higher = safer
  grade: RiskGrade;
  riskLevel: "Low" | "Medium" | "High" | "Critical";
  components: ScoreComponent[];
}

export interface TokenMemo {
  tokenAddress: string;
  symbol: string | null;
  name: string | null;
  generatedAt: string;
  demoData: boolean;
  pool: PoolSnapshot | null;
  tokenInfo: TokenInfo | null;
  holders: HolderConcentration | null;
  security: MintSecurity | null;
  comparables: CategoryComparable[];
  risk: RiskScore;
  verdict: string;
}

export type AlertKind =
  | "new_pool_passed_filters"
  | "sharp_move"
  | "risk_flag"
  | "paper_trade"
  | "wallet_move";

export interface Alert {
  id: string;
  kind: AlertKind;
  createdAt: string;
  tokenAddress: string | null;
  symbol: string | null;
  title: string;
  explanation: string;
  evidence: { label: string; value: string; source: string }[];
  demoData: boolean;
}

export interface PaperPosition {
  tokenAddress: string;
  symbol: string | null;
  entryPriceUsd: number;
  entryAt: string;
  quantity: number;
  costBasisUsd: number;
  entryScore: number;
  status: "open" | "closed";
  exitPriceUsd: number | null;
  exitAt: string | null;
  exitReason: string | null;
  realizedPnlUsd: number | null;
}

export interface DecisionLogEntry {
  id: string;
  at: string;
  action: "enter" | "exit" | "hold" | "skip";
  tokenAddress: string;
  symbol: string | null;
  reason: string;
  evidence: { label: string; value: string; source: string }[];
  demoData: boolean;
}

export interface WalletHolding {
  mintAddress: string;
  symbol: string | null;
  amountUi: number;
  priceUsd: number | null;
  valueUsd: number | null;
  priceSource: string;
}

export interface WalletWatch {
  walletAddress: string;
  solBalance: number | null;
  solPriceUsd: number | null;
  solValueUsd: number | null;
  holdings: WalletHolding[];
  totalValueUsd: number | null;
  checkedAt: string;
  demoData: boolean;
  source: string;
}

export interface RadarState {
  lastScanAt: string | null;
  demoData: boolean;
  memos: TokenMemo[];
  alerts: Alert[];
  paper: {
    startingCapitalUsd: number;
    cashUsd: number;
    positions: PaperPosition[];
    decisions: DecisionLogEntry[];
  };
  walletWatch: WalletWatch | null;
  scanCount: number;
}
