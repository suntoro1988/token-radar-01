// main.ts - the program the grader runs (Node 22, standard library only, no network).
// It reads the sealed snapshot, runs the value model in dashboard/radar.js (the same
// file the page runs), writes board.json, the page's data, the page and its
// screenshots, then the dossier the judge reads.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const RADAR = require(join(here, 'dashboard', 'radar.js'));

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const inputPath = argValue('--input') ?? '/input/snapshot.json';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The output folder can be a mount point: never delete it, only the parts this
// program writes, so a second run starts from the same place as the first.
mkdirSync(outDir, { recursive: true });
for (const part of ['dashboard', 'screenshots']) {
  const p = join(outDir, part);
  if (existsSync(p)) rmSync(p, { recursive: true, force: true });
}

const snap = JSON.parse(readFileSync(inputPath, 'utf8'));
const result = RADAR.run(snap);
const rows = RADAR.boardRows(result);

// board.json: the ranked board the gate checks, one row per pre-token protocol.
const board = {
  title: 'Pre-Token Radar',
  as_of: snap.as_of,
  source: snap.source,
  implied_value: 'launch value (fitted on traded tokens from TVL, 7-day growth and time with no token) x launch odds (the record of similar peers)',
  plan_defaults: result.opt,
  digest: result.digest,
  rows,
};
writeFileSync(join(outDir, 'board.json'), JSON.stringify(board, null, 1) + '\n');

// data.js beside the page: the snapshot itself, so the page refits the model,
// plus the digest of the board main.ts wrote, which the page checks against.
const data = 'window.SNAPSHOT = ' + JSON.stringify(snap) + ';\nwindow.BOARD_DIGEST = ' + result.digest + ';\n';
writeFileSync(join(outDir, 'data.js'), data);

function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from).sort()) {
    const src = join(from, name);
    const st = statSync(src);
    if (st.isDirectory()) copyTree(src, join(to, name));
    else if (st.isFile()) copyFileSync(src, join(to, name));
  }
}
copyTree(join(here, 'dashboard'), join(outDir, 'dashboard'));
copyTree(join(here, 'screenshots'), join(outDir, 'screenshots'));

// dossier.json: exactly what the gate rebuilds, with the gate's own cap.
writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, { text_max_bytes: 65536 }));

const watch = rows.filter((r: { slug: string }) => snap.watchlist.includes(r.slug)).length;
console.log(`board: ${rows.length} rows, watchlist ${watch}/${snap.watchlist.length}, digest ${result.digest}`);
