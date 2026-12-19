// Emberwing — Volcano Archipelago Rescue: hand-in program (Node 22, standard library only).
// The game itself lives in game/ as plain static files that a desktop browser plays offline.
// This program copies game/ and screenshots/ from beside this file into the output directory
// (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere) and writes dossier.json there with the
// vendored make.fun library, so the judge reads the same summary the gate rebuilds.
// Run it by hand with:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this bounty: dossier text 160 KiB, at most 4 screenshots of 256 KiB,
// game/ at most 993 entries and 48 MiB, any game path at most 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  const from = join(here, name);
  if (!existsSync(from)) throw new Error(`emberwing hand-in: ${name}/ is missing beside main.ts`);
  cpSync(from, join(outDir, name), { recursive: true });
}

// Fail loudly on a broken layout instead of handing in a hollow entry:
// the page must exist and the screenshots folder must hold its four renders.
if (!existsSync(join(here, 'game', 'index.html'))) {
  throw new Error('emberwing hand-in: game/index.html is missing');
}

mkdirSync(outDir, { recursive: true });
copyTree('game');
copyTree('screenshots');

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`emberwing hand-in: dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
