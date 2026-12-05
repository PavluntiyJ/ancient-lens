import { compareSuggestions, ROLE_CONFLICT_PENALTY, type Position, type PositionSuggestion } from './draft';

/**
 * Hero bias: the user's own Prefer and Avoid lists nudge pick suggestions up or down.
 * It only moves the ranking. Positions, bans, picked heroes and the minimum win rate are
 * decided before it runs, and counter picks and meta picks never see it.
 */
export const biasStrengths = ['off', 'light', 'medium', 'strong'] as const;
export type BiasStrength = (typeof biasStrengths)[number];
export type HeroBias = { strength: BiasStrength; prefer: number[]; avoid: number[] };
export const defaultHeroBias: HeroBias = { strength: 'off', prefer: [], avoid: [] };
/** Shown on the strength buttons and in the guide. */
export const biasStrengthNames: Record<BiasStrength, string> = {
  off: 'Off',
  light: 'Light',
  medium: 'Medium',
  strong: 'Strong',
};

/** Steps of the strength, in units of the data's own spread (see `biasUnit`): Strong is
 * 2.5 units, the gap a typical draft has between its best and its 24th-best suggestion. */
export const BIAS_STEP_POINTS: Record<BiasStrength, number> = { off: 0, light: 0.75, medium: 1.5, strong: 2.5 };

/**
 * The gap that Strong stands for. Shrunk pair advantages are small, so no fixed number of
 * points fits every draft and rank: about 0.7 pp on all ranks and 0.4 pp on Divine. The gap
 * is therefore measured on the suggestions themselves: the best hero's score minus the score
 * of the `rank`-th best (the last one when fewer exist), each hero counted once.
 * Clamped, so an odd draft cannot make the bias vanish or dominate:
 * - `min` 0.2 pp is `MATCHUP_EVEN`, the size below which the app calls a pair even; a
 *   draft with a flatter list has no real ordering that a bias would be moving.
 * - `max` 3 pp is twice `NEUTRAL_ADVANTAGE` (1.5), where an advantage already counts as
 *   strong; real shrunk pairs are mostly 0.2–2 pp, so a wider gap means a few outliers.
 */
export const BIAS_GAP = { rank: 24, min: 0.2, max: 3 } as const;
/** A synergy this low can only come from the role-conflict penalty (at most five allies). */
const CONFLICT_SYNERGY = -ROLE_CONFLICT_PENALTY / 5;

type Rows = Record<Position, PositionSuggestion[]>;
const unbiased = (row: PositionSuggestion) => row.score - row.bias;

/** Percentage points that one unit of strength is worth for these suggestions: the clamped
 * gap divided by Strong's 2.5 units. Uses scores without any bias already applied. */
export function biasUnit(rows: Rows): number {
  const best = new Map<number, number>();
  for (const row of Object.values(rows).flat()) {
    // A hero that would double an ally's only position sits far below the field; it says
    // nothing about how close the real candidates are.
    if (row.synergy <= CONFLICT_SYNERGY) continue;
    const score = unbiased(row);
    if (score > (best.get(row.hero.id) ?? -Infinity)) best.set(row.hero.id, score);
  }
  const scores = [...best.values()].sort((a, b) => b - a);
  const gap = scores.length ? scores[0]! - scores[Math.min(BIAS_GAP.rank, scores.length) - 1]! : 0;
  return Math.max(BIAS_GAP.min, Math.min(BIAS_GAP.max, gap)) / BIAS_STEP_POINTS.strong;
}

/**
 * Adds the bias to the suggestions and sorts them again: a preferred hero gains
 * `step × unit` points, an avoided one loses them. Returns the same object when nothing
 * can change. A hero in both lists, which the setters prevent, is left alone.
 * Rows exist only for heroes that are still available, so bans and picks stay out.
 */
export function applyHeroBias(rows: Rows, bias: HeroBias): Rows {
  const step = BIAS_STEP_POINTS[bias.strength];
  if (!step || (!bias.prefer.length && !bias.avoid.length)) return rows;
  const points = step * biasUnit(rows);
  const prefer = new Set(bias.prefer),
    avoid = new Set(bias.avoid);
  const result: Rows = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  for (const position of [1, 2, 3, 4, 5] as const) {
    result[position] = rows[position]
      .map((row) => {
        const value = ((prefer.has(row.hero.id) ? 1 : 0) - (avoid.has(row.hero.id) ? 1 : 0)) * points;
        return { ...row, bias: value, score: unbiased(row) + value };
      })
      .sort(compareSuggestions);
  }
  return result;
}

const heroIds = (value: unknown): number[] =>
  Array.isArray(value)
    ? [...new Set(value.filter((id): id is number => Number.isSafeInteger(id) && id > 0 && id <= 1000))].slice(0, 200)
    : [];

/** The stored setting, or the default (Off, empty lists) for anything unusable. A hero in
 * both lists stays in Prefer only. */
export function parseHeroBias(raw: string | null): HeroBias {
  try {
    const saved = JSON.parse(raw ?? 'null');
    if (!saved || typeof saved !== 'object') return defaultHeroBias;
    const prefer = heroIds(saved.prefer);
    return {
      strength: biasStrengths.find((value) => value === saved.strength) ?? 'off',
      prefer,
      avoid: heroIds(saved.avoid).filter((id) => !prefer.includes(id)),
    };
  } catch {
    return defaultHeroBias;
  }
}

/** Puts a hero into one list and takes it out of the other, so the lists never overlap. */
export function addBiasHero(bias: HeroBias, list: 'prefer' | 'avoid', heroId: number): HeroBias {
  const other = list === 'prefer' ? 'avoid' : 'prefer';
  return {
    ...bias,
    [list]: bias[list].includes(heroId) ? bias[list] : [...bias[list], heroId],
    [other]: bias[other].filter((id) => id !== heroId),
  };
}
export function removeBiasHero(bias: HeroBias, list: 'prefer' | 'avoid', heroId: number): HeroBias {
  return { ...bias, [list]: bias[list].filter((id) => id !== heroId) };
}
