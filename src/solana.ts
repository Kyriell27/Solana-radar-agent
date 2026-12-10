/**
 * Solana JSON-RPC provider — Radar's onchain ground truth.
 *
 * Methods used:
 *  - getAccountInfo (jsonParsed) on the mint: mint/freeze authority, supply
 *  - getTokenLargestAccounts: holder concentration cross-check
 *  - getBalance + getTokenAccountsByOwner (jsonParsed): wallet watch balances
 *
 * Default RPC: https://api.mainnet-beta.solana.com (override SOLANA_RPC_URL).
 * Demo mode serves recorded RPC responses from fixtures/solana_rpc.json.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fixturesDir } from "./paths.js";
import type { RadarConfig } from "./config.js";
import type { HolderConcentration, MintSecurity, TopHolder, WalletHolding } from "./types.js";
import { num } from "./coingecko.js";

const FIXTURES_DIR = fixturesDir();

/** Parse a jsonParsed getAccountInfo response for a mint account. */
export function parseMintInfo(json: any, mintAddress: string, source: string): MintSecurity | null {
  const info = json?.result?.value?.data?.parsed?.info;
  if (!info) return null;
  const decimals = num(info.decimals);
  const supplyRaw = num(info.supply);
  return {
    mintAddress,
    mintAuthority: typeof info.mintAuthority === "string" ? info.mintAuthority : null,
    freezeAuthority: typeof info.freezeAuthority === "string" ? info.freezeAuthority : null,
    supplyUi: supplyRaw !== null && decimals !== null ? supplyRaw / 10 ** decimals : null,
    decimals,
    source,
  };
}

/** Parse getTokenLargestAccounts into a concentration summary (needs supply for %). */
export function parseLargestAccounts(
  json: any,
  supplyUi: number | null,
  source: string,
): HolderConcentration | null {
  const rows = json?.result?.value;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const holders: TopHolder[] = rows.map((r: any) => {
    const ui = num(r?.uiAmount) ?? num(r?.uiAmountString);
    return {
      address: typeof r?.address === "string" ? r.address : "",
      amountUi: ui,
      percentage: ui !== null && supplyUi !== null && supplyUi > 0 ? (ui / supplyUi) * 100 : null,
    };
  });
  const pcts = holders.map((h) => h.percentage).filter((p): p is number => p !== null);
  return {
    topHolders: holders,
    top1Pct: pcts.length ? Math.max(...pcts) : null,
    top10Pct: pcts.length ? pcts.slice(0, 10).reduce((s, p) => s + p, 0) : null,
    holderCountEstimate: null,
    source,
  };
}

/** Parse getTokenAccountsByOwner (jsonParsed) into raw holdings (no prices yet). */
export function parseWalletTokenAccounts(json: any): { mintAddress: string; amountUi: number }[] {
  const rows = json?.result?.value;
  if (!Array.isArray(rows)) return [];
  const out: { mintAddress: string; amountUi: number }[] = [];
  for (const row of rows) {
    const info = row?.account?.data?.parsed?.info;
    const mint = info?.mint;
    const ui = num(info?.tokenAmount?.uiAmount) ?? num(info?.tokenAmount?.uiAmountString);
    if (typeof mint === "string" && ui !== null && ui > 0) {
      out.push({ mintAddress: mint, amountUi: ui });
    }
  }
  return out;
}

export interface SolanaProvider {
  readonly demoData: boolean;
  getMintSecurity(mintAddress: string): Promise<MintSecurity | null>;
  getHolderConcentration(mintAddress: string, supplyUi: number | null): Promise<HolderConcentration | null>;
  getWalletBalances(walletAddress: string): Promise<{
    solBalance: number | null;
    holdings: { mintAddress: string; amountUi: number }[];
    source: string;
  }>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class LiveSolanaProvider implements SolanaProvider {
  readonly demoData = false;
  constructor(private cfg: RadarConfig) {}

  private async rpc(method: string, params: unknown[]): Promise<any> {
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(this.cfg.solanaRpcUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          signal: AbortSignal.timeout(20_000),
        });
        if (res.status === 429 || res.status >= 500) {
          lastError = new Error(`Solana RPC HTTP ${res.status} (${method})`);
          await sleep(800 * 2 ** attempt);
          continue;
        }
        if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status} (${method})`);
        const json = await res.json();
        if (json?.error) throw new Error(`Solana RPC error ${json.error.code}: ${json.error.message}`);
        return json;
      } catch (err) {
        lastError = err;
        await sleep(500 * 2 ** attempt);
      }
    }
    throw lastError instanceof Error ? lastError : new Error(`Solana RPC failed: ${method}`);
  }

  async getMintSecurity(mintAddress: string): Promise<MintSecurity | null> {
    const src = `Solana RPC getAccountInfo(${mintAddress}) via ${this.cfg.solanaRpcUrl}`;
    try {
      const json = await this.rpc("getAccountInfo", [mintAddress, { encoding: "jsonParsed" }]);
      return parseMintInfo(json, mintAddress, src);
    } catch {
      return null;
    }
  }

  async getHolderConcentration(mintAddress: string, supplyUi: number | null): Promise<HolderConcentration | null> {
    const src = `Solana RPC getTokenLargestAccounts(${mintAddress}) via ${this.cfg.solanaRpcUrl}`;
    try {
      const json = await this.rpc("getTokenLargestAccounts", [mintAddress]);
      return parseLargestAccounts(json, supplyUi, src);
    } catch {
      return null;
    }
  }

  async getWalletBalances(walletAddress: string) {
    const src = `Solana RPC getBalance + getTokenAccountsByOwner(${walletAddress}) via ${this.cfg.solanaRpcUrl}`;
    try {
      const bal = await this.rpc("getBalance", [walletAddress]);
      const lamports = num(bal?.result?.value);
      const accounts = await this.rpc("getTokenAccountsByOwner", [
        walletAddress,
        { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
        { encoding: "jsonParsed" },
      ]);
      return {
        solBalance: lamports !== null ? lamports / 1e9 : null,
        holdings: parseWalletTokenAccounts(accounts),
        source: src,
      };
    } catch {
      return { solBalance: null, holdings: [], source: src };
    }
  }
}

export class FixtureSolanaProvider implements SolanaProvider {
  readonly demoData = true;
  private rpc = JSON.parse(readFileSync(join(FIXTURES_DIR, "solana_rpc.json"), "utf8"));

  async getMintSecurity(mintAddress: string): Promise<MintSecurity | null> {
    const raw = this.rpc?.mintInfo?.[mintAddress];
    if (!raw) return null;
    return parseMintInfo(raw, mintAddress, `DEMO fixture: recorded Solana RPC getAccountInfo(${mintAddress})`);
  }

  async getHolderConcentration(mintAddress: string, supplyUi: number | null): Promise<HolderConcentration | null> {
    const raw = this.rpc?.largestAccounts?.[mintAddress];
    if (!raw) return null;
    return parseLargestAccounts(raw, supplyUi, `DEMO fixture: recorded Solana RPC getTokenLargestAccounts(${mintAddress})`);
  }

  async getWalletBalances(walletAddress: string) {
    const w = this.rpc?.wallet;
    const src = "DEMO fixture: recorded Solana RPC getBalance + getTokenAccountsByOwner";
    if (!w || w.walletAddress !== walletAddress) {
      return { solBalance: null, holdings: [], source: src };
    }
    const lamports = num(w.getBalance?.result?.value);
    return {
      solBalance: lamports !== null ? lamports / 1e9 : null,
      holdings: parseWalletTokenAccounts(w.getTokenAccountsByOwner),
      source: src,
    };
  }
}

export function createSolanaProvider(cfg: RadarConfig): SolanaProvider {
  return cfg.demoMode ? new FixtureSolanaProvider() : new LiveSolanaProvider(cfg);
}

export function toWalletHoldings(
  raw: { mintAddress: string; amountUi: number }[],
  prices: Map<string, { priceUsd: number | null; source: string }>,
  symbols: Map<string, string | null>,
): WalletHolding[] {
  return raw.map((h) => {
    const p = prices.get(h.mintAddress);
    const priceUsd = p?.priceUsd ?? null;
    return {
      mintAddress: h.mintAddress,
      symbol: symbols.get(h.mintAddress) ?? null,
      amountUi: h.amountUi,
      priceUsd,
      valueUsd: priceUsd !== null ? priceUsd * h.amountUi : null,
      priceSource: p?.source ?? "no price source",
    };
  });
}
