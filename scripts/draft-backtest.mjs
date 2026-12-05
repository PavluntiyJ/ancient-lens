// Offline backtest of the draft pick score (`scorePositions` in src/shared/draft.ts).
//
//   node scripts/draft-backtest.mjs fetch [--dir D] [--train-from ISO] [--split ISO] [--test-to ISO] [--sample N]
//   node scripts/draft-backtest.mjs run [--dir D] [--train-days N] [--tables bracket|all] [--out file.json]
//
// `fetch` reads OpenDota's public match table through its Explorer (anonymous, about one
// request a second): per day and rank bracket it aggregates hero, against and with pairs of
// ranked All Pick games for the training window, and samples later games as the test set.
// It reads hero IDs, results and the average medal only: no account IDs, no personal data,
// no STRATZ token. Files go to `.research/draft-backtest/` (ignored by git) and are reused.
//
// `run` turns the training pairs into STRATZ-shaped `DraftData` (advantage over the
// expectation from both heroes' win rates), scores each test team with the shipped
// `scorePositions` and with variants, and reports how well the score difference predicts the
// winner. See docs/dev/draft-backtest.md for the method and the results.
import { registerHooks } from 'node:module';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

// The shared sources use extensionless relative imports (resolved by Vite); Node needs `.ts`.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return next(`${specifier}.ts`, context);
      throw error;
    }
  },
});
const { scorePositions, pairAdvantage, PAIR_SHRINKAGE } = await import('../src/shared/draft.ts');
const { rankBrackets } = await import('../src/shared/rank-bracket.ts');

const args = process.argv.slice(2);
const command = args[0];
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index > 0 && args[index + 1] !== undefined ? args[index + 1] : fallback;
};
const dir = resolve(option('dir', '.research/draft-backtest'));
const DAY = 86400;
const seconds = (iso) => Math.floor(Date.parse(iso) / 1000);

// ---------------------------------------------------------------------------------- fetch

const EXPLORER = 'https://api.opendota.com/api/explorer';
// Ranked All Pick, ten heroes, a result, at least 15 minutes (drops abandons and remakes).
const where = (lo, hi) =>
  `lobby_type = 7 AND game_mode = 22 AND duration >= 900 AND radiant_win IS NOT NULL
   AND start_time >= ${lo} AND start_time < ${hi}
   AND array_length(radiant_team, 1) = 5 AND array_length(dire_team, 1) = 5`;
// Medal 1-8 of the average rank tier to the four STRATZ brackets; -1 when unknown.
const BRACKET = `COALESCE(LEAST(3, GREATEST(0, (avg_rank_tier / 10 - 1) / 2)), -1)`;
const sides = (lo, hi) =>
  `(SELECT ${BRACKET} b, radiant_team t, radiant_win win FROM public_matches WHERE ${where(lo, hi)}
    UNION ALL SELECT ${BRACKET} b, dire_team t, NOT radiant_win win FROM public_matches WHERE ${where(lo, hi)}) s`;
const queries = {
  // x is Radiant, y Dire; w counts Radiant wins.
  vs: (lo, hi) =>
    `SELECT ${BRACKET} b, x, y, count(*) n, sum(radiant_win::int) w
     FROM public_matches m, unnest(m.radiant_team) x, unnest(m.dire_team) y WHERE ${where(lo, hi)} GROUP BY 1, 2, 3`,
  with: (lo, hi) =>
    `SELECT b, x, y, count(*) n, sum(win::int) w FROM ${sides(lo, hi)}, unnest(s.t) x, unnest(s.t) y
     WHERE x < y GROUP BY 1, 2, 3`,
  heroes: (lo, hi) => `SELECT b, h, count(*) n, sum(win::int) w FROM ${sides(lo, hi)}, unnest(s.t) h GROUP BY 1, 2`,
  test: (lo, hi, sample) =>
    `SELECT match_id, start_time, radiant_win, avg_rank_tier, radiant_team, dire_team FROM public_matches
     WHERE ${where(lo, hi)} AND match_id % ${sample} = 0`,
};

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
async function explorer(sql) {
  for (let attempt = 1; ; attempt++) {
    const started = Date.now();
    try {
      const response = await fetch(`${EXPLORER}?${new URLSearchParams({ sql })}`, {
        signal: AbortSignal.timeout(120_000),
      });
      const body = await response.json();
      if (!response.ok || body.err) throw new Error(`${response.status} ${body.err ?? ''}`.trim());
      await pause(Math.max(0, 1100 - (Date.now() - started)));
      return body.rows;
    } catch (error) {
      if (attempt >= 4) throw error;
      console.error(`Explorer attempt ${attempt} failed (${error.message}); retrying.`);
      await pause(5000 * attempt);
    }
  }
}

async function fetchData() {
  const from = seconds(option('train-from', '2026-11-19T00:00:00Z'));
  const split = seconds(option('split', '2026-12-01T00:00:00Z'));
  const to = seconds(option('test-to', '2026-12-05T00:00:00Z'));
  const sample = Number(option('sample', '10'));
  if (!(from < split && split < to) || !Number.isInteger(sample) || sample < 1) throw new Error('Invalid window');
  await mkdir(dir, { recursive: true });
  const plan = [];
  for (let lo = from; lo < split; lo += DAY)
    for (const kind of ['vs', 'with', 'heroes']) plan.push({ kind, lo, hi: Math.min(lo + DAY, split) });
  for (let lo = split; lo < to; lo += DAY) plan.push({ kind: 'test', lo, hi: Math.min(lo + DAY, to) });
  for (const { kind, lo, hi } of plan) {
    const file = join(dir, `${kind}-${lo}-${hi}${kind === 'test' ? `-s${sample}` : ''}.json`);
    if (existsSync(file)) continue;
    const rows = await explorer(queries[kind](lo, hi, sample));
    await writeFile(file, JSON.stringify(rows));
    console.log(`${kind} ${new Date(lo * 1000).toISOString().slice(0, 10)}: ${rows.length} rows`);
  }
  await writeFile(
    join(dir, 'meta.json'),
    JSON.stringify({ source: 'OpenDota Explorer public_matches', from, split, to, sample, fetchedAt: new Date() }),
  );
}

// ----------------------------------------------------------------------------- pair tables

async function loadRows(kind, days, split) {
  const names = (await readdir(dir)).filter((name) => name.startsWith(`${kind}-`)).sort();
  const rows = [];
  for (const name of names) {
    const lo = Number(name.split('-')[1]);
    if (kind !== 'test' && days !== undefined && lo < split - days * DAY) continue;
    for (const row of JSON.parse(await readFile(join(dir, name), 'utf8'))) rows.push(row);
  }
  return rows;
}

/** STRATZ-shaped tables per bracket ('ALL' and 0-3): hero totals and directed pairs whose
 * `synergy` is the pair's win rate minus the expectation from both heroes' win rates. */
function buildTables(train) {
  const tables = new Map();
  const table = (key) => {
    if (!tables.has(key)) tables.set(key, { heroes: new Map(), vs: new Map(), with: new Map(), matches: 0 });
    return tables.get(key);
  };
  const keys = (b) => (Number(b) >= 0 ? ['ALL', Math.floor(Number(b))] : ['ALL']); // the average tier is fractional
  const add = (map, key, n, w) => {
    const cell = map.get(key) ?? { n: 0, w: 0 };
    cell.n += n;
    cell.w += w;
    map.set(key, cell);
  };
  for (const row of train.heroes) for (const key of keys(row.b)) add(table(key).heroes, row.h, +row.n, +row.w);
  for (const row of train.vs)
    for (const key of keys(row.b)) {
      const n = +row.n,
        w = +row.w;
      add(table(key).vs, `${row.x},${row.y}`, n, w);
      add(table(key).vs, `${row.y},${row.x}`, n, n - w);
    }
  for (const row of train.with)
    for (const key of keys(row.b)) {
      add(table(key).with, `${row.x},${row.y}`, +row.n, +row.w);
      add(table(key).with, `${row.y},${row.x}`, +row.n, +row.w);
    }
  for (const t of tables.values()) {
    t.matches = [...t.heroes.values()].reduce((sum, cell) => sum + cell.n, 0) / 10;
    const rate = (id) => {
      const cell = t.heroes.get(id);
      return cell ? (100 * cell.w) / cell.n : 50;
    };
    t.rate = new Map([...t.heroes.keys()].map((id) => [id, rate(id)]));
    t.pairs = { vs: new Map(), with: new Map() };
    for (const kind of ['vs', 'with'])
      for (const [key, cell] of t[kind]) {
        const [a, b] = key.split(',').map(Number);
        const expected = kind === 'vs' ? 50 + rate(a) - rate(b) : rate(a) + rate(b) - 50;
        t.pairs[kind].set(key, {
          heroId1: a,
          heroId2: b,
          matchCount: cell.n,
          winCount: cell.w,
          synergy: (100 * cell.w) / cell.n - expected,
        });
      }
  }
  return tables;
}

/** The match's heroes as `DraftData`, for the shipped `scorePositions`. Every hero gets two
 * equal positions so the single-role conflict rule never fires (the tables have no roles). */
function draftData(t, ids) {
  return {
    source: 'STRATZ',
    fetchedAt: new Date().toISOString(),
    positions: ids.flatMap((heroId) =>
      ['POSITION_1', 'POSITION_2'].map((position) => ({ heroId, position, week: 0, matchCount: 1000, winCount: 500 })),
    ),
    matchups: ids.map((heroId) => ({
      heroId,
      vs: ids.map((other) => t.pairs.vs.get(`${heroId},${other}`)).filter(Boolean),
      with: ids.map((other) => t.pairs.with.get(`${heroId},${other}`)).filter(Boolean),
    })),
  };
}
const shippedTeamScore = (t, team, enemy) => {
  const rows = scorePositions(
    team.map((id) => ({ id })),
    draftData(t, [...team, ...enemy]),
    team,
    enemy,
    [],
    50,
    [],
  );
  const byHero = new Map(Object.values(rows).flatMap((list) => list.map((row) => [row.hero.id, row.score])));
  return team.reduce((sum, id) => sum + (byHero.get(id) ?? 0), 0);
};

// ---------------------------------------------------------------------------- team scores

const SHIPPED = { kVs: PAIR_SHRINKAGE.vs, kWith: PAIR_SHRINKAGE.with, weight: 0.5, round: true, twoWay: false };
const BASE_SHRINKAGE = 290; // virtual 50% games, as Meta picks
const roundPair = (value) => (Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON) * 100)) / 100;

/** The shipped score summed over a team's five heroes, with the variant's options, and its
 * parts: counter (mean against enemies), synergy at weight 1 and shrunk win rate − 50. */
function teamParts(t, team, enemy, o) {
  const adv = (kind, a, b, k) => pairAdvantage(t.pairs[kind].get(`${a},${b}`), kind, k);
  let counter = 0,
    synergy = 0,
    rawSynergy = 0,
    base = 0;
  for (const hero of team) {
    let c = 0;
    for (const e of enemy) {
      const back = adv('vs', e, hero, o.kVs);
      let value = back === undefined ? undefined : -back;
      if (o.twoWay) {
        const forward = adv('vs', hero, e, o.kVs);
        value = forward !== undefined && back !== undefined ? (forward - back) / 2 : undefined;
      }
      if (value !== undefined) c += value;
    }
    counter += c / enemy.length;
    let s = 0,
      raw = 0;
    const allies = team.filter((id) => id !== hero);
    for (const ally of allies) {
      const value = adv('with', ally, hero, o.kWith);
      if (value === undefined) continue;
      raw += value;
      if (o.weight) s += o.round ? roundPair(value * o.weight) : value * o.weight;
    }
    synergy += s / allies.length;
    rawSynergy += raw / allies.length;
    const cell = t.heroes.get(hero);
    base += cell ? (100 * (cell.w + 0.5 * BASE_SHRINKAGE)) / (cell.n + BASE_SHRINKAGE) - 50 : 0;
  }
  return { score: counter + synergy + (o.baseWeight ?? 0) * base, counter, rawSynergy, base };
}

// --------------------------------------------------------------------------------- metrics

const clamp = (p) => Math.min(1 - 1e-12, Math.max(1e-12, p));
const sigmoid = (z) => 1 / (1 + Math.exp(-z));

/** Logistic regression with intercept by Newton's method; tiny ridge for stability. */
function fitLogistic(xs, ys, idx) {
  const d = xs[0].length + 1;
  const beta = Array.from({ length: d }, () => 0);
  for (let iter = 0; iter < 30; iter++) {
    const grad = Array.from({ length: d }, () => 0);
    const hess = Array.from({ length: d }, () => Array.from({ length: d }, () => 0));
    for (const i of idx) {
      const x = [1, ...xs[i]];
      const p = sigmoid(x.reduce((sum, v, j) => sum + v * beta[j], 0));
      const r = ys[i] - p,
        w = p * (1 - p);
      for (let j = 0; j < d; j++) {
        grad[j] += r * x[j];
        for (let k = 0; k < d; k++) hess[j][k] += w * x[j] * x[k];
      }
    }
    for (let j = 0; j < d; j++) hess[j][j] += 1e-6;
    const step = solve(hess, grad);
    for (let j = 0; j < d; j++) beta[j] += step[j];
    if (Math.max(...step.map(Math.abs)) < 1e-10) break;
  }
  return beta;
}
function solve(a, b) {
  const n = b.length,
    m = a.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++)
      if (r !== c) {
        const f = m[r][c] / m[c][c];
        for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
      }
  }
  return m.map((row, i) => row[n] / row[i]);
}
/** Two-fold cross-validated probabilities: each half is predicted from a fit on the other. */
function crossValidated(xs, ys) {
  const folds = [0, 1].map((f) => ys.map((_, i) => i).filter((i) => i % 2 === f));
  const p = new Float64Array(ys.length);
  const betas = [];
  for (const f of [0, 1]) {
    const beta = fitLogistic(xs, ys, folds[1 - f]);
    betas.push(beta);
    for (const i of folds[f]) p[i] = sigmoid([1, ...xs[i]].reduce((sum, v, j) => sum + v * beta[j], 0));
  }
  return { p, betas };
}
const order = (scores) => Int32Array.from(scores.keys()).sort((a, b) => scores[a] - scores[b]);
/** AUC from a precomputed ascending order, optionally with bootstrap weights; ties count half. */
function auc(scores, ys, sorted, weights) {
  let negBelow = 0,
    pos = 0,
    neg = 0,
    u = 0;
  for (let i = 0; i < sorted.length;) {
    let j = i,
      gp = 0,
      gn = 0;
    while (j < sorted.length && scores[sorted[j]] === scores[sorted[i]]) {
      const k = sorted[j++],
        w = weights ? weights[k] : 1;
      if (ys[k]) gp += w;
      else gn += w;
    }
    u += gp * (negBelow + 0.5 * gn);
    negBelow += gn;
    pos += gp;
    neg += gn;
    i = j;
  }
  return u / (pos * neg);
}
const logLoss = (p, ys) => ys.map((y, i) => -(y ? Math.log(clamp(p[i])) : Math.log(clamp(1 - p[i]))));
const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
function poissonWeights(n, seed) {
  let state = seed >>> 0 || 1;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) + 0.5) / 2 ** 32;
  const weights = new Float64Array(n);
  const limit = Math.exp(-1);
  for (let i = 0; i < n; i++) {
    let k = 0,
      prod = random();
    while (prod > limit) {
      k++;
      prod *= random();
    }
    weights[i] = k;
  }
  return weights;
}

// ------------------------------------------------------------------------------------- run

async function run() {
  const meta = JSON.parse(await readFile(join(dir, 'meta.json'), 'utf8'));
  const trainDays = option('train-days') ? Number(option('train-days')) : undefined;
  const mode = option('tables', 'bracket');
  const resamples = Number(option('bootstrap', '200'));
  const train = {
    vs: await loadRows('vs', trainDays, meta.split),
    with: await loadRows('with', trainDays, meta.split),
    heroes: await loadRows('heroes', trainDays, meta.split),
  };
  const tables = buildTables(train);
  const matches = (await loadRows('test'))
    .filter((m) => new Set([...m.radiant_team, ...m.dire_team]).size === 10)
    .sort((a, b) => Number(a.match_id) - Number(b.match_id));
  const bracketOf = (m) => {
    const medal = m.avg_rank_tier ? Math.floor(m.avg_rank_tier / 10) : 0;
    return medal >= 1 && medal <= 8 ? Math.min(3, Math.floor((medal - 1) / 2)) : -1;
  };
  const tableOf = (m) => (mode === 'bracket' && bracketOf(m) >= 0 ? tables.get(bracketOf(m)) : tables.get('ALL'));
  const ys = matches.map((m) => (m.radiant_win ? 1 : 0));

  // The reimplementation must reproduce the shipped function before any variant is trusted.
  for (const m of matches.slice(0, 2000)) {
    const t = tableOf(m);
    for (const [team, enemy] of [
      [m.radiant_team, m.dire_team],
      [m.dire_team, m.radiant_team],
    ]) {
      const shipped = shippedTeamScore(t, team, enemy),
        mine = teamParts(t, team, enemy, SHIPPED).score;
      if (Math.abs(shipped - mine) > 1e-9) throw new Error(`Mismatch on ${m.match_id}: ${shipped} vs ${mine}`);
    }
  }

  const variants = [
    ['shipped (vs 1300, with 2500, weight 50, rounded)', {}],
    ['a) + 0.1 × shrunk win rate', { baseWeight: 0.1 }],
    ['a) + 0.25 × shrunk win rate', { baseWeight: 0.25 }],
    ['a) + 0.5 × shrunk win rate', { baseWeight: 0.5 }],
    ['a) + 1 × shrunk win rate', { baseWeight: 1 }],
    ['b) two-direction matchups', { twoWay: true }],
    ['c) synergy weight 0', { weight: 0 }],
    ['c) synergy weight 25', { weight: 0.25 }],
    ['c) synergy weight 75', { weight: 0.75 }],
    ['c) synergy weight 100', { weight: 1 }],
    ['c) weight 50, no per-pair rounding', { round: false }],
    ['d) vs shrinkage 0', { kVs: 0 }],
    ['d) vs shrinkage 325', { kVs: 325 }],
    ['d) vs shrinkage 650', { kVs: 650 }],
    ['d) vs shrinkage 2600', { kVs: 2600 }],
    ['d) vs shrinkage 5200', { kVs: 5200 }],
    ['d) with shrinkage 0', { kWith: 0 }],
    ['d) with shrinkage 625', { kWith: 625 }],
    ['d) with shrinkage 1250', { kWith: 1250 }],
    ['d) with shrinkage 5000', { kWith: 5000 }],
    ['d) with shrinkage 10000', { kWith: 10000 }],
  ];
  const results = [];
  let baseline;
  for (const [name, change] of variants) {
    const o = { ...SHIPPED, ...change };
    const parts = matches.map((m) => {
      const t = tableOf(m);
      return [teamParts(t, m.radiant_team, m.dire_team, o), teamParts(t, m.dire_team, m.radiant_team, o)];
    });
    const diff = Float64Array.from(parts.map(([r, d]) => r.score - d.score));
    const { p, betas } = crossValidated(
      [...diff].map((v) => [v]),
      ys,
    );
    const losses = logLoss(p, ys);
    const sorted = order(diff);
    const row = {
      name,
      auc: auc(diff, ys, sorted),
      logLoss: mean(losses),
      brier: mean(ys.map((y, i) => (p[i] - y) ** 2)),
      slope: mean(betas.map((b) => b[1])),
      diff,
      sorted,
      losses,
      p,
      parts,
    };
    if (!baseline) baseline = row;
    else {
      const deltas = [];
      for (let r = 0; r < resamples; r++) {
        const weights = poissonWeights(ys.length, 7919 * (r + 1));
        deltas.push(auc(row.diff, ys, row.sorted, weights) - auc(baseline.diff, ys, baseline.sorted, weights));
      }
      deltas.sort((a, b) => a - b);
      row.dAuc = [row.auc - baseline.auc, deltas[Math.floor(0.025 * resamples)], deltas[Math.floor(0.975 * resamples)]];
      const dl = row.losses.map((l, i) => l - baseline.losses[i]);
      const sd = Math.sqrt(mean(dl.map((v) => (v - mean(dl)) ** 2)) / dl.length);
      row.dLogLoss = [mean(dl), mean(dl) - 1.96 * sd, mean(dl) + 1.96 * sd];
    }
    results.push(row);
    console.error(`${name}: AUC ${row.auc.toFixed(4)}`);
  }

  // Free fit of the parts: implied synergy weight and win-rate weight relative to counter.
  const featureSets = {
    counter: ([r, d]) => [r.counter - d.counter],
    'counter + synergy': ([r, d]) => [r.counter - d.counter, r.rawSynergy - d.rawSynergy],
    'counter + synergy + win rate': ([r, d]) => [r.counter - d.counter, r.rawSynergy - d.rawSynergy, r.base - d.base],
    'win rate only': ([r, d]) => [r.base - d.base],
  };
  const fits = Object.entries(featureSets).map(([name, features]) => {
    const xs = baseline.parts.map(features);
    const { p } = crossValidated(xs, ys);
    const full = fitLogistic(
      xs,
      ys,
      ys.map((_, i) => i),
    );
    return { name, logLoss: mean(logLoss(p, ys)), coefficients: full.slice(1), intercept: full[0] };
  });

  const prior = mean(ys);
  const constantLoss = -(prior * Math.log(prior) + (1 - prior) * Math.log(1 - prior));
  const buckets = [];
  const byP = order(baseline.p);
  for (let b = 0; b < 10; b++) {
    const slice = Array.from(byP.slice(Math.floor((b * ys.length) / 10), Math.floor(((b + 1) * ys.length) / 10)));
    buckets.push({
      predicted: mean(slice.map((i) => baseline.p[i])),
      observed: mean(slice.map((i) => ys[i])),
      diffRange: [Math.min(...slice.map((i) => baseline.diff[i])), Math.max(...slice.map((i) => baseline.diff[i]))],
      n: slice.length,
    });
  }
  const perBracket = [-1, 0, 1, 2, 3].map((b) => {
    const idx = matches.map((m, i) => (bracketOf(m) === b ? i : -1)).filter((i) => i >= 0);
    const s = Float64Array.from(idx.map((i) => baseline.diff[i])),
      y = idx.map((i) => ys[i]);
    return {
      bracket: b < 0 ? 'unknown (all-rank tables)' : rankBrackets[b].name,
      matches: idx.length,
      trainMatches: tables.get(b < 0 ? 'ALL' : b)?.matches ?? 0,
      auc: idx.length ? auc(s, y, order(s)) : NaN,
    };
  });
  const pairGames = (t, kind) => {
    const counts = [...t.pairs[kind].values()].map((p) => p.matchCount).sort((a, b) => a - b);
    return counts[Math.floor(counts.length / 2)];
  };

  const report = {
    data: {
      ...meta,
      trainDays: trainDays ?? (meta.split - meta.from) / DAY,
      tables: mode,
      trainMatches: tables.get('ALL').matches,
      medianPairGames: Object.fromEntries(
        [...tables].map(([key, t]) => [key, { vs: pairGames(t, 'vs'), with: pairGames(t, 'with') }]),
      ),
      testMatches: matches.length,
      radiantWinRate: prior,
      constantLogLoss: constantLoss,
    },
    variants: results.map(({ name, auc, logLoss, brier, slope, dAuc, dLogLoss }) => ({
      name,
      auc,
      logLoss,
      brier,
      slope,
      dAuc,
      dLogLoss,
    })),
    fits,
    calibration: buckets,
    perBracket,
  };
  const out = option('out');
  if (out) await writeFile(out, JSON.stringify(report, null, 2));
  print(report);
}

function print(report) {
  const f = (v, d = 4) => (v === undefined ? '' : v.toFixed(d));
  const ci = (v, d = 4) => (v ? `${f(v[0], d)} [${f(v[1], d)}, ${f(v[2], d)}]` : '—');
  const { data } = report;
  console.log(
    `Train ${data.trainDays} days, ${Math.round(data.trainMatches)} matches; test ${data.testMatches} matches; ` +
      `tables: ${data.tables}; Radiant won ${(100 * data.radiantWinRate).toFixed(1)}%; ` +
      `constant log-loss ${f(data.constantLogLoss)}`,
  );
  console.log(`Median pair games: ${JSON.stringify(data.medianPairGames)}\n`);
  console.log('| Variant | AUC | ΔAUC [95% CI] | Log-loss | Δlog-loss [95% CI] | Brier |');
  console.log('| --- | --- | --- | --- | --- | --- |');
  for (const v of report.variants)
    console.log(
      `| ${v.name} | ${f(v.auc)} | ${ci(v.dAuc)} | ${f(v.logLoss, 5)} | ${ci(v.dLogLoss, 5)} | ${f(v.brier, 5)} |`,
    );
  console.log('\n| Free fit (2-fold CV) | Log-loss | Coefficients |');
  console.log('| --- | --- | --- |');
  for (const fit of report.fits)
    console.log(`| ${fit.name} | ${f(fit.logLoss, 5)} | ${fit.coefficients.map((c) => f(c, 4)).join(', ')} |`);
  console.log('\n| Shipped: predicted | observed | score difference | n |');
  console.log('| --- | --- | --- | --- |');
  for (const b of report.calibration)
    console.log(
      `| ${f(b.predicted * 100, 1)}% | ${f(b.observed * 100, 1)}% | ${f(b.diffRange[0], 2)} to ${f(b.diffRange[1], 2)} | ${b.n} |`,
    );
  console.log('\n| Bracket | Train matches | Test matches | Shipped AUC |');
  console.log('| --- | --- | --- | --- |');
  for (const b of report.perBracket)
    console.log(`| ${b.bracket} | ${Math.round(b.trainMatches)} | ${b.matches} | ${f(b.auc)} |`);
}

if (command === 'fetch') await fetchData();
else if (command === 'run') await run();
else {
  console.error('Usage: node scripts/draft-backtest.mjs fetch|run [options]; see the header of this file.');
  process.exitCode = 2;
}
