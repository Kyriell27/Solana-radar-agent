/** Radar state persistence (data/state.json). */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "./paths.js";
import type { RadarState } from "./types.js";
import { newPaperState } from "./paper.js";

const DATA_DIR = dataDir();
const STATE_PATH = join(DATA_DIR, "state.json");

export function freshState(demoData: boolean, paperStartingCapitalUsd: number): RadarState {
  return {
    lastScanAt: null,
    demoData,
    memos: [],
    alerts: [],
    paper: newPaperState(paperStartingCapitalUsd),
    walletWatch: null,
    scanCount: 0,
  };
}

export function loadState(demoData: boolean, paperStartingCapitalUsd: number): RadarState {
  try {
    if (existsSync(STATE_PATH)) {
      const parsed = JSON.parse(readFileSync(STATE_PATH, "utf8")) as RadarState;
      // Never mix demo and live state.
      if (parsed.demoData === demoData && parsed.paper) return parsed;
    }
  } catch {
    // Corrupt state file: start fresh rather than crash.
  }
  return freshState(demoData, paperStartingCapitalUsd);
}

export function saveState(state: RadarState): void {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
}

export function statePath(): string {
  return STATE_PATH;
}
