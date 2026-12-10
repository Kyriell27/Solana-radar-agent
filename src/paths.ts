/** Project-root resolution that works from both src/ (tsx) and dist/src/ (tsc). */

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export function projectRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, "package.json"))) return dir;
    dir = dirname(dir);
  }
  return dir;
}

export function fixturesDir(): string {
  return join(projectRoot(), "fixtures");
}

export function dataDir(): string {
  return join(projectRoot(), "data");
}

export function publicDir(): string {
  return join(projectRoot(), "public");
}
