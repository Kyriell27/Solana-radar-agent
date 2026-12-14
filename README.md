# Radar — Autonomous Solana Token Intelligence Agent

> **Built during the Long Tail hackathon (from 11 Dec 2026)** for the
> "Long Tail: AI Agents with Coingecko Data" track on Superteam Earn.
> Market data by CoinGecko. Onchain security checks via Solana JSON-RPC.

![Radar dashboard](docs/screenshots/dashboard-overview.png)

## Who it's for, and why they'd use it next week

Solana traders and token hunters screening new pools face the same trap every
day: a token pumps, the chart looks alive, and only afterwards do they learn
the mint authority was still live, three wallets held 70% of supply, or the
pool had $6k of liquidity. Checking all of that by hand — pool stats, holder
distribution, mint/freeze authorities, category context — takes 15+ minutes
per token, so people skip it and get rugged.

Radar does that diligence autonomously, on a schedule, for every trending and
newly launched Solana pool:

- **Scans** trending, new, and megafiltered Solana pools (CoinGecko onchain).
- **Vets** each token: liquidity, volume, holder concentration, mint/freeze
  authorities (Solana RPC ground truth), FDV overhang, GT score, category
  comparables.
- **Scores** it with transparent rules — every point gained or lost cites the
  exact figure and endpoint behind it. No black box, no invented numbers.
- **Acts**: alerts when a new pool passes the safety bar, explains sharp moves
  ("why did it move?") from category + pool-activity data, flags traps, and
  runs a fully auditable **paper portfolio** whose every enter/exit/hold/skip
  decision logs its evidence.
- **Watches** a Solana wallet and revalues it each scan (RPC balances ×
  CoinGecko prices).

A trader opening Radar next week sees, in one screen, which new pools are
worth a closer look, which are traps and why, and a decision log they can
audit line by line.

## Screenshots

Captured from a live run on 14 Dec 2026 against the real CoinGecko Analyst
API and Solana mainnet RPC (LIVE badge in the UI). The wallet-watch shot
revalues an example public Solana wallet. The demo video
(`docs/demo-video.mp4`, under 3 minutes) walks through that same live run.

| Overview | Due-diligence memo |
| --- | --- |
| ![Overview](docs/screenshots/dashboard-overview.png) | ![Token memo](docs/screenshots/token-memo.png) |

| Paper portfolio & decision log | Wallet watch |
| --- | --- |
| ![Paper portfolio](docs/screenshots/paper-portfolio.png) | ![Wallet watch](docs/screenshots/wallet-watch.png) |

## Quick start

Requirements: Node.js ≥ 20.

```bash
npm install
npm run dev        # dashboard at http://localhost:4173
```

With **no API key configured**, Radar runs in **demo mode**: it serves bundled
recorded fixture responses (see `fixtures/`) so the full product — scans,
memos, alerts, paper trades, wallet watch — works with zero setup. Every
figure is labeled **demo data** in the UI and CLI; demo figures are never
presented as live market data.

Run one scan cycle from the CLI:

```bash
npm run scan
```

### Live mode

Copy `.env.example` to `.env` and set your CoinGecko API key:

```bash
COINGECKO_API_KEY=your_key_here
COINGECKO_PLAN=pro            # pro = Analyst/pro keys, demo = free demo keys
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
WATCH_WALLET=<solana wallet to watch>
```

Then `npm run dev` (dashboard + autonomous scans every
`SCAN_INTERVAL_MINUTES`, default 15) or `npm run scan` (single cycle).

Live mode was verified end-to-end on 11 Dec 2026 with a hackathon Analyst
key: all endpoints below returned live data, a full scan cycle scored 59
tokens and opened 5 paper positions in ~90 seconds (candidate diligence
runs with bounded concurrency), and the wallet watch revalued 44 holdings
of a public wallet. A fresh live run on 14 Dec 2026 (the one in the demo
video and screenshots) scored 56 tokens: Punch graded A (100/100, top-10
holders 8.9%, $337.8k liquidity, mint revoked) against USQR graded F
(26/100, top-10 holders 96.8%); the paper portfolio held 5 open positions,
skipped 36 candidates in that scan, banked a +400.3% take-profit exit, and
stood at $14,043.61 equity from $10,000; the wallet watch revalued an
example public wallet at $339,910,018.20 across 44 holdings. Two live-shape details the parsers handle: the
`top_holders` response nests rows at `data.attributes.holders[]` with
LP-labeled pool positions (excluded from concentration math), and
`simple/token_price` returns Solana addresses case-preserved.

### Tests

```bash
npm test    # 28 tests: scoring rules, API/RPC parsers (incl. live top_holders shape), paper engine, full demo scan cycle
```

## How Coingecko API is used

CoinGecko data is the core of the product — it drives discovery, diligence,
scoring inputs, move explanations, and wallet valuation:

| Endpoint | Role in Radar |
| --- | --- |
| `GET /onchain/networks/solana/trending_pools` | Discovery: what the market is trading now |
| `GET /onchain/networks/solana/new_pools` | Discovery: newly launched pools to vet before anyone buys |
| `GET /onchain/pools/megafilter?networks=solana…` | Discovery: Analyst-plan filtered scan (young pools, minimum reserve); degrades gracefully when unavailable |
| `GET /onchain/networks/solana/tokens/{address}/info` | Diligence: price, FDV, market cap, reserves, GT score, categories |
| `GET /onchain/networks/solana/tokens/{address}/top_holders` | Diligence: holder concentration (top-1 / top-10 share) |
| `GET /coins/categories` | Context: category 24h moves power the "why did it move?" explanations and comparables in each memo |
| `GET /simple/price?ids=solana` | Wallet watch: SOL valuation |
| `GET /simple/token_price/solana` | Wallet watch: per-mint token valuation |

Auth: Analyst/pro keys use `https://pro-api.coingecko.com/api/v3` with the
`x-cg-pro-api-key` header; demo keys use `https://api.coingecko.com/api/v3`
with `x-cg-demo-api-key` (select via `COINGECKO_PLAN`). Requests retry with
backoff on 429/5xx and respect rate limits. Every figure in the UI names the
endpoint it came from, and CoinGecko data is attributed ("Data by CoinGecko")
wherever it is shown.

## How Solana is used

Solana JSON-RPC is Radar's onchain ground truth — the checks that decide
whether a token *can* rug, independent of any aggregator:

| RPC method | Role in Radar |
| --- | --- |
| `getAccountInfo` (jsonParsed) on the mint | Mint authority & freeze authority status (revoked = null), supply, decimals. An active mint authority is a hard gate that blocks paper entries |
| `getTokenLargestAccounts` | Holder-concentration cross-check / fallback when CoinGecko top-holders is unavailable |
| `getBalance` + `getTokenAccountsByOwner` (jsonParsed) | Wallet watch: SOL + SPL balances, revalued each scan with CoinGecko prices |

Default RPC is the public `https://api.mainnet-beta.solana.com`; override with
`SOLANA_RPC_URL`. Radar only ever **reads** Solana — it never signs or sends
transactions. The paper portfolio is simulated, so the agent can prove its
decision quality before anyone risks real funds.

## Architecture

```
src/
  config.ts     env config; demo vs live mode selection
  coingecko.ts  CoinGecko provider (live HTTP + recorded-fixture) and parsers
  solana.ts     Solana JSON-RPC provider (live + fixture) and parsers
  scoring.ts    transparent rule-based risk score (every component sourced)
  paper.ts      paper portfolio engine (entry/exit rules, decision log)
  agent.ts      one autonomous scan cycle: scan → diligence → score → act
  state.ts      state persistence (data/state.json)
  server.ts     dashboard server + scan scheduler (Express)
  cli.ts        `npm run scan` one-shot cycle
public/index.html   dashboard SPA (overview, memos, portfolio, wallet)
fixtures/       recorded demo responses (CoinGecko + Solana RPC shapes)
tests/          node:test suites for scoring, parsers, paper engine, agent
```

One scan cycle:

1. **Scan** — fetch trending + new + megafilter pools; dedupe by token,
   keeping the deepest pool per token.
2. **Diligence** — per token: CoinGecko token info, top holders, category
   comparables; Solana RPC mint security (and largest accounts as fallback).
3. **Score** — apply the rules below; produce a due-diligence memo whose every
   figure links to its source endpoint.
4. **Act** — generate alerts; run paper exits then entries; revalue the
   watched wallet; alert on >5% wallet moves.
5. **Persist** — write `data/state.json`; the dashboard renders from it.

In demo mode the agent clock anchors to the fixture recording time (plus 15
minutes per scan) so pool ages and hold times in the recorded snapshot stay
coherent. In live mode it uses wall-clock time.

## Agent decision rules

### Risk score (start 100, higher = safer)

| Rule | Effect |
| --- | --- |
| Mint authority active (Solana RPC) | −25 |
| Freeze authority active (Solana RPC) | −20 |
| Mint security unreadable | −10 (explicit uncertainty penalty) |
| Largest holder >20% / >10% / >5% of supply | −15 / −8 / −4 |
| Top-10 holders >50% / >35% / >25% | −20 / −12 / −6 |
| Liquidity <$10k / <$50k / <$100k / <$500k | −25 / −15 / −8 / −3 |
| 24h volume <5% of liquidity (dead pool) | −8 |
| 24h volume >20× liquidity (churn anomaly) | −8 |
| Pool age <1h / <6h / <24h | −12 / −6 / −3 |
| \|24h price change\| >200% / >100% / >50% | −10 / −6 / −3 |
| FDV >4× / >2× market cap | −8 / −4 |
| Sells >1.5× buys (24h, >100 txns) | −5 |
| GT score <30 / <50 / ≥80 | −10 / −5 / +3 |

Grades: **A** ≥80 (Low risk), **B** ≥65 (Medium), **C** ≥50 (High),
**D** ≥35 (Critical), **F** <35 (Critical).

### Alerts

- **New pool passed filters** — pool <72h old (or from `new_pools`) with
  score ≥70 and liquidity ≥$50k.
- **Sharp move** — |1h change| ≥15% or |24h change| ≥50%, with a "why"
  explanation built from the token's category 24h move, volume pace
  (1h vs 24h hourly average), and buy/sell balance — each cited.
- **Risk flag** — score <35, or a young pool whose mint authority is active.
- **Paper trade** — every paper entry/exit.
- **Wallet move** — watched wallet's total value moved >5% since last scan.

### Paper portfolio

- **Enter** (all required): score ≥70, liquidity ≥$50k, top-10 ≤35%,
  **mint authority revoked (hard gate)**, 24h volume ≥$100k. Size 10% of
  starting capital ($10,000 default), max 5 open positions, best scores first.
- **Exit** (any): +50% take profit, −25% stop loss, score <50 on re-scan,
  or 72h max hold.
- Every enter / exit / hold / skip (for new-pool candidates) is written to the
  decision log with its evidence and sources.

## Demo data honesty

`fixtures/` contains recorded-shape responses hand-built for this hackathon so
judges can run Radar offline. Token addresses for BONK/WIF/JUP/POPCAT are the
real Solana mints; SOLAR, MOONCAT, and GOLDX are fictional demo tokens. All
demo figures are labeled "demo data" in the UI, CLI, memos, and alerts, and
demo mode never mixes state with live mode. Regenerate fixtures with
`python3 scripts/gen-fixtures.py`.

## Configuration

See `.env.example`. Highlights: `COINGECKO_API_KEY`, `COINGECKO_PLAN`
(`pro`|`demo`), `SOLANA_RPC_URL`, `WATCH_WALLET`, `PORT`,
`SCAN_INTERVAL_MINUTES`, `PAPER_STARTING_CAPITAL_USD`, `RADAR_DEMO=1` forces
demo mode even with a key set.

## Disclaimer

Radar is a research and paper-trading agent built for a hackathon. It never
moves real funds and its scores are heuristics over public data, not financial
advice. Always verify onchain before trading.
