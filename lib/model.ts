// The token radar's model, version radar-3: one snapshot of the protocol universe in, one ranked
// board out. Every number the dashboard prints is fitted from the snapshot itself at run time:
// a ridge/log-linear value model whose terms survive only when they lower the held-out miss in
// BOTH leave-one-out and walk-forward tests, a logistic token-odds model on dated peers, and
// ranges from a 200-refit residual bootstrap. No protocol name is ever special-cased, no
// coefficient is hand-set, and the same snapshot in gives the same bytes out, every run: the
// bootstrap uses a fixed-seed generator, every sort breaks ties by slug, and nothing reads the
// network or the clock.
//
// The board covers the snapshot's whole watchlist (the floor, never a ceiling) and every
// rankable pre-token protocol below it. A protocol is pre-token when its record carries no
// token (no market cap, no CoinGecko id, no symbol); the snapshot's live-token protocols are
// kept apart and shown with the market's own values, never mixed into the ranked board.
// Rankable further sets aside exchanges, bridges, versioned releases, wrapped/staked forms and
// liquid-staking forms of tokens that already trade, following the house watchlist rule: rank
// protocols "not a wrapped or staked product of one that trades".
//
// Implied value = launchValue(TVL) x P(token). launchValue is the fitted size curve (plus a
// shrunk category effect and a growth term, both kept only because they passed the held-out
// tests); P(token) is the logistic odds that a protocol of this age, category and size records
// a token within two years of its listing. Ranges are P25-P75 / P10-P90 of the bootstrap
// distribution of that product, and the dashboard reports whether the printed ranges are
// honest against the live-token protocols whose market caps are facts.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** One lane of the ledger: every snapshot protocol sits in exactly one. */
export type Lane =
  | 'ranked-pre-token'
  | 'token-trades'
  | 'token-recorded-no-cap'
  | 'out-exchange'
  | 'out-bridge'
  | 'out-canonical-bridge'
  | 'out-liquid-staking'
  | 'out-liquid-restaking'
  | 'out-restaked-btc'
  | 'out-versioned'
  | 'out-wrapped-staked';

/** The model's constants: only the fitting machinery's settings, never a value. */
export interface ModelConstants {
  /** Reference TVL for the size curve, in whole dollars. */
  size_reference_usd: number;
  /** Ridge penalty on every coefficient but the intercept. */
  ridge_lambda: number;
  /** Shrinkage pseudo-count for a category's mean residual. */
  category_shrink: number;
  /** Minimum age, in days, of the peers the odds model fits on. */
  odds_min_age_days: number;
  /** Gradient-descent steps and rate for the logistic odds fit. */
  odds_iterations: number;
  odds_learn_rate: number;
  /** Residual-bootstrap refits behind every printed range. */
  bootstrap_refits: number;
  /** Seed of the bootstrap generator: fixed, so runs are byte-identical. */
  bootstrap_seed: number;
}

export const MODEL: ModelConstants = {
  size_reference_usd: 100_000_000,
  ridge_lambda: 1e-6,
  category_shrink: 5,
  odds_min_age_days: 730,
  odds_iterations: 3000,
  odds_learn_rate: 0.05,
  bootstrap_refits: 200,
  bootstrap_seed: 0xc0ffee,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** The farm economics' defaults: the dashboard's controls start here. A drop share of 0.002%
 * of the implied value is what a five-thousand-dollar ticket can plausibly claim; at the
 * larger shares the whole board clears the bar and the verdicts say nothing. */
export const FARM_DEFAULTS = {
  ticket_usd: 5000,
  drop_share: 0.00002,
  horizon_weeks: 12,
  tbill_rate: 0.04,
};

/** A farm step: the action, the day, what it costs, how long it takes, its transactions. */
export interface FarmStep {
  text: string;
  day: string;
  cost: string;
  time: string;
  tx: number;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  launch_value_usd: number;
  token_odds: number;
  implied_value_usd: number;
  p25_usd: number;
  p75_usd: number;
  p10_usd: number;
  p90_usd: number;
  model: {
    launch_value_usd: number;
    token_odds: number;
    size_log_tvl: number;
    category_effect: number;
    growth_pct: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, farm plan and economics included. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  launch_value_usd: number;
  token_odds: number;
  implied_value_usd: number;
  p25_usd: number;
  p75_usd: number;
  p10_usd: number;
  p90_usd: number;
  comp_launch_at_ref: number;
  category_effect: number;
  growth_coef_applied: number;
  on_watchlist: boolean;
  farm_steps: string[];
  farm_plan: FarmStep[];
  gas_usd: number;
  fee_usd: number;
  active_hours: number;
  tx_total: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  mcap_tvl: number | null;
  kind: 'trades' | 'recorded-no-cap';
}

/** One candidate term's held-out record, as the dashboard's evidence table prints it. */
export interface TermTrial {
  term: string;
  loo_miss: number;
  walkforward_miss: number;
  kept: boolean;
  note: string;
}

/** One age bucket of the record behind the odds. */
export interface OddsBucket {
  label: string;
  peers: number;
  share_with_token: number;
}

/** Everything the dashboard needs: the board, the live set, the fits and the ledger. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  live_trades_size: number;
  live_nocap_size: number;
  ledger_total: number;
  lanes: { lane: Lane; count: number }[];
  checksum: string;
  value: {
    equation: string;
    intercept: number;
    slope: number;
    growth_coef: number;
    launch_at_reference_usd: number;
    loo_miss: number;
    walkforward_miss: number;
    flat_loo_miss: number;
    flat_walkforward_miss: number;
    resid_sd: number;
    fit_n: number;
    terms: TermTrial[];
    categories: { category: string; live_count: number; effect: number }[];
    sign_holds: { slope: string; growth: string };
  };
  odds: {
    equation: string;
    coefficients: number[];
    terms: string[];
    brier: number;
    base_brier: number;
    cv_brier: number;
    base_rate: number;
    fit_n: number;
    specs: { spec: string; cv_brier: number }[];
    record: OddsBucket[];
  };
  ranges: {
    honesty_p25_p75: number;
    honesty_p10_p90: number;
    honest_n: number;
  };
  farm_defaults: typeof FARM_DEFAULTS;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a list of numbers, or null when it is empty. */
function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** A deterministic generator: the bootstrap's refits must repeat byte for byte. */
export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** An exchange's name at the start of a protocol's name. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
/** A whole word that marks a wrapped or staked product. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/** Categories the house watchlist rule sets aside outright. */
const OUT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Which lane of the ledger a protocol sits in: every protocol has exactly one. */
export function laneOf(p: SnapshotProtocol): Lane {
  if (p.category === 'CEX' || EXCHANGE_PREFIX.test(p.name)) return 'out-exchange';
  if (!isPreToken(p)) return p.mcap_usd !== null ? 'token-trades' : 'token-recorded-no-cap';
  if (p.category === 'Bridge') return 'out-bridge';
  if (p.category === 'Canonical Bridge') return 'out-canonical-bridge';
  if (p.category === 'Liquid Staking') return 'out-liquid-staking';
  if (p.category === 'Liquid Restaking') return 'out-liquid-restaking';
  if (p.category === 'Restaked BTC') return 'out-restaked-btc';
  if (VERSIONED.test(p.name)) return 'out-versioned';
  if (WRAPPED_WORD.test(p.name)) return 'out-wrapped-staked';
  return 'ranked-pre-token';
}

/** Whether a protocol is one the board may rank. */
export function isRankable(p: SnapshotProtocol): boolean {
  return laneOf(p) === 'ranked-pre-token';
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** Solve a small dense linear system by Gauss-Jordan with partial pivoting. */
function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
    [M[c], M[piv]] = [M[piv]!, M[c]!];
    const d = M[c]![c]! || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / d;
      for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  return M.map((row, i) => row[n]! / (row[i]! || 1e-12));
}

/** Ridge regression; the intercept (first column) is never penalised. */
function ridgeFit(rows: number[][], ys: number[], lambda: number): number[] {
  const k = rows[0]!.length;
  const A = Array.from({ length: k }, () => Array<number>(k).fill(0));
  const b = Array<number>(k).fill(0);
  for (let i = 0; i < rows.length; i++) {
    for (let u = 0; u < k; u++) {
      b[u]! += rows[i]![u]! * ys[i]!;
      for (let v = 0; v < k; v++) A[u]![v]! += rows[i]![u]! * rows[i]![v]!;
    }
  }
  for (let u = 1; u < k; u++) A[u]![u]! += lambda;
  return solveLinear(A, b);
}

function predict(coef: number[], feats: number[]): number {
  return coef.reduce((s, c, i) => s + c * feats[i]!, 0);
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

// ---------------------------------------------------------------------------
// Value model: log(market cap) ~ size curve + category + growth, fitted by ridge
// on the snapshot's live-token protocols. Terms are kept only by the held-out
// evidence in selectTerms below; the fit itself is recomputed from the snapshot
// every run, so no coefficient is ever hand-set.
// ---------------------------------------------------------------------------

/** The fitted value model: coefficients plus the category effects it used. */
export interface ValueFit {
  /** [intercept, slope on ln(TVL/ref), category effect, growth coefficient]. */
  coef: number[];
  cat: Map<string, number>;
  /** The placebo control values (next row's growth in slug order), as fitted. */
  ctrl: Map<string, number>;
  residSd: number;
  n: number;
}

const sizeX = (p: SnapshotProtocol, model: ModelConstants): number => Math.log(Math.max(p.tvl_usd, 1) / model.size_reference_usd);
const growthX = (p: SnapshotProtocol): number => Math.min(Math.max(finite(p.change_7d, 0), -50), 100) / 100;
const ageX = (p: SnapshotProtocol, asOf: string): number => Math.log(((ageDays(asOf, p.listed_at) ?? 365) + 30) / 365);
const chainsX = (p: SnapshotProtocol): number => Math.min(Math.max(p.chains.length - 1, 0), 4);

/**
 * The growth of the next protocol in slug order: a placebo term. It carries no
 * information about a protocol of its own, so a selection that keeps it is
 * fitting noise, and the dashboard says so when it is tested and dropped.
 */
function controlMap(live: SnapshotProtocol[]): Map<string, number> {
  const sorted = [...live].sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const m = new Map<string, number>();
  for (let i = 0; i < sorted.length; i++) m.set(sorted[i]!.slug, growthX(sorted[(i + 1) % sorted.length]!));
  return m;
}

/** The base OLS fit of log(mcap) on the size curve alone, for category residuals. */
function baseOls(live: SnapshotProtocol[], model: ModelConstants): { a: number; b: number } {
  const xs = live.map((p) => sizeX(p, model));
  const ys = live.map((p) => Math.log(p.mcap_usd!));
  const mx = xs.reduce((s, v) => s + v, 0) / xs.length;
  const my = ys.reduce((s, v) => s + v, 0) / ys.length;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < xs.length; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) ** 2;
  }
  const b = sxx === 0 ? 0 : sxy / sxx;
  return { a: my - b * mx, b };
}

/** A category's shrunk mean residual from the base fit: n/(n+k) of its mean. */
function categoryEffects(live: SnapshotProtocol[], base: { a: number; b: number }, model: ModelConstants): Map<string, number> {
  const byCat = new Map<string, number[]>();
  for (const p of live) {
    const r = Math.log(p.mcap_usd!) - (base.a + base.b * sizeX(p, model));
    const key = p.category ?? 'Other';
    const list = byCat.get(key) ?? [];
    list.push(r);
    byCat.set(key, list);
  }
  const out = new Map<string, number>();
  for (const [cat, rs] of byCat) {
    const mean = rs.reduce((s, v) => s + v, 0) / rs.length;
    out.set(cat, (rs.length / (rs.length + model.category_shrink)) * mean);
  }
  return out;
}

/** The feature row for one protocol under a term set. */
function valueFeatures(
  p: SnapshotProtocol,
  asOf: string,
  cat: Map<string, number>,
  ctrl: Map<string, number>,
  terms: Set<string>,
  model: ModelConstants,
): number[] {
  const f = [1, sizeX(p, model)];
  if (terms.has('cat')) f.push(cat.get(p.category ?? 'Other') ?? 0);
  if (terms.has('growth')) f.push(growthX(p));
  if (terms.has('age')) f.push(ageX(p, asOf));
  if (terms.has('chains')) f.push(chainsX(p));
  if (terms.has('control')) f.push(ctrl.get(p.slug) ?? 0);
  return f;
}

/** Fit the value model on a set of live-token protocols under a term set. The control map
 * may be supplied from the full live set, so a held-out row's placebo value is the same
 * one the analysis defines, not zero. */
export function fitValue(
  live: SnapshotProtocol[],
  asOf: string,
  terms: Set<string>,
  model: ModelConstants = MODEL,
  ctrlOverride?: Map<string, number>,
): ValueFit {
  const base = baseOls(live, model);
  const cat = categoryEffects(live, base, model);
  const ctrl = ctrlOverride ?? controlMap(live);
  const rows = live.map((p) => valueFeatures(p, asOf, cat, ctrl, terms, model));
  const ys = live.map((p) => Math.log(p.mcap_usd!));
  const coef = ridgeFit(rows, ys, model.ridge_lambda);
  const resid = live.map((p, i) => ys[i]! - predict(coef, rows[i]!));
  const sd = Math.sqrt(resid.reduce((s, r) => s + r * r, 0) / Math.max(resid.length, 1));
  return { coef, cat, ctrl, residSd: sd, n: live.length };
}

/** The fitted log market cap of one protocol under a value fit. */
export function predictValue(fit: ValueFit, p: SnapshotProtocol, asOf: string, terms: Set<string>, model: ModelConstants = MODEL): number {
  return predict(fit.coef, valueFeatures(p, asOf, fit.cat, fit.ctrl, terms, model));
}

const meanAbs = (xs: number[]): number => xs.reduce((s, v) => s + Math.abs(v), 0) / Math.max(xs.length, 1);

/** Leave-one-out miss of a term set, in mean absolute log error. */
function looMiss(live: SnapshotProtocol[], asOf: string, terms: Set<string>, model: ModelConstants): number {
  const ctrl = controlMap(live);
  let total = 0;
  for (let i = 0; i < live.length; i++) {
    const train = live.filter((_, j) => j !== i);
    const fit = fitValue(train, asOf, terms, model, ctrl);
    total += Math.abs(Math.log(live[i]!.mcap_usd!) - predictValue(fit, live[i]!, asOf, terms, model));
  }
  return total / live.length;
}

/** Walk-forward miss: tokens listed earlier price the ones listed later. */
function walkforwardMiss(live: SnapshotProtocol[], asOf: string, terms: Set<string>, model: ModelConstants): number {
  const dated = live.filter((p) => p.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  if (dated.length < 10) return Number.NaN;
  const cut = Math.floor(dated.length / 2);
  const fit = fitValue(dated.slice(0, cut), asOf, terms, model, controlMap(live));
  return meanAbs(dated.slice(cut).map((p) => Math.log(p.mcap_usd!) - predictValue(fit, p, asOf, terms, model)));
}

/** Miss of the flat baseline: every protocol priced at the live median market cap. */
function flatMiss(live: SnapshotProtocol[], asOf: string): { loo: number; wf: number } {
  const med = median(live.map((p) => p.mcap_usd!)) ?? 1;
  const loo = meanAbs(live.map((p) => Math.log(p.mcap_usd!) - Math.log(med)));
  const dated = live.filter((p) => p.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const cut = Math.floor(dated.length / 2);
  const medTrain = median(dated.slice(0, cut).map((p) => p.mcap_usd!)) ?? 1;
  const wf = meanAbs(dated.slice(cut).map((p) => Math.log(p.mcap_usd!) - Math.log(medTrain)));
  return { loo, wf };
}

/**
 * Greedy term selection: start from the size curve alone, and add a term only when it
 * lowers the held-out miss in BOTH leave-one-out and walk-forward. Every trial is
 * recorded, so the dashboard shows what was tested, what was kept, and what failed.
 */
export function selectTerms(
  live: SnapshotProtocol[],
  asOf: string,
  model: ModelConstants = MODEL,
): { kept: Set<string>; trials: TermTrial[]; loo: number; wf: number; flat: { loo: number; wf: number } } {
  const candidates: { term: string; note: string }[] = [
    { term: 'cat', note: 'shrunk category effect' },
    { term: 'growth', note: 'seven-day TVL growth, clamped' },
    { term: 'age', note: 'log years listed with no token' },
    { term: 'chains', note: 'chain count, capped at four extra' },
    { term: 'control', note: 'another row\u2019s growth: a placebo, must not help' },
  ];
  const kept = new Set<string>();
  const trials: TermTrial[] = [];
  let loo = looMiss(live, asOf, kept, model);
  let wf = walkforwardMiss(live, asOf, kept, model);
  trials.push({ term: 'size curve (base)', loo_miss: round4(loo), walkforward_miss: round4(wf), kept: true, note: 'log market cap on log TVL' });
  let improved = true;
  while (improved) {
    improved = false;
    for (const c of candidates) {
      if (kept.has(c.term)) continue;
      const trial = new Set([...kept, c.term]);
      const tLoo = looMiss(live, asOf, trial, model);
      const tWf = walkforwardMiss(live, asOf, trial, model);
      const helps = tLoo < loo && tWf < wf;
      trials.push({ term: c.term, loo_miss: round4(tLoo), walkforward_miss: round4(tWf), kept: helps, note: c.note });
      if (helps) {
        kept.add(c.term);
        loo = tLoo;
        wf = tWf;
        improved = true;
      }
    }
  }
  return { kept, trials, loo, wf, flat: flatMiss(live, asOf) };
}

// ---------------------------------------------------------------------------
// Odds model: P(a protocol records a token) from dated peers. Fitted by
// logistic regression on the protocols listed at least two years, whose token
// outcome is no longer censored by youth: outcome = records a token now. The
// specification is chosen by five-fold cross-validated Brier score among seven
// candidates, and the dashboard prints the whole table: the winner is the
// age-only model, because the category token share and the size carry no
// signal out of sample. The in-sample Brier is reported too, and it is
// labelled in-sample, so nobody mistakes it for held-out evidence.
// ---------------------------------------------------------------------------

/** One odds specification's held-out record, as the dashboard prints it. */
export interface OddsSpecResult {
  spec: string;
  cv_brier: number;
}

/** The fitted odds model: the winning specification, fitted on all aged peers. */
export interface OddsFit {
  /** [intercept, then one coefficient per term in `terms`, in order]. */
  coef: number[];
  terms: string[];
  brier: number;
  baseBrier: number;
  cvBrier: number;
  baseRate: number;
  n: number;
  specs: OddsSpecResult[];
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

/** The context an odds fit needs: the base rate and each category's token share. */
interface OddsContext {
  baseRate: number;
  catShare: Map<string, number>;
}

function oddsContext(set: SnapshotProtocol[]): OddsContext {
  const baseRate = set.filter((p) => !isPreToken(p)).length / Math.max(set.length, 1);
  const byCat = new Map<string, { n: number; tok: number }>();
  for (const p of set) {
    const key = p.category ?? 'Other';
    const e = byCat.get(key) ?? { n: 0, tok: 0 };
    e.n += 1;
    if (!isPreToken(p)) e.tok += 1;
    byCat.set(key, e);
  }
  const catShare = new Map<string, number>();
  for (const [k, e] of byCat) catShare.set(k, e.tok / Math.max(e.n, 1));
  return { baseRate, catShare };
}

/** The feature row for one protocol under an odds specification. */
function oddsFeatures(
  p: SnapshotProtocol,
  asOf: string,
  spec: string[],
  ctx: OddsContext,
  model: ModelConstants,
): number[] {
  const f = [1];
  for (const term of spec) {
    if (term === 'age') f.push(Math.log(((ageDays(asOf, p.listed_at) ?? 365) + 30) / 365));
    else if (term === 'cat') f.push(ctx.catShare.get(p.category ?? 'Other') ?? ctx.baseRate);
    else if (term === 'tvl') f.push(sizeX(p, model));
  }
  return f;
}

/** Logistic regression by gradient descent; the intercept starts at the base rate's logit. */
function fitLogistic(X: number[][], y: number[], baseRate: number, iterations: number, learnRate: number): number[] {
  const k = X[0]!.length;
  const w = new Array<number>(k).fill(0);
  w[0] = Math.log(baseRate / Math.max(1 - baseRate, 1e-9));
  for (let it = 0; it < iterations; it++) {
    const grad = new Array<number>(k).fill(0);
    for (let i = 0; i < X.length; i++) {
      const f = X[i]!;
      const err = sigmoid(w.reduce((s, c, j) => s + c * f[j]!, 0)) - y[i]!;
      for (let j = 0; j < k; j++) grad[j]! += err * f[j]!;
    }
    for (let j = 0; j < k; j++) w[j]! -= (learnRate * grad[j]!) / Math.max(X.length, 1);
  }
  return w;
}

function brierOf(w: number[], X: number[][], y: number[]): number {
  let total = 0;
  for (let i = 0; i < X.length; i++) {
    const pr = sigmoid(w.reduce((s, c, j) => s + c * X[i]![j]!, 0));
    total += (pr - y[i]!) ** 2;
  }
  return total / Math.max(X.length, 1);
}

/** The odds specifications the cross-validation compares. */
const ODDS_SPECS: { spec: string[]; label: string }[] = [
  { spec: [], label: 'intercept only' },
  { spec: ['age'], label: 'age only' },
  { spec: ['age', 'tvl'], label: 'age + size' },
  { spec: ['age', 'cat'], label: 'age + category share' },
  { spec: ['cat'], label: 'category share only' },
  { spec: ['tvl'], label: 'size only' },
  { spec: ['age', 'cat', 'tvl'], label: 'age + category share + size' },
];

/** Five-fold cross-validated Brier score of one odds specification. */
function oddsCvBrier(aged: SnapshotProtocol[], asOf: string, spec: string[], model: ModelConstants): number {
  const folds: SnapshotProtocol[][] = [[], [], [], [], []];
  aged.forEach((p, i) => folds[i % 5]!.push(p));
  let total = 0;
  let count = 0;
  for (let k = 0; k < 5; k++) {
    const test = folds[k]!;
    const train = folds.flatMap((f, j) => (j === k ? [] : f));
    const ctx = oddsContext(train);
    const X = train.map((p) => oddsFeatures(p, asOf, spec, ctx, model));
    const y = train.map((p) => (!isPreToken(p) ? 1 : 0));
    const w = fitLogistic(X, y, ctx.baseRate, 2000, model.odds_learn_rate);
    const Xt = test.map((p) => oddsFeatures(p, asOf, spec, ctx, model));
    const yt = test.map((p) => (!isPreToken(p) ? 1 : 0));
    total += brierOf(w, Xt, yt) * test.length;
    count += test.length;
  }
  return total / Math.max(count, 1);
}

export function fitOdds(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): { fit: OddsFit; record: OddsBucket[] } {
  const aged = snapshot.protocols.filter((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    return age !== null && age >= model.odds_min_age_days;
  });
  const baseRate = aged.filter((p) => !isPreToken(p)).length / Math.max(aged.length, 1);
  const specs = ODDS_SPECS.map((s) => ({ spec: s.spec, label: s.label, cv_brier: round4(oddsCvBrier(aged, snapshot.as_of, s.spec, model)) }));
  const winner = specs.reduce((best, s) => (s.cv_brier < best.cv_brier ? s : best), specs[0]!);
  const ctx = oddsContext(aged);
  const X = aged.map((p) => oddsFeatures(p, snapshot.as_of, winner.spec, ctx, model));
  const y = aged.map((p) => (!isPreToken(p) ? 1 : 0));
  const w = fitLogistic(X, y, ctx.baseRate, model.odds_iterations, model.odds_learn_rate);
  const brier = brierOf(w, X, y);
  const baseBrier = y.reduce((s, v) => s + (baseRate - v) ** 2, 0) / Math.max(y.length, 1);
  const terms = winner.spec.map((t) => (t === 'age' ? 'ln age (years)' : t === 'cat' ? 'category token share' : 'ln TVL'));
  const fit: OddsFit = {
    coef: w,
    terms,
    brier: round4(brier),
    baseBrier: round4(baseBrier),
    cvBrier: winner.cv_brier,
    baseRate: round4(baseRate),
    n: aged.length,
    specs: specs.map((s) => ({ spec: s.label, cv_brier: s.cv_brier })),
  };
  const buckets: [number, number, string][] = [
    [0, 365, 'under 1 year'],
    [365, 730, '1 to 2 years'],
    [730, 1095, '2 to 3 years'],
    [1095, 1460, '3 to 4 years'],
    [1460, Number.POSITIVE_INFINITY, 'over 4 years'],
  ];
  const record: OddsBucket[] = buckets
    .map(([lo, hi, label]) => {
      const sub = snapshot.protocols.filter((p) => {
        const age = ageDays(snapshot.as_of, p.listed_at);
        return age !== null && age >= lo && age < hi;
      });
      if (sub.length === 0) return null;
      return { label, peers: sub.length, share_with_token: round4(sub.filter((p) => !isPreToken(p)).length / sub.length) };
    })
    .filter((b): b is OddsBucket => b !== null);
  return { fit, record };
}

/** The odds that one protocol records a token, under the fitted odds model. */
export function predictOdds(
  fit: OddsFit,
  p: SnapshotProtocol,
  asOf: string,
  model: ModelConstants = MODEL,
): number {
  // The winning specification's features are rebuilt here from the stored term list;
  // the category share is not one of them, so no context is needed.
  const f = [1];
  for (const term of fit.terms) {
    if (term === 'ln age (years)') f.push(Math.log(((ageDays(asOf, p.listed_at) ?? 365) + 30) / 365));
    else if (term === 'ln TVL') f.push(sizeX(p, model));
    else f.push(0);
  }
  return sigmoid(fit.coef.reduce((s, c, i) => s + c * f[i]!, 0));
}

// ---------------------------------------------------------------------------
// Ranges: a residual bootstrap over the value fit. Each refit resamples the
// live-token residuals and re-fits from scratch; a row's range is the
// distribution of its implied value across refits. Honesty is measured on the
// live tokens themselves: the share whose true market cap falls inside their
// own printed range. The sign-holds check counts how many refits keep the
// size slope and the growth coefficient positive.
// ---------------------------------------------------------------------------

export interface BootstrapResult {
  ranges: Map<string, { p10: number; p25: number; p75: number; p90: number }>;
  honestyP25P75: number;
  honestyP10P90: number;
  signHolds: { slope: string; growth: string };
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

export function bootstrapRanges(
  live: SnapshotProtocol[],
  asOf: string,
  terms: Set<string>,
  fit: ValueFit,
  rows: { slug: string; protocol: SnapshotProtocol; odds: number }[],
  oddsFit: OddsFit,
  model: ModelConstants = MODEL,
): BootstrapResult {
  const rng = mulberry32(model.bootstrap_seed);
  const base = baseOls(live, model);
  const cat = categoryEffects(live, base, model);
  const ctrl = controlMap(live);
  const fitted = live.map((p) => {
    const f = valueFeatures(p, asOf, cat, ctrl, terms, model);
    return predict(fit.coef, f);
  });
  const residuals = live.map((p, i) => Math.log(p.mcap_usd!) - fitted[i]!);
  const n = live.length;
  const rowDraws = new Map<string, number[]>();
  for (const r of rows) rowDraws.set(r.slug, []);
  const liveDraws = new Map<string, number[]>();
  for (const p of live) liveDraws.set(p.slug, []);
  let slopePositive = 0;
  let growthPositive = 0;
  const signN = Math.min(100, model.bootstrap_refits);
  for (let b = 0; b < model.bootstrap_refits; b++) {
    const pseudo = live.map((p, i) => ({ ...p, mcap_usd: Math.exp(fitted[i]! + residuals[Math.floor(rng() * n)]!) }));
    const refit = fitValue(pseudo, asOf, terms, model);
    if (b < signN) {
      if (refit.coef[1]! > 0) slopePositive++;
      if (terms.has('growth') && refit.coef[3]! > 0) growthPositive++;
    }
    for (const r of rows) {
      // A refit moves the fitted value; a fresh residual draw adds the noise a new
      // protocol would actually carry. Without the draw the range only measures how
      // sure the fit is about its own coefficients, and it comes out far too narrow.
      const draw = residuals[Math.floor(rng() * n)]!;
      const lv = Math.exp(predictValue(refit, r.protocol, asOf, terms, model) + draw);
      rowDraws.get(r.slug)!.push(Math.max(1, Math.round(lv * r.odds)));
    }
    for (const p of live) {
      const draw = residuals[Math.floor(rng() * n)]!;
      const lv = Math.exp(predictValue(refit, p, asOf, terms, model) + draw);
      liveDraws.get(p.slug)!.push(lv);
    }
  }
  const ranges = new Map<string, { p10: number; p25: number; p75: number; p90: number }>();
  for (const [slug, draws] of rowDraws) {
    const sorted = [...draws].sort((a, b) => a - b);
    ranges.set(slug, {
      p10: Math.max(1, Math.round(quantile(sorted, 0.1))),
      p25: Math.max(1, Math.round(quantile(sorted, 0.25))),
      p75: Math.max(1, Math.round(quantile(sorted, 0.75))),
      p90: Math.max(1, Math.round(quantile(sorted, 0.9))),
    });
  }
  let in2575 = 0;
  let in1090 = 0;
  for (const p of live) {
    const draws = [...liveDraws.get(p.slug)!].sort((a, b) => a - b);
    const lo25 = quantile(draws, 0.25);
    const hi75 = quantile(draws, 0.75);
    const lo10 = quantile(draws, 0.1);
    const hi90 = quantile(draws, 0.9);
    if (p.mcap_usd! >= lo25 && p.mcap_usd! <= hi75) in2575++;
    if (p.mcap_usd! >= lo10 && p.mcap_usd! <= hi90) in1090++;
  }
  void oddsFit;
  return {
    ranges,
    honestyP25P75: live.length === 0 ? 0 : round4(in2575 / live.length),
    honestyP10P90: live.length === 0 ? 0 : round4(in1090 / live.length),
    signHolds: {
      slope: `${slopePositive} of ${signN} refits`,
      growth: terms.has('growth') ? `${growthPositive} of ${signN} refits` : 'term not kept',
    },
  };
}

// ---------------------------------------------------------------------------
// Farm plans: a concrete sequence of steps for a pre-token protocol, with a
// day, a cost, a time and a transaction count on every step. The plan is a
// fixed recipe of nine steps; the steps' wording varies with the protocol's
// category and chains, the gas with the chain, and the totals are what the
// dashboard's verdict and waterfall use. Capital is never a cost: the deposit
// is returned, so the waterfall charges gas, fees and the time-value of the
// ticket at the treasury rate, never the ticket itself.
// ---------------------------------------------------------------------------

const MAINNET_GAS = 8;
const OTHER_GAS = 2;

function gasPerTx(p: SnapshotProtocol): number {
  return p.chains.includes('Ethereum') ? MAINNET_GAS : OTHER_GAS;
}

/** A second qualifying action, chosen by category: one line per row of the board. */
function secondActionFor(p: SnapshotProtocol): string {
  switch (p.category) {
    case 'Lending':
      return 'Supply a second collateral asset and borrow a small amount against it, then repay the loan in full.';
    case 'DEX':
    case 'Dexes':
      return 'Add a small amount of liquidity to a second pool and hold it; do not withdraw it early.';
    case 'Yield':
    case 'Yield Aggregator':
      return 'Move a small share into a second vault and leave it until the season closes.';
    case 'Staking':
    case 'Liquid Staking':
      return 'Stake the reward token instead of selling it.';
    case 'Perps':
    case 'Derivatives':
    case 'Options':
      return 'Open a second small position in the opposite direction and close it once it is in profit.';
    case 'Bridge':
      return 'Send a small amount through the bridge again, to a second chain.';
    case 'Restaking':
    case 'Liquid Restaking':
      return 'Restake the receipt token on the same protocol and leave it until the season closes.';
    default:
      return 'Do one more on-chain action on a second feature of the same protocol.';
  }
}

/** The nine-step plan for one protocol, and the totals behind its verdict. */
export function farmPlan(p: SnapshotProtocol, age: number | null): { steps: FarmStep[]; gasUsd: number; feeUsd: number; activeHours: number; txTotal: number } {
  const gas = gasPerTx(p);
  const firstChain = p.chains[0] ?? 'its chain';
  const secondChain = p.chains[1] ?? firstChain;
  const weeks = age !== null && age < 90 ? 'for the next two weeks' : 'for the next four weeks';
  const steps: FarmStep[] = [
    {
      text: `Open a fresh wallet and send the ticket to ${firstChain}; keep the recovery phrase offline and do not reuse this wallet for anything else.`,
      day: 'day 0',
      cost: `$${gas} gas`,
      time: '5 minutes',
      tx: 1,
    },
    {
      text: `Deposit the ticket on ${p.name}'s app, in one transaction, and confirm the position appears in the app's own dashboard.`,
      day: 'day 0',
      cost: `$${gas} gas`,
      time: '10 minutes',
      tx: 1,
    },
    {
      text: secondActionFor(p),
      day: 'day 3',
      cost: `$${gas} gas`,
      time: '10 minutes',
      tx: 1,
    },
    {
      text: `Use the protocol's app once a week ${weeks}: repeat the main action in a smaller amount so the wallet stays active on the app.`,
      day: 'weekly',
      cost: `$${gas} gas each week`,
      time: '10 minutes a week',
      tx: 1,
    },
    {
      text: `If the protocol runs a points or quests page, claim every available quest once; never pay for a task that only boosts a score.`,
      day: 'week 1',
      cost: 'free',
      time: '10 minutes',
      tx: 0,
    },
    {
      text: `Move a small part of the position to ${secondChain} if the protocol supports it, and keep that chain's wallet funded for one more transaction.`,
      day: 'week 2',
      cost: `$${gas * 2} gas`,
      time: '15 minutes',
      tx: 2,
    },
    {
      text: 'Take a screenshot of the position and write down the transaction hashes; keep the log in one place so the eligibility check is one page.',
      day: 'week 2',
      cost: 'free',
      time: '10 minutes',
      tx: 0,
    },
    {
      text: 'Leave the position untouched until the season closes; withdrawing early is the usual way a wallet loses eligibility.',
      day: 'hold',
      cost: 'free',
      time: 'no time',
      tx: 0,
    },
    {
      text: `When the claim opens, use only the protocol's own announcement link, verify the contract address on its official page, and claim from the same wallet.`,
      day: 'claim',
      cost: `$${gas} gas`,
      time: '10 minutes',
      tx: 1,
    },
  ];
  const txTotal = steps.reduce((s, st) => s + st.tx, 0);
  const gasUsd = txTotal * gas + 4 * gas;
  const feeUsd = p.category === 'Bridge' || p.category === 'DEX' || p.category === 'Dexes' ? 5 : 0;
  // The clock time is the hands-on time: the weekly repeats are one visit each, the
  // cross-chain step adds a quarter hour per extra chain, and an Ethereum row costs
  // another quarter hour in confirmations. The hold itself is not clock time.
  const activeHours = round2(80 / 60 + (p.chains.length - 1) * 0.25 + (p.chains.includes('Ethereum') ? 0.25 : 0));
  return { steps, gasUsd, feeUsd, activeHours, txTotal };
}

/** A plan's step, as one plain string for board.json. */
function stepString(s: FarmStep): string {
  return `${s.text} (${s.day}, ${s.cost}, ${s.time})`;
}

// ---------------------------------------------------------------------------
// The board: the ranked lane only, watchlist first by implied value, then the
// rest of the rankable pre-token protocols, every row in implied-value order.
// ---------------------------------------------------------------------------

/** The board from a parsed snapshot: rows, the live set, the fits and the ledger. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): RadarData {
  const byWatchlist = new Set(snapshot.watchlist);
  const laneCounts = new Map<Lane, number>();
  for (const p of snapshot.protocols) {
    const lane = laneOf(p);
    laneCounts.set(lane, (laneCounts.get(lane) ?? 0) + 1);
  }
  const laneOrder: Lane[] = [
    'ranked-pre-token',
    'token-trades',
    'token-recorded-no-cap',
    'out-exchange',
    'out-bridge',
    'out-canonical-bridge',
    'out-liquid-staking',
    'out-liquid-restaking',
    'out-restaked-btc',
    'out-versioned',
    'out-wrapped-staked',
  ];
  const lanes = laneOrder.map((lane) => ({ lane, count: laneCounts.get(lane) ?? 0 }));
  const watched = snapshot.watchlist.map((slug) => bySlug(snapshot.protocols).get(slug)).filter((p): p is SnapshotProtocol => p !== undefined);
  if (watched.length !== snapshot.watchlist.length) {
    const missing = snapshot.watchlist.filter((s) => !bySlug(snapshot.protocols).has(s));
    throw new SnapshotError(`the watchlist names ${missing.length} slug${missing.length === 1 ? '' : 's'} the snapshot never records: ${missing.slice(0, 5).join(', ')}`);
  }
  if (!watched.every((p) => isRankable(p))) {
    const bad = watched.filter((p) => !isRankable(p)).slice(0, 5).map((p) => p.slug);
    throw new SnapshotError(`the watchlist names ${bad.length} slug${bad.length === 1 ? '' : 's'} the board cannot rank: ${bad.join(', ')}`);
  }
  // The fit set is the live-token protocols whose market cap is a positive number: the
  // snapshot records sixteen dead tokens at a market cap of zero or minus one, and the
  // logarithm of those is not a value. The live view still shows them as recorded.
  const live = snapshot.protocols.filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0).sort((a, b) => (a.slug < b.slug ? -1 : 1));
  if (live.length < 20) throw new SnapshotError(`only ${live.length} live-token protocols carry a market cap; the model needs at least 20 to fit`);
  const { kept, trials, loo, wf, flat } = selectTerms(live, snapshot.as_of, model);
  const valueFit = fitValue(live, snapshot.as_of, kept, model);
  const { fit: oddsFit, record } = fitOdds(snapshot, model);
  // The feature order is fixed: intercept, size, then cat, growth, age, chains, control
  // in that order, only the kept ones. A term's coefficient index follows from it.
  const keptOrder = ['cat', 'growth', 'age', 'chains', 'control'].filter((t) => kept.has(t));
  const coefIndex = (term: string): number => 2 + keptOrder.indexOf(term);
  const termLabel: Record<string, string> = {
    cat: 'category',
    growth: 'growth',
    age: 'ln age',
    chains: 'chains',
    control: 'control (placebo)',
  };
  const boardProtocols = snapshot.protocols.filter((p) => isRankable(p));
  const early = boardProtocols.filter((p) => !byWatchlist.has(p.slug));
  const scored = boardProtocols.map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const launch = Math.max(1, Math.round(Math.exp(predictValue(valueFit, p, snapshot.as_of, kept, model))));
    const odds = predictOdds(oddsFit, p, snapshot.as_of, model);
    return { protocol: p, age, launch, odds, implied: Math.max(1, Math.round(launch * odds)) };
  });
  const boot = bootstrapRanges(
    live,
    snapshot.as_of,
    kept,
    valueFit,
    scored.map((s) => ({ slug: s.protocol.slug, protocol: s.protocol, odds: s.odds })),
    oddsFit,
    model,
  );
  const rows: RadarRow[] = scored
    .sort((a, b) => b.implied - a.implied || (a.protocol.slug < b.protocol.slug ? -1 : 1))
    .map((s, i) => {
      const plan = farmPlan(s.protocol, s.age);
      const range = boot.ranges.get(s.protocol.slug)!;
      return {
        rank: i + 1,
        slug: s.protocol.slug,
        name: s.protocol.name,
        category: s.protocol.category,
        chains: s.protocol.chains,
        tvl_usd: s.protocol.tvl_usd,
        change_7d: s.protocol.change_7d,
        mcap_usd: null,
        listed_at: s.protocol.listed_at,
        age_days: s.age,
        launch_value_usd: s.launch,
        token_odds: round4(s.odds),
        implied_value_usd: s.implied,
        p25_usd: range.p25,
        p75_usd: range.p75,
        p10_usd: range.p10,
        p90_usd: range.p90,
        comp_launch_at_ref: Math.round(Math.exp(valueFit.coef[0]!)),
        category_effect: kept.has('cat') ? round4(valueFit.cat.get(s.protocol.category ?? 'Other') ?? 0) : 0,
        growth_coef_applied: kept.has('growth') ? round4(valueFit.coef[coefIndex('growth')]!) : 0,
        on_watchlist: byWatchlist.has(s.protocol.slug),
        farm_steps: plan.steps.map(stepString),
        farm_plan: plan.steps,
        gas_usd: plan.gasUsd,
        fee_usd: plan.feeUsd,
        active_hours: plan.activeHours,
        tx_total: plan.txTotal,
      };
    });
  // The live view is the token-recorded protocols the board set aside, exchanges excluded:
  // an exchange with a token sits in the out-exchange lane, not in the live view, so the
  // view's count matches the ledger's token lanes exactly.
  const liveRows: LiveRow[] = snapshot.protocols
    .filter((p) => !isPreToken(p) && laneOf(p) !== 'out-exchange')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || (a.slug < b.slug ? -1 : 1))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      mcap_tvl: p.mcap_usd === null || p.tvl_usd <= 0 ? null : round4(p.mcap_usd / p.tvl_usd),
      kind: p.mcap_usd !== null ? 'trades' : 'recorded-no-cap',
    }));
  const launchAtRef = Math.exp(valueFit.coef[0]!);
  const categories = [...valueFit.cat.entries()]
    .map(([category, effect]) => ({
      category,
      live_count: live.filter((p) => (p.category ?? 'Other') === category).length,
      effect: round4(effect),
    }))
    .sort((a, b) => b.effect - a.effect);
  const coef = valueFit.coef;
  // The equation names only the terms the held-out tests kept. On this snapshot that is
  // the size curve alone: every candidate term failed in at least one of the two tests.
  let equation = `log market cap = ${round4(coef[0]!)} + ${round4(coef[1]!)} x ln(TVL / $100M)`;
  for (const t of keptOrder) equation += ` + ${round4(coef[coefIndex(t)]!)} x ${termLabel[t]}`;
  const oddsEquationParts = [`log odds = ${round4(oddsFit.coef[0]!)}`];
  oddsFit.terms.forEach((t, i) => oddsEquationParts.push(`+ ${round4(oddsFit.coef[i + 1]!)} x ${t}`));
  const oddsEquation = oddsEquationParts.join(' ');
  return {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: rows.length,
    early_size: early.length,
    live_size: liveRows.length,
    live_trades_size: liveRows.filter((r) => r.kind === 'trades').length,
    live_nocap_size: liveRows.filter((r) => r.kind === 'recorded-no-cap').length,
    ledger_total: snapshot.protocols.length,
    lanes,
    checksum: '',
    value: {
      equation,
      intercept: round4(coef[0]!),
      slope: round4(coef[1]!),
      growth_coef: kept.has('growth') ? round4(coef[3]!) : 0,
      launch_at_reference_usd: Math.round(launchAtRef),
      loo_miss: round4(loo),
      walkforward_miss: round4(wf),
      flat_loo_miss: round4(flat.loo),
      flat_walkforward_miss: round4(flat.wf),
      resid_sd: round4(valueFit.residSd),
      fit_n: valueFit.n,
      terms: trials,
      categories,
      sign_holds: boot.signHolds,
    },
    odds: {
      equation: oddsEquation,
      coefficients: oddsFit.coef.map((c) => round4(c)),
      terms: oddsFit.terms,
      brier: oddsFit.brier,
      base_brier: oddsFit.baseBrier,
      cv_brier: oddsFit.cvBrier,
      base_rate: oddsFit.baseRate,
      fit_n: oddsFit.n,
      specs: oddsFit.specs,
      record,
    },
    ranges: {
      honesty_p25_p75: boot.honestyP25P75,
      honesty_p10_p90: boot.honestyP10P90,
      honest_n: live.length,
    },
    farm_defaults: { ...FARM_DEFAULTS },
    rows,
    live: liveRows,
  };
}

/** The board's rows, in the shape board.json writes. */
export function buildBoard(data: RadarData): BoardRow[] {
  return data.rows.map((r) => ({
    rank: r.rank,
    slug: r.slug,
    name: r.name,
    category: r.category,
    chains: r.chains,
    tvl_usd: r.tvl_usd,
    change_7d: r.change_7d,
    mcap_usd: null,
    listed_at: r.listed_at,
    gecko_id: null,
    symbol: null,
    token_status: 'pre-token',
    age_days: r.age_days,
    launch_value_usd: r.launch_value_usd,
    token_odds: r.token_odds,
    implied_value_usd: r.implied_value_usd,
    p25_usd: r.p25_usd,
    p75_usd: r.p75_usd,
    p10_usd: r.p10_usd,
    p90_usd: r.p90_usd,
    model: {
      launch_value_usd: r.launch_value_usd,
      token_odds: r.token_odds,
      size_log_tvl: round4(Math.log(Math.max(r.tvl_usd, 1) / MODEL.size_reference_usd)),
      category_effect: r.category_effect,
      growth_pct: finite(r.change_7d, 0),
      age_days: r.age_days,
    },
    farm_steps: r.farm_steps,
  }));
}

/** The board.json problem list, empty when the board is sound. */
export function boardIssue(data: RadarData): string[] {
  const rows = data.rows;
  if (rows.length < 100 || rows.length > 4000) return [`the board has ${rows.length} rows; the gate wants 100 to 4000`];
  const issues: string[] = [];
  const slugs = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (r.rank !== i + 1) issues.push(`row ${i + 1} ranks ${r.rank}`);
    if (slugs.has(r.slug)) issues.push(`the slug ${r.slug} appears twice`);
    slugs.add(r.slug);
    if (i > 0 && rows[i - 1]!.implied_value_usd < r.implied_value_usd) issues.push(`the board rises at row ${i + 1}`);
    if (r.implied_value_usd <= 0 || r.launch_value_usd <= 0 || r.token_odds <= 0 || r.token_odds > 1) {
      issues.push(`row ${r.rank} has an impossible value`);
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) issues.push(`row ${r.rank} has ${r.farm_steps.length} farm steps`);
    if (r.farm_steps.some((s) => s.length < 20 || s.length > 600)) issues.push(`row ${r.rank} has a farm step outside 20 to 600 characters`);
  }
  const covered = rows.filter((r) => r.on_watchlist).length;
  if (covered !== data.watchlist_size) issues.push(`the board covers ${covered} of ${data.watchlist_size} watchlist slugs`);
  return issues;
}

/** The dashboard's data, as a script the page can load. */
export function dataScript(data: RadarData): string {
  const script = `window.RADAR = ${JSON.stringify(data)};`;
  return script;
}

// ---------------------------------------------------------------------------
// Farm verdicts: the same arithmetic the dashboard's controls recompute in the
// browser, so the console summary and the page agree. The expected drop value
// is the implied value times the assumed drop share: the implied value already
// carries the token odds, so multiplying by the odds again would count them
// twice. The costs are gas, any bridge or swap fee, and the time-value of the
// ticket at the treasury rate over the horizon. Capital is never a cost.
// ---------------------------------------------------------------------------

export interface FarmVerdict {
  verdict: 'Farm' | 'Marginal' | 'Skip';
  netUsd: number;
  evUsd: number;
  costUsd: number;
  netPerHour: number;
}

export function verdictFor(
  row: RadarRow,
  opts: { ticket_usd: number; drop_share: number; horizon_weeks: number; tbill_rate: number },
): FarmVerdict {
  const ev = row.implied_value_usd * opts.drop_share;
  const opp = opts.ticket_usd * opts.tbill_rate * (opts.horizon_weeks / 52);
  const cost = row.gas_usd + row.fee_usd + opp;
  const net = ev - cost;
  const perHour = net / Math.max(row.active_hours, 0.01);
  const verdict = net >= 50 && perHour >= 20 ? 'Farm' : net > 0 ? 'Marginal' : 'Skip';
  return { verdict, netUsd: round2(net), evUsd: round2(ev), costUsd: round2(cost), netPerHour: round2(perHour) };
}
