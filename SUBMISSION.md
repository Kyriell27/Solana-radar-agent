# Radar — Autonomous Solana Token Intelligence Agent — Superteam submission package

Prepared 2026-12-11, refreshed 2026-12-14 with the final live run and demo video; fallback verification 2026-12-15 ~09:45 WIB: public profile still showed 1 Submission (Transit only), so Radar was NOT yet submitted. Repo re-verified public/current (main d8e0dd4), README complete, docs/demo-video.mp4 present (2:45). Remaining: user uploads the video (YouTube unlisted/Loom/X, viewable by anyone with the link), pastes the link below, and submits before the deadline. Track: **Long Tail: AI Agents with Coingecko Data**
Listing: https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data
Deadline: **15 Dec 2026, 23:59 UTC (16 Dec 06:59 WIB)**. Results 22 Dec 2026.

## Fields to paste on Superteam Earn

**Project title**
```
Radar — Autonomous Solana Token Intelligence Agent
```

**Pitch (2–3 sentences)**
```
Screening a new Solana pool by hand — liquidity, holder concentration, mint/freeze authorities, category context — takes 15+ minutes per token, so traders skip it and get rugged. Radar runs that diligence autonomously on a schedule for every trending and newly launched Solana pool: it vets each token against CoinGecko data and Solana RPC ground truth, scores it with transparent rules where every point cites its figure and endpoint, and keeps an auditable paper portfolio whose every decision logs its evidence. It never signs or moves funds — it proves decision quality before anyone risks real money.
```

**What it does**
```
- Discovery: scans CoinGecko onchain trending_pools, new_pools, and an Analyst-plan megafilter (young pools, minimum reserve) for Solana candidates.
- Diligence per token: liquidity, volume, holder concentration (top-1/top-10, LP rows excluded), mint/freeze authority read directly from Solana RPC, FDV overhang, GT score, category comparables.
- Transparent scoring: rule-based 0–100 score where every component cites the exact figure and endpoint behind it; unknown security data applies an explicit uncertainty penalty instead of an invented value. An active mint authority is a hard gate that blocks paper entries.
- Actions: alerts when a new pool passes the safety bar, "why did it move?" explanations from category + pool-activity data, trap flags, and a paper portfolio with a full enter/exit/hold/skip decision log.
- Wallet watch: revalues a Solana wallet each scan (RPC balances × CoinGecko prices).
- Runs autonomously every 15 minutes by default; demo mode on bundled recorded fixtures works with zero setup, clearly labeled as demo data.
```

**How CoinGecko API is used**
```
CoinGecko data drives discovery, diligence, scoring inputs, move explanations, and wallet valuation: /onchain/networks/solana/trending_pools and /new_pools for discovery; /onchain/pools/megafilter for the filtered young-pool scan; /onchain/networks/solana/tokens/{address}/info for price, FDV, market cap, reserves, GT score and categories; /onchain/networks/solana/tokens/{address}/top_holders for holder concentration; /coins/categories for the move explanations and memo comparables; /simple/price and /simple/token_price/solana for wallet valuation. Auth uses the Analyst/pro base (pro-api.coingecko.com, x-cg-pro-api-key) with a demo-key mode (api.coingecko.com, x-cg-demo-api-key), retrying with backoff on 429/5xx. Every figure names its endpoint, and "Data by CoinGecko" is attributed wherever data is shown.
```

**How Solana is used**
```
Solana JSON-RPC is Radar's onchain ground truth for the checks that decide whether a token can rug, independent of any aggregator: getAccountInfo (jsonParsed) on the mint reads mint/freeze authority status, supply and decimals; getTokenLargestAccounts cross-checks holder concentration when CoinGecko top-holders is unavailable; getBalance + getTokenAccountsByOwner feed the wallet watch. Radar only ever reads Solana — it never signs or sends transactions, and the portfolio is paper-only.
```

**Live verification (14 Dec 2026, Analyst key)**
```
Verified end-to-end against the live CoinGecko Analyst API and Solana mainnet RPC. The 14 Dec 2026 live run in the demo video scored 56 tokens: Punch graded A (100/100, top-10 holders 8.9%, $337.8k liquidity, mint authority revoked) against USQR graded F (26/100, top-10 holders 96.8%, skipped for concentration above the 35% gate); a "why did it move" alert explained TWO +52.6% in 24h (pace 0.4x, 10,264 buys vs 9,062 sells); the paper portfolio held 5 open positions, skipped 36 candidates in that scan, banked a +400.3% take-profit exit, and stood at $14,043.61 equity from $10,000; the wallet watch revalued an example public wallet at $339,910,018.20 across 44 holdings. 28/28 tests pass (re-verified 14 Dec 2026); screenshots in docs/screenshots/ and docs/demo-video.mp4 were captured from that live run (LIVE badge).
```

**Links**
```
- GitHub repo: https://github.com/Kyriell27/Solana-radar-agent  (public, pushed 11 Dec 2026)
- Demo video (2:45, ≤3 min): <PASTE VIDEO LINK HERE after uploading docs/demo-video.mp4>
- Run it: npm install && npm run dev  → http://localhost:4173  (demo mode works with zero setup; live mode via .env, see README)
```

## Submit steps (user, from his Superteam account)

1. Open the listing above → Submit.
2. Paste title, pitch, what-it-does, CoinGecko usage, Solana usage.
3. Paste the GitHub repo link and the demo-video link.
4. Attach/link the screenshots from `docs/screenshots/` if the form asks for images.
5. Submit before **16 Dec 06:59 WIB**. Submit Pulse separately on the Analytics listing.

## Status checklist

- [x] Built during the hackathon (11 Dec 2026), live-verified, 28/28 tests
- [x] README: setup, `.env.example`, How CoinGecko API is used, How Solana is used, screenshots, attribution
- [x] Public GitHub repo pushed (Kyriell27/Solana-radar-agent)
- [x] Demo video produced 14 Dec 2026 (docs/demo-video.mp4, 2:45, live-run figures)
- [ ] Demo video hosted by user (YouTube/Loom/X) and link pasted above
- [ ] Submitted on Superteam Earn
