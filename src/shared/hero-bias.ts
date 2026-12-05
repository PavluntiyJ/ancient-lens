import { compareSuggestions, ROLE_CONFLICT_PENALTY, type Position, type PositionSuggestion } from './draft';

/**
 * Hero bias: the user's own heroes, each preferred or avoided with its own strength, nudge
 * pick suggestions up or down. It only moves the ranking. Positions, bans, picked heroes and
 * the minimum win rate are decided before it runs, and counter picks and meta picks never
 * see it.
 */
export const biasStrengths = ['light', 'medium', 'strong'] as const;
export type BiasStrength = (typeof biasStrengths)[number];
export type BiasSide = 'prefer' | 'avoid';
export type BiasHero = { id: number; side: BiasSide; strength: BiasStrength };
export type HeroBias = { enabled: boolean; heroes: BiasHero[] };
export const defaultHeroBias: HeroBias = { enabled: false, heroes: [] };
/** Shown on the strength buttons and in the guide. */
export const biasStrengthNames: Record<BiasStrength, string> = { light: 'Light', medium: 'Medium', strong: 'Strong' };
/** What a new hero starts as. */
export const BIAS_DEFAULT = { side: 'prefer', strength: 'medium' } as const satisfies Pick<
  BiasHero,
  'side' | 'strength'
>;

/** Steps of the strength, in units of the data's own spread (see `biasUnit`): Strong is
 * 2.5 units, the gap a typical draft has between its best and its 24th-best suggestion. */
export const BIAS_STEP_POINTS: Record<BiasStrength, number> = { light: 0.75, medium: 1.5, strong: 2.5 };

/**
 * The gap that Strong stands for. Shrunk pair advantages are small, so no fixed number of
 * points fits every draft and rank: about 0.7 pp on all ranks and 0.4 pp on Divine (measured
 * on pair advantages alone; the hero's own win rate in the score, `winRateScore`, widens it a
 * little). The gap is therefore measured on the suggestions themselves: the best hero's score
 * minus the score of the `rank`-th best (the last one when fewer exist), each hero counted
 * once. The scores include `winRateScore` but no bias.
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
 * `step × unit` points, an avoided one loses them, the step following that hero's own
 * strength. Returns the same object when nothing can change.
 * Rows exist only for heroes that are still available, so bans and picks stay out.
 */
export function applyHeroBias(rows: Rows, bias: HeroBias): Rows {
  if (!bias.enabled || !bias.heroes.length) return rows;
  const unit = biasUnit(rows);
  const chosen = new Map(bias.heroes.map((hero) => [hero.id, hero]));
  const result: Rows = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  for (const position of [1, 2, 3, 4, 5] as const) {
    result[position] = rows[position]
      .map((row) => {
        const hero = chosen.get(row.hero.id);
        if (!hero) return { ...row, bias: 0, biasStrength: undefined, score: unbiased(row) };
        const value = (hero.side === 'prefer' ? 1 : -1) * BIAS_STEP_POINTS[hero.strength] * unit;
        return { ...row, bias: value, biasStrength: hero.strength, score: unbiased(row) + value };
      })
      .sort(compareSuggestions);
  }
  return result;
}

const MAX_HEROES = 200;
const validId = (id: unknown): id is number => Number.isSafeInteger(id) && (id as number) > 0 && (id as number) <= 1000;
const strengthOf = (value: unknown): BiasStrength => biasStrengths.find((item) => item === value) ?? 'medium';

/** The stored setting, or the default (off, no heroes) for anything unusable. The first
 * version stored one strength for two id lists; its heroes keep that strength (Medium when
 * it was off) and it stays on only if it was on. A hero listed twice keeps its first entry. */
export function parseHeroBias(raw: string | null): HeroBias {
  try {
    const saved = JSON.parse(raw ?? 'null');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return defaultHeroBias;
    const entries: BiasHero[] = [];
    if (Array.isArray(saved.heroes)) {
      for (const item of saved.heroes)
        if (item && validId(item.id) && (item.side === 'prefer' || item.side === 'avoid'))
          entries.push({ id: item.id, side: item.side, strength: strengthOf(item.strength) });
    } else {
      const strength = saved.strength === 'off' ? 'medium' : strengthOf(saved.strength);
      for (const side of ['prefer', 'avoid'] as const)
        for (const id of Array.isArray(saved[side]) ? saved[side] : [])
          if (validId(id)) entries.push({ id, side, strength });
    }
    const seen = new Set<number>();
    const heroes = entries.filter((hero) => !seen.has(hero.id) && !!seen.add(hero.id)).slice(0, MAX_HEROES);
    const enabled = Array.isArray(saved.heroes) ? saved.enabled === true : !!saved.strength && saved.strength !== 'off';
    return { enabled, heroes };
  } catch {
    return defaultHeroBias;
  }
}

/** Adds a hero or changes its side and strength; each hero appears once. */
export function setBiasHero(bias: HeroBias, id: number, side: BiasSide, strength: BiasStrength): HeroBias {
  const entry = { id, side, strength };
  return {
    ...bias,
    heroes: bias.heroes.some((hero) => hero.id === id)
      ? bias.heroes.map((hero) => (hero.id === id ? entry : hero))
      : [...bias.heroes, entry],
  };
}
export function removeBiasHero(bias: HeroBias, id: number): HeroBias {
  return { ...bias, heroes: bias.heroes.filter((hero) => hero.id !== id) };
}
/** Prefer before avoid, then strongest first, then by name: the order of the settings list. */
export function sortedBiasHeroes(bias: HeroBias, name: (id: number) => string): BiasHero[] {
  const rank = (hero: BiasHero) => (hero.side === 'prefer' ? 0 : 3) + (2 - biasStrengths.indexOf(hero.strength));
  return [...bias.heroes].sort((a, b) => rank(a) - rank(b) || name(a.id).localeCompare(name(b.id)));
}
