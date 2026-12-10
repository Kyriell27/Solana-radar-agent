import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseCategories,
  parsePoolsResponse,
  parseTokenInfo,
  parseTopHolders,
} from "../src/coingecko.js";
import { parseLargestAccounts, parseMintInfo, parseWalletTokenAccounts } from "../src/solana.js";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const load = (n: string) => JSON.parse(readFileSync(join(FIX, n), "utf8"));

test("parsePoolsResponse maps trending pools with included token data", () => {
  const pools = parsePoolsResponse(load("trending_pools.json"), "trending_pools", "src");
  assert.equal(pools.length, 4);
  const bonk = pools.find((p) => p.baseTokenSymbol === "BONK");
  assert.ok(bonk);
  assert.equal(bonk.baseTokenAddress, "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
  assert.ok((bonk.liquidityUsd ?? 0) > 1_000_000);
  assert.equal(bonk.discoveredVia, "trending_pools");
  assert.equal(bonk.source, "src");
});

test("parsePoolsResponse handles new pools and null market cap", () => {
  const pools = parsePoolsResponse(load("new_pools.json"), "new_pools", "src");
  const moon = pools.find((p) => p.baseTokenSymbol === "MOONCAT");
  assert.ok(moon);
  assert.equal(moon.marketCapUsd, null);
  assert.ok((moon.liquidityUsd ?? Infinity) < 10_000);
});

test("parseTokenInfo extracts price, GT score and categories", () => {
  const tokens = load("tokens.json");
  const jup = parseTokenInfo(tokens["JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"], "src");
  assert.ok(jup);
  assert.equal(jup.symbol, "JUP");
  assert.ok((jup.gtScore ?? 0) > 80);
  assert.deepEqual(jup.categories, ["decentralized-finance-defi"]);
});

test("parseTopHolders computes top1/top10 percentages", () => {
  const raw = load("top_holders.json");
  const moon = parseTopHolders(raw["MoonCat7hJkPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx"], "src");
  assert.ok(moon);
  assert.ok((moon.top1Pct ?? 0) > 25);
  assert.ok((moon.top10Pct ?? 0) > 65);
  const bonk = parseTopHolders(raw["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"], "src");
  assert.ok((bonk?.top10Pct ?? 100) < 25);
});

test("parseCategories filters to wanted ids", () => {
  const comps = parseCategories(load("categories.json"), ["meme-token"], "src");
  assert.equal(comps.length, 1);
  assert.equal(comps[0].categoryName, "Meme");
  assert.ok((comps[0].marketCapChange24hPct ?? 0) > 0);
});

test("parseMintInfo distinguishes revoked vs active authorities", () => {
  const rpc = load("solana_rpc.json");
  const bonk = parseMintInfo(rpc.mintInfo["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"], "x", "src");
  assert.equal(bonk?.mintAuthority, null);
  assert.equal(bonk?.freezeAuthority, null);
  const moon = parseMintInfo(rpc.mintInfo["MoonCat7hJkPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx"], "x", "src");
  assert.ok(moon?.mintAuthority);
  assert.ok(moon?.freezeAuthority);
  assert.equal(moon?.supplyUi, 1_000_000_000_000);
});

test("parseLargestAccounts converts uiAmounts to supply percentages", () => {
  const rpc = load("solana_rpc.json");
  const solar = parseLargestAccounts(
    rpc.largestAccounts["SoLar9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWxYz"], 1_000_000_000, "src");
  assert.ok(solar);
  assert.ok(Math.abs((solar.top1Pct ?? 0) - 6.4) < 0.01);
});

test("parseWalletTokenAccounts extracts positive balances only", () => {
  const rpc = load("solana_rpc.json");
  const holdings = parseWalletTokenAccounts(rpc.wallet.getTokenAccountsByOwner);
  assert.equal(holdings.length, 4);
  assert.ok(holdings.every((h) => h.amountUi > 0));
  assert.ok(holdings.some((h) => h.mintAddress === "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"));
});
