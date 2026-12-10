/**
 * Paper portfolio engine.
 *
 * Radar trades a paper (simulated) portfolio so its decisions can be audited
 * without risking funds. Rules are explicit and every decision is logged with
 * the data behind it:
 *
 * ENTRY (all must hold):
 *  - Risk score ≥ 70
 *  - Pool liquidity ≥ $50,000
 *  - Top-10 holder concentration ≤ 35%
 *  - Mint authority revoked (hard gate, verified via Solana RPC)
 *  - 24h volume ≥ $100,000
 *  - Fewer than 5 open positions; no existing position in the token
 *  - Position size: 10% of starting capital
 *
 * EXIT (any triggers):
 *  - Take profit at +50% vs entry
 *  - Stop loss at −25% vs entry
 *  - Risk score falls below 50 on a later scan
 *  - Position held longer than 72 hours
 */

import type { DecisionLogEntry, PaperPosition, TokenMemo } from "./types.js";

export const PAPER_RULES = {
  minScore: 70,
  minLiquidityUsd: 50_000,
  maxTop10Pct: 35,
  minVolume24hUsd: 100_000,
  maxOpenPositions: 5,
  positionFraction: 0.1,
  takeProfitPct: 50,
  stopLossPct: -25,
  exitScoreBelow: 50,
  maxHoldHours: 72,
} as const;

export interface PaperState {
  startingCapitalUsd: number;
  cashUsd: number;
  positions: PaperPosition[];
  decisions: DecisionLogEntry[];
}

export function newPaperState(startingCapitalUsd: number): PaperState {
  return { startingCapitalUsd, cashUsd: startingCapitalUsd, positions: [], decisions: [] };
}

let decisionSeq = 0;
function decisionId(now: Date): string {
  decisionSeq += 1;
  return `dec-${now.getTime()}-${decisionSeq}`;
}

function evidenceOf(memo: TokenMemo): DecisionLogEntry["evidence"] {
  const ev: DecisionLogEntry["evidence"] = [
    { label: "Risk score", value: `${memo.risk.score}/100 (grade ${memo.risk.grade})`, source: "Radar scoring rules (see memo components)" },
  ];
  if (memo.pool?.liquidityUsd != null)
    ev.push({ label: "Liquidity", value: `$${memo.pool.liquidityUsd.toLocaleString("en-US")}`, source: memo.pool.source });
  if (memo.holders?.top10Pct != null)
    ev.push({ label: "Top-10 holders", value: `${memo.holders.top10Pct.toFixed(1)}% of supply`, source: memo.holders.source });
  if (memo.security)
    ev.push({
      label: "Mint authority",
      value: memo.security.mintAuthority === null ? "revoked" : `active (${memo.security.mintAuthority})`,
      source: memo.security.source,
    });
  if (memo.pool?.priceUsd != null)
    ev.push({ label: "Price", value: `$${memo.pool.priceUsd}`, source: memo.pool.source });
  return ev;
}

/** Evaluate exits for open positions against fresh memos. Mutates paper state. */
export function evaluateExits(paper: PaperState, memos: Map<string, TokenMemo>, now: Date, demoData: boolean): DecisionLogEntry[] {
  const made: DecisionLogEntry[] = [];
  for (const pos of paper.positions.filter((p) => p.status === "open")) {
    const memo = memos.get(pos.tokenAddress);
    if (!memo || memo.pool?.priceUsd == null) continue;
    const price = memo.pool.priceUsd;
    const pnlPct = ((price - pos.entryPriceUsd) / pos.entryPriceUsd) * 100;
    const heldHours = (now.getTime() - Date.parse(pos.entryAt)) / 3_600_000;

    let reason: string | null = null;
    if (pnlPct >= PAPER_RULES.takeProfitPct) reason = `Take profit: +${pnlPct.toFixed(1)}% vs entry (rule ≥ +${PAPER_RULES.takeProfitPct}%)`;
    else if (pnlPct <= PAPER_RULES.stopLossPct) reason = `Stop loss: ${pnlPct.toFixed(1)}% vs entry (rule ≤ ${PAPER_RULES.stopLossPct}%)`;
    else if (memo.risk.score < PAPER_RULES.exitScoreBelow) reason = `Risk score fell to ${memo.risk.score}/100 (rule: exit below ${PAPER_RULES.exitScoreBelow})`;
    else if (heldHours > PAPER_RULES.maxHoldHours) reason = `Max hold reached: ${heldHours.toFixed(1)}h (rule ≤ ${PAPER_RULES.maxHoldHours}h)`;

    if (reason) {
      pos.status = "closed";
      pos.exitPriceUsd = price;
      pos.exitAt = now.toISOString();
      pos.exitReason = reason;
      pos.realizedPnlUsd = (price - pos.entryPriceUsd) * pos.quantity;
      paper.cashUsd += pos.costBasisUsd + pos.realizedPnlUsd;
      const entry: DecisionLogEntry = {
        id: decisionId(now), at: now.toISOString(), action: "exit",
        tokenAddress: pos.tokenAddress, symbol: pos.symbol, reason,
        evidence: evidenceOf(memo), demoData,
      };
      paper.decisions.push(entry);
      made.push(entry);
    } else {
      const entry: DecisionLogEntry = {
        id: decisionId(now), at: now.toISOString(), action: "hold",
        tokenAddress: pos.tokenAddress, symbol: pos.symbol,
        reason: `Holding: ${pnlPct >= 0 ? "+" : ""}${pnlPct.toFixed(1)}% vs entry, score ${memo.risk.score}/100, held ${heldHours.toFixed(1)}h — no exit rule triggered`,
        evidence: evidenceOf(memo), demoData,
      };
      paper.decisions.push(entry);
      made.push(entry);
    }
  }
  return made;
}

/** Evaluate entries for candidate memos. Mutates paper state. */
export function evaluateEntries(paper: PaperState, memos: TokenMemo[], now: Date, demoData: boolean): DecisionLogEntry[] {
  const made: DecisionLogEntry[] = [];
  const openAddrs = new Set(paper.positions.filter((p) => p.status === "open").map((p) => p.tokenAddress));
  const positionSize = paper.startingCapitalUsd * PAPER_RULES.positionFraction;

  // Best scores first so limited slots go to the strongest candidates.
  const ranked = [...memos].sort((a, b) => b.risk.score - a.risk.score);

  for (const memo of ranked) {
    const price = memo.pool?.priceUsd ?? memo.tokenInfo?.priceUsd ?? null;
    if (price === null || price <= 0) continue;
    if (openAddrs.has(memo.tokenAddress)) continue;

    const failures: string[] = [];
    if (memo.risk.score < PAPER_RULES.minScore) failures.push(`score ${memo.risk.score} < ${PAPER_RULES.minScore}`);
    const liq = memo.pool?.liquidityUsd ?? memo.tokenInfo?.totalReserveUsd ?? null;
    if (liq === null || liq < PAPER_RULES.minLiquidityUsd) failures.push(`liquidity ${liq === null ? "unknown" : `$${liq.toLocaleString("en-US")}`} < $${PAPER_RULES.minLiquidityUsd.toLocaleString("en-US")}`);
    const top10 = memo.holders?.top10Pct ?? null;
    if (top10 === null || top10 > PAPER_RULES.maxTop10Pct) failures.push(`top-10 concentration ${top10 === null ? "unknown" : `${top10.toFixed(1)}%`} > ${PAPER_RULES.maxTop10Pct}%`);
    if (!memo.security || memo.security.mintAuthority !== null) failures.push("mint authority not revoked (hard gate)");
    const vol = memo.pool?.volume24hUsd ?? memo.tokenInfo?.volume24hUsd ?? null;
    if (vol === null || vol < PAPER_RULES.minVolume24hUsd) failures.push(`24h volume ${vol === null ? "unknown" : `$${vol.toLocaleString("en-US")}`} < $${PAPER_RULES.minVolume24hUsd.toLocaleString("en-US")}`);

    const openCount = paper.positions.filter((p) => p.status === "open").length;
    if (failures.length === 0 && openCount >= PAPER_RULES.maxOpenPositions) {
      failures.push(`portfolio full (${PAPER_RULES.maxOpenPositions} open positions)`);
    }
    if (failures.length === 0 && paper.cashUsd < positionSize) {
      failures.push("insufficient paper cash for a standard position");
    }

    if (failures.length === 0) {
      const quantity = positionSize / price;
      paper.positions.push({
        tokenAddress: memo.tokenAddress, symbol: memo.symbol,
        entryPriceUsd: price, entryAt: now.toISOString(), quantity,
        costBasisUsd: positionSize, entryScore: memo.risk.score,
        status: "open", exitPriceUsd: null, exitAt: null, exitReason: null, realizedPnlUsd: null,
      });
      paper.cashUsd -= positionSize;
      const entry: DecisionLogEntry = {
        id: decisionId(now), at: now.toISOString(), action: "enter",
        tokenAddress: memo.tokenAddress, symbol: memo.symbol,
        reason: `Entered paper position of $${positionSize.toLocaleString("en-US")} at $${price}: score ${memo.risk.score}/100, liquidity $${(liq ?? 0).toLocaleString("en-US")}, top-10 ${(top10 ?? 0).toFixed(1)}%, mint revoked, 24h volume $${(vol ?? 0).toLocaleString("en-US")} — all entry rules pass`,
        evidence: evidenceOf(memo), demoData,
      };
      paper.decisions.push(entry);
      made.push(entry);
    } else {
      // Log skips only for new-pool discoveries so the log stays meaningful.
      const via = memo.pool?.discoveredVia;
      if (via === "new_pools" || via === "megafilter") {
        const entry: DecisionLogEntry = {
          id: decisionId(now), at: now.toISOString(), action: "skip",
          tokenAddress: memo.tokenAddress, symbol: memo.symbol,
          reason: `Skipped new-pool candidate: ${failures.join("; ")}`,
          evidence: evidenceOf(memo), demoData,
        };
        paper.decisions.push(entry);
        made.push(entry);
      }
    }
  }
  return made;
}

export function paperEquity(paper: PaperState, prices: Map<string, number>): {
  cashUsd: number; openValueUsd: number; equityUsd: number; realizedPnlUsd: number; unrealizedPnlUsd: number;
} {
  let openValue = 0;
  let unrealized = 0;
  let realized = 0;
  for (const pos of paper.positions) {
    if (pos.status === "open") {
      const price = prices.get(pos.tokenAddress) ?? pos.entryPriceUsd;
      openValue += price * pos.quantity;
      unrealized += (price - pos.entryPriceUsd) * pos.quantity;
    } else if (pos.realizedPnlUsd !== null) {
      realized += pos.realizedPnlUsd;
    }
  }
  return {
    cashUsd: paper.cashUsd,
    openValueUsd: openValue,
    equityUsd: paper.cashUsd + openValue,
    realizedPnlUsd: realized,
    unrealizedPnlUsd: unrealized,
  };
}
