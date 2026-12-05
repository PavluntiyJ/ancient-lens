import { describe, expect, it } from 'vitest';
import { scorePositions, type DraftData, type Position, type PositionSuggestion } from '../src/shared/draft';
import type { Hero } from '../src/shared/domain';
import {
  applyHeroBias,
  BIAS_GAP,
  BIAS_STEP_POINTS,
  biasUnit,
  defaultHeroBias,
  parseHeroBias,
  removeBiasHero,
  setBiasHero,
  sortedBiasHeroes,
  type BiasHero,
  type BiasSide,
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
  winRateScore: 0,
  games: 1000,
  coverage: 1,
  expected: 1,
});
const rows = (position1: PositionSuggestion[], position5: PositionSuggestion[] = []) =>
  ({ 1: position1, 2: [], 3: [], 4: [], 5: position5 }) as Record<Position, PositionSuggestion[]>;
const h = (id: number, side: BiasSide, strength: BiasStrength): BiasHero => ({ id, side, strength });
const on = (...heroes: BiasHero[]): HeroBias => ({ enabled: true, heroes });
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

describe('hero bias with the hero win rate in the score', () => {
  const heroes = [1, 2, 3].map(hero);
  const data: DraftData = {
    source: 'STRATZ',
    fetchedAt: '',
    rawPairs: true,
    // Hero 2 wins 60% (shrunk 50 + 10 × 1000 / 1290), hero 3 wins 50%; both are 1 point ahead of hero 1.
    positions: [
      { heroId: 2, position: 'POSITION_5', week: 1, matchCount: 1000, winCount: 600 },
      { heroId: 3, position: 'POSITION_5', week: 1, matchCount: 1000, winCount: 500 },
    ],
    matchups: [
      {
        heroId: 1,
        with: [],
        vs: [2, 3].map((heroId2) => ({ heroId1: 1, heroId2, matchCount: 1000, winCount: 500, synergy: -1 })),
      },
    ],
  };
  const strong = (2 * 1000) / 1290;
  it('calibrates on scores that include the win rate part and keeps it in the number', () => {
    const plain = scorePositions(heroes, data, [], [1]);
    expect(plain[5].map((r) => [r.hero.id, r.counter])).toEqual([
      [2, 1],
      [3, 1],
    ]);
    expect(plain[5][0].score).toBeCloseTo(1 + strong, 10);
    // Two heroes: the gap is 1 + strong − 1 = strong (1.55 pp, inside 0.2–3), so Strong is that gap.
    expect(biasUnit(plain) * BIAS_STEP_POINTS.strong).toBeCloseTo(strong, 10);
    const result = applyHeroBias(plain, on(h(3, 'prefer', 'strong')));
    // Hero 3 gains the whole gap and draws level with hero 2 (up to rounding).
    expect(result[5].find((r) => r.hero.id === 3)!.score).toBeCloseTo(
      result[5].find((r) => r.hero.id === 2)!.score,
      10,
    );
    expect(result[5][1].bias).toBeCloseTo(strong, 10);
    // The statistics part, win rate included, is untouched by the bias.
    for (const r of result[5]) {
      expect(r.score - r.bias).toBeCloseTo(r.counter + r.synergy + r.winRateScore, 10);
      expect(r.winRateScore).toBe(plain[5].find((p) => p.hero.id === r.hero.id)!.winRateScore);
    }
  });
});

describe('applying the hero bias', () => {
  it('changes nothing when switched off or when no hero is listed', () => {
    const input = field();
    expect(applyHeroBias(input, { enabled: false, heroes: [h(3, 'prefer', 'strong')] })).toBe(input);
    expect(applyHeroBias(input, on())).toBe(input);
  });
  it('moves a preferred hero up and an avoided hero down, outside the statistics', () => {
    const input = rows([row(1, 1), row(2, 0.9), row(3, 0.8), row(4, 0.7)]);
    const result = applyHeroBias(input, on(h(4, 'prefer', 'strong'), h(1, 'avoid', 'strong')));
    expect(ids(result[1])).toEqual([4, 2, 3, 1]);
    const preferred = result[1][0]!;
    expect(preferred.bias).toBeGreaterThan(0);
    expect(preferred.biasStrength).toBe('strong');
    expect(preferred.score).toBeCloseTo(0.7 + preferred.bias);
    expect(preferred.counter).toBeCloseTo(0.7);
    expect(preferred.synergy).toBe(0);
    expect(result[1][3]!.bias).toBeLessThan(0);
    expect(result[1][1]!.bias).toBe(0);
    // The input is not changed.
    expect(ids(input[1])).toEqual([1, 2, 3, 4]);
    expect(input[1][0]!.bias).toBe(0);
  });
  it('gives each hero the points of its own strength, and Strong equals the gap', () => {
    const result = applyHeroBias(
      field(),
      on(h(20, 'prefer', 'strong'), h(21, 'prefer', 'medium'), h(22, 'prefer', 'light'), h(23, 'avoid', 'medium')),
    );
    const points = (id: number) => result[1].find((r) => r.hero.id === id)!.bias;
    expect(points(20)).toBeCloseTo(2.3);
    expect(points(21)).toBeCloseTo(1.5 * 0.92);
    expect(points(22)).toBeCloseTo(0.75 * 0.92);
    expect(points(23)).toBeCloseTo(-1.5 * 0.92);
    expect(points(20)).toBeGreaterThan(points(21));
    expect(points(21)).toBeGreaterThan(points(22));
    expect(points(22)).toBeGreaterThan(0);
  });
  it('ranks a Strong preferred hero above a Medium and a Light one that started level', () => {
    const level = rows([row(1, 2), row(2, 1), row(3, 1), row(4, 1), row(5, 0)]);
    const result = applyHeroBias(
      level,
      on(h(4, 'prefer', 'light'), h(3, 'prefer', 'medium'), h(2, 'prefer', 'strong')),
    );
    expect(ids(result[1])).toEqual([2, 3, 1, 4, 5]);
  });
  it('lets a stronger setting move a hero further', () => {
    const position = (strength: BiasStrength) =>
      ids(applyHeroBias(field(), on(h(20, 'prefer', strength)))[1]).indexOf(20) + 1;
    expect(ids(field()[1]).indexOf(20) + 1).toBe(20);
    expect(position('light')).toBeLessThan(20);
    expect(position('medium')).toBeLessThan(position('light'));
    expect(position('strong')).toBeLessThan(position('medium'));
    // Strong lifts the 24th hero level with the best one.
    expect([1, 24]).toContain(applyHeroBias(field(), on(h(24, 'prefer', 'strong')))[1][0]!.hero.id);
  });
  it('applies the same bias in every position of a flexible hero and does not stack', () => {
    const input = rows([row(1, 1), row(2, 0.5)], [row(2, 0.9), row(1, 0.1)]);
    const once = applyHeroBias(input, on(h(2, 'prefer', 'medium')));
    expect(once[1].find((r) => r.hero.id === 2)!.bias).toBeCloseTo(once[5].find((r) => r.hero.id === 2)!.bias);
    const twice = applyHeroBias(once, on(h(2, 'prefer', 'medium')));
    expect(twice[1].map((r) => r.score)).toEqual(once[1].map((r) => r.score));
    // A hero dropped from the list loses its bias again.
    expect(applyHeroBias(once, on(h(1, 'avoid', 'light')))[1].find((r) => r.hero.id === 2)!.bias).toBe(0);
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
    const result = applyHeroBias(
      plain,
      on(h(4, 'prefer', 'strong'), h(5, 'prefer', 'strong'), h(1, 'prefer', 'strong'), h(3, 'avoid', 'strong')),
    );
    expect(ids(result[5])).toEqual([2, 3]);
    expect(
      Object.values(result)
        .flat()
        .map((r) => r.hero.id)
        .sort(),
    ).toEqual([2, 3]);
    expect(result[5][0]).toMatchObject({ base: 50, games: 1000, coverage: 1, expected: 1 });
  });
});

describe('hero bias setting', () => {
  it('falls back to off with no heroes for anything unusable', () => {
    for (const raw of [null, '', '{', 'null', '5', '"strong"', '[]'])
      expect(parseHeroBias(raw)).toEqual(defaultHeroBias);
    expect(parseHeroBias('{"enabled":"yes","heroes":"x"}')).toEqual(defaultHeroBias);
  });
  it('keeps valid entries once each, with a hero id between 1 and 1000', () => {
    const raw = JSON.stringify({
      enabled: true,
      heroes: [
        { id: 1, side: 'prefer', strength: 'strong' },
        { id: 1, side: 'avoid', strength: 'light' },
        { id: 2, side: 'avoid', strength: 'odd' },
        { id: 0, side: 'prefer', strength: 'light' },
        { id: 1001, side: 'prefer', strength: 'light' },
        { id: 3.5, side: 'prefer', strength: 'light' },
        { id: 4, side: 'sideways', strength: 'light' },
        null,
        'x',
      ],
    });
    expect(parseHeroBias(raw)).toEqual({
      enabled: true,
      heroes: [h(1, 'prefer', 'strong'), h(2, 'avoid', 'medium')],
    });
  });
  it('keeps at most 200 heroes', () => {
    const heroes = Array.from({ length: 300 }, (_, index) => h(index + 1, 'prefer', 'light'));
    expect(parseHeroBias(JSON.stringify({ enabled: true, heroes })).heroes).toHaveLength(200);
  });
  it('migrates the first stored shape: one strength for two lists', () => {
    expect(parseHeroBias('{"strength":"strong","prefer":[1,2],"avoid":[3]}')).toEqual({
      enabled: true,
      heroes: [h(1, 'prefer', 'strong'), h(2, 'prefer', 'strong'), h(3, 'avoid', 'strong')],
    });
    // Off becomes a disabled feature whose heroes start at Medium.
    expect(parseHeroBias('{"strength":"off","prefer":[1],"avoid":[2]}')).toEqual({
      enabled: false,
      heroes: [h(1, 'prefer', 'medium'), h(2, 'avoid', 'medium')],
    });
    // A hero in both lists stays in Prefer; bad ids go.
    expect(parseHeroBias('{"strength":"light","prefer":[1,1],"avoid":[1,2,0,"a"]}')).toEqual({
      enabled: true,
      heroes: [h(1, 'prefer', 'light'), h(2, 'avoid', 'light')],
    });
    expect(parseHeroBias('{"strength":"loud","prefer":[1],"avoid":[]}')).toEqual({
      enabled: true,
      heroes: [h(1, 'prefer', 'medium')],
    });
  });
  it('lists each hero once when it is added, changed or removed', () => {
    const start = on(h(1, 'prefer', 'light'), h(2, 'avoid', 'strong'));
    expect(setBiasHero(start, 3, 'prefer', 'medium').heroes).toEqual([...start.heroes, h(3, 'prefer', 'medium')]);
    expect(setBiasHero(start, 1, 'avoid', 'strong').heroes).toEqual([h(1, 'avoid', 'strong'), h(2, 'avoid', 'strong')]);
    expect(removeBiasHero(start, 1).heroes).toEqual([h(2, 'avoid', 'strong')]);
    expect(removeBiasHero(start, 9)).toEqual(start);
    expect(setBiasHero({ enabled: false, heroes: [] }, 1, 'prefer', 'light').enabled).toBe(false);
    expect(start.heroes).toHaveLength(2);
  });
  it('sorts Prefer before Avoid, then strongest first, then by name', () => {
    const names: Record<number, string> = { 1: 'Axe', 2: 'Bane', 3: 'Lion', 4: 'Mars', 5: 'Nova' };
    const list = on(
      h(3, 'avoid', 'strong'),
      h(4, 'prefer', 'light'),
      h(1, 'prefer', 'strong'),
      h(2, 'prefer', 'light'),
      h(5, 'avoid', 'light'),
    );
    expect(sortedBiasHeroes(list, (id) => names[id]!).map((item) => item.id)).toEqual([1, 2, 4, 3, 5]);
  });
});
