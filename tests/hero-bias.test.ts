import { describe, expect, it } from 'vitest';
import { scorePositions, type DraftData, type Position, type PositionSuggestion } from '../src/shared/draft';
import type { Hero } from '../src/shared/domain';
import {
  addBiasHero,
  applyHeroBias,
  BIAS_GAP,
  BIAS_STEP_POINTS,
  biasUnit,
  defaultHeroBias,
  parseHeroBias,
  removeBiasHero,
  type BiasStrength,
  type HeroBias,
} from '../src/shared/hero-bias';

const hero = (id: number): Hero => ({
  id,
  localized_name: `Hero ${id}`,
  primary_attr: 'str',
  attack_type: 'Melee',
  roles: ['Carry'],
});
const row = (id: number, score: number, synergy = 0): PositionSuggestion => ({
  hero: hero(id),
  score,
  bias: 0,
  base: 50,
  counter: score - synergy,
  synergy,
  games: 1000,
  coverage: 1,
  expected: 1,
});
const rows = (position1: PositionSuggestion[], position5: PositionSuggestion[] = []) =>
  ({ 1: position1, 2: [], 3: [], 4: [], 5: position5 }) as Record<Position, PositionSuggestion[]>;
const bias = (strength: BiasStrength, prefer: number[] = [], avoid: number[] = []): HeroBias => ({
  strength,
  prefer,
  avoid,
});
const ids = (list: PositionSuggestion[]) => list.map((item) => item.hero.id);
/** Thirty heroes scoring 2.9 down to 0: the 24th is 0.6, so the gap is 2.3 and one unit 0.92. */
const field = () => rows(Array.from({ length: 30 }, (_, index) => row(index + 1, (29 - index) / 10)));

describe('hero bias calibration', () => {
  it('measures the gap between the best and the 24th suggestion', () => {
    expect(biasUnit(field())).toBeCloseTo(0.92);
  });
  it('uses the last suggestion when fewer than 24 exist', () => {
    expect(biasUnit(rows([row(1, 1), row(2, 0.6), row(3, 0.5)]))).toBeCloseTo(0.5 / BIAS_STEP_POINTS.strong);
  });
  it('counts a flexible hero once, by its best position', () => {
    const flexible = rows([row(1, 1), row(2, 0.4)], [row(2, 0.9), row(3, 0.5)]);
    // Heroes 1 (1), 2 (0.9) and 3 (0.5): the gap is 0.5, not 1 - 0.4.
    expect(biasUnit(flexible)).toBeCloseTo(0.5 / BIAS_STEP_POINTS.strong);
  });
  it('keeps Strong between the floor and the cap', () => {
    expect(biasUnit(rows([row(1, 0.01), row(2, 0)])) * BIAS_STEP_POINTS.strong).toBeCloseTo(BIAS_GAP.min);
    expect(biasUnit(rows([]))).toBeCloseTo(BIAS_GAP.min / BIAS_STEP_POINTS.strong);
    expect(biasUnit(rows([row(1, 40), row(2, 0)])) * BIAS_STEP_POINTS.strong).toBeCloseTo(BIAS_GAP.max);
  });
  it('ignores role-conflict candidates, which sit far below any real suggestion', () => {
    const input = rows([row(1, 1), row(2, 0.5), row(3, -24, -25)]);
    expect(biasUnit(input)).toBeCloseTo(0.5 / BIAS_STEP_POINTS.strong);
  });
});

describe('applying the hero bias', () => {
  it('changes nothing when Off or when both lists are empty', () => {
    const input = field();
    expect(applyHeroBias(input, bias('off', [3], [4]))).toBe(input);
    expect(applyHeroBias(input, bias('strong'))).toBe(input);
  });
  it('moves a preferred hero up and an avoided hero down, outside the statistics', () => {
    const input = rows([row(1, 1), row(2, 0.9), row(3, 0.8), row(4, 0.7)]);
    const result = applyHeroBias(input, bias('strong', [4], [1]));
    expect(ids(result[1])).toEqual([4, 2, 3, 1]);
    const preferred = result[1][0]!;
    expect(preferred.bias).toBeGreaterThan(0);
    expect(preferred.score).toBeCloseTo(0.7 + preferred.bias);
    expect(preferred.counter).toBeCloseTo(0.7);
    expect(preferred.synergy).toBe(0);
    expect(result[1][3]!.bias).toBeLessThan(0);
    // The input is not changed.
    expect(ids(input[1])).toEqual([1, 2, 3, 4]);
    expect(input[1][0]!.bias).toBe(0);
  });
  it('is worth more as the strength grows, and Strong equals the gap', () => {
    const points = (strength: BiasStrength) =>
      applyHeroBias(field(), bias(strength, [20]))[1].find((r) => r.hero.id === 20)!.bias;
    expect(points('light')).toBeCloseTo(0.75 * 0.92);
    expect(points('medium')).toBeCloseTo(1.5 * 0.92);
    expect(points('strong')).toBeCloseTo(2.3);
    expect(points('light')).toBeLessThan(points('medium'));
    expect(points('medium')).toBeLessThan(points('strong'));
    // Strong lifts the 24th hero level with the best one.
    expect([1, 24]).toContain(applyHeroBias(field(), bias('strong', [24]))[1][0]!.hero.id);
  });
  it('lets a stronger setting move a hero further', () => {
    const position = (strength: BiasStrength) => ids(applyHeroBias(field(), bias(strength, [20]))[1]).indexOf(20) + 1;
    expect(position('off')).toBe(20);
    expect(position('light')).toBeLessThan(20);
    expect(position('medium')).toBeLessThan(position('light'));
    expect(position('strong')).toBeLessThan(position('medium'));
  });
  it('applies the same bias in every position of a flexible hero and does not stack', () => {
    const input = rows([row(1, 1), row(2, 0.5)], [row(2, 0.9), row(1, 0.1)]);
    const once = applyHeroBias(input, bias('medium', [2]));
    expect(once[1].find((r) => r.hero.id === 2)!.bias).toBeCloseTo(once[5].find((r) => r.hero.id === 2)!.bias);
    const twice = applyHeroBias(once, bias('medium', [2]));
    expect(twice[1].map((r) => r.score)).toEqual(once[1].map((r) => r.score));
  });
  it('does nothing for a hero in both lists, which the setters prevent', () => {
    const result = applyHeroBias(field(), bias('strong', [5], [5]));
    expect(result[1].find((r) => r.hero.id === 5)!.bias).toBe(0);
  });
  it('only reorders: it adds no hero and leaves banned, picked and ineligible heroes out', () => {
    const heroes = [1, 2, 3, 4, 5].map(hero);
    const data: DraftData = {
      source: 'STRATZ',
      fetchedAt: '',
      rawPairs: true,
      positions: [2, 3, 4].map((heroId) => ({
        heroId,
        position: 'POSITION_5',
        week: 1,
        matchCount: 1000,
        winCount: 500,
      })),
      matchups: [
        {
          heroId: 1,
          with: [],
          vs: [2, 3, 4].map((heroId2, index) => ({
            heroId1: 1,
            heroId2,
            matchCount: 1000,
            winCount: 500,
            synergy: -(index + 1),
          })),
        },
      ],
    };
    const plain = scorePositions(heroes, data, [], [1], [4]);
    expect(ids(plain[5])).toEqual([3, 2]);
    // Hero 4 is banned, hero 5 has no position, hero 1 is picked: preferring them adds nothing.
    const result = applyHeroBias(plain, bias('strong', [4, 5, 1], [3]));
    expect(ids(result[5])).toEqual([2, 3]);
    expect(
      Object.values(result)
        .flat()
        .map((r) => r.hero.id)
        .sort(),
    ).toEqual([2, 3]);
    // Win rate and eligibility fields pass through.
    expect(result[5][0]).toMatchObject({ base: 50, games: 1000, coverage: 1, expected: 1 });
  });
});

describe('hero bias setting', () => {
  it('falls back to Off with empty lists for anything unusable', () => {
    for (const raw of [null, '', '{', 'null', '5', '"strong"', '[]'])
      expect(parseHeroBias(raw)).toEqual(defaultHeroBias);
    expect(parseHeroBias('{"strength":"huge","prefer":"x","avoid":[0,-1,1.5,"a",null]}')).toEqual(defaultHeroBias);
  });
  it('keeps valid strengths, unique hero ids and disjoint lists', () => {
    expect(parseHeroBias('{"strength":"medium","prefer":[1,2,2,9999],"avoid":[2,3]}')).toEqual({
      strength: 'medium',
      prefer: [1, 2],
      avoid: [3],
    });
  });
  it('keeps the lists disjoint when a hero is added to one of them', () => {
    const start = bias('light', [1, 2], [3]);
    expect(addBiasHero(start, 'avoid', 2)).toEqual(bias('light', [1], [3, 2]));
    expect(addBiasHero(start, 'prefer', 3)).toEqual(bias('light', [1, 2, 3], []));
    expect(addBiasHero(start, 'prefer', 1)).toEqual(start);
    expect(removeBiasHero(start, 'prefer', 1)).toEqual(bias('light', [2], [3]));
    expect(start).toEqual(bias('light', [1, 2], [3]));
  });
});
