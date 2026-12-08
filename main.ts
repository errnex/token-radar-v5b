// Token Radar, radar-3 entry (Node 22, standard library only).
//
// DASHBOARD_VERSION = 'cover-5b': cover-first dashboard — compact header, KPI strip,
// the 758-protocol ledger and the self-check strip, then the board table immediately
// with single-line rows, so the first screen shows 14 ranked rows. Presentation only:
// the model in lib/model.ts is unchanged (MODEL_VERSION stays 'radar-3'), and the board
// this program writes is byte-identical to v3's.
//
// Reads the sealed snapshot, scores every pre-token protocol with the model in lib/model.ts,
// writes the ranked board to /output/board.json and the dashboard's data beside the page,
// copies dashboard/ and screenshots/ into /output, and writes /output/dossier.json with the
// vendored make.fun library, exactly as the gate's scorer rebuilds it.
//
// The program is deterministic: the same snapshot in gives the same bytes out, every run. It
// takes no network and reads nothing outside the snapshot and this repository.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildBoard, buildRadar, dataScript, parseSnapshot, verdictFor } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const DASHBOARD_VERSION = 'cover-5b';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The caps the gate enforces on the dossier's own inputs. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** The value of `--name <value>` (or `--name=<value>`), else `fallback`. */
function flag(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

function fail(message: string): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(1);
}

const inputArg = flag('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  fail(`no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input`);
}
const out = flag('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const radar = buildRadar(snapshot);
const board = buildBoard(radar);
const issues = boardIssue(radar);
if (issues.length > 0) fail(`the model wrote a board the gate refuses: ${issues.join('; ')}`);

// The dashboard's data must agree with the board row for row, or the page would show a number
// board.json does not carry. The check is cheap and the judge reads both.
for (const row of radar.rows) {
  const boardRow = board[row.rank - 1]!;
  if (
    boardRow.slug !== row.slug ||
    boardRow.implied_value_usd !== row.implied_value_usd ||
    boardRow.launch_value_usd !== row.launch_value_usd ||
    boardRow.token_odds !== row.token_odds ||
    boardRow.farm_steps.join('\n') !== row.farm_steps.join('\n')
  ) {
    fail(`data.js row ${row.rank} disagrees with board.json`);
  }
}

// The dashboard's self-check strip names this file's short hash, computed at build time, so
// the page can prove it was built from the same source the bundle carries.
radar.checksum = createHash('sha256').update(readFileSync(join(here, 'main.ts'))).digest('hex').slice(0, 8);

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's top-level regular files into `to`, skipping dot-names. */
function copyFlat(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashboardFiles = copyFlat(join(here, 'dashboard'), join(out, 'dashboard'));
if (!dashboardFiles.includes('index.html')) fail('dashboard/ holds no index.html: the page has no entry point');
const shots = copyFlat(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) fail(`screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view`);
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) fail(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`);
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }),
);

const top = board.slice(0, 3).map((r) => `#${r.rank} ${r.slug} $${r.implied_value_usd.toLocaleString('en-US')}`).join(', ');
const verdicts = { Farm: 0, Marginal: 0, Skip: 0 };
for (const row of radar.rows) verdicts[verdictFor(row, radar.farm_defaults).verdict]++;
const laneLine = radar.lanes.map((l) => `${l.lane} ${l.count}`).join(', ');
process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token radar: lanes: ${laneLine}\n` +
    `token radar: value ${radar.value.equation}; leave-one-out miss ${radar.value.loo_miss}, walk-forward miss ${radar.value.walkforward_miss} (flat baseline ${radar.value.flat_loo_miss} / ${radar.value.flat_walkforward_miss})\n` +
    `token radar: odds ${radar.odds.equation}; 5-fold CV Brier ${radar.odds.cv_brier} against base rate ${radar.odds.base_brier} (in-sample Brier ${radar.odds.brier}, base rate ${radar.odds.base_rate}, n=${radar.odds.fit_n})\n` +
    `token radar: ranges honest on live tokens: ${radar.ranges.honesty_p25_p75 * 100}% inside P25-P75, ${radar.ranges.honesty_p10_p90 * 100}% inside P10-P90 (n=${radar.ranges.honest_n})\n` +
    `token radar: farm verdicts at the defaults: Farm ${verdicts.Farm}, Marginal ${verdicts.Marginal}, Skip ${verdicts.Skip}\n` +
    `token radar: top rows: ${top}\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (${dashboardFiles.length} files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n` +
    `token radar: dashboard ${DASHBOARD_VERSION} (DASHBOARD_VERSION = '${DASHBOARD_VERSION}'), model ${radar.model_version} unchanged\n`,
);
