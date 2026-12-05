import { describe, expect, it } from 'vitest';
import {
  MIN_PAIR_GAMES,
  PAIR_SHRINKAGE,
  POSITION_WIN_RATE_SHRINKAGE,
  WIN_RATE_WEIGHT,
  draftWarmBatches,
  matchupAdvantage,
  pairAdvantage,
  scorePositions,
  shrunkWinRate,
  mergeDraft,
  missingDraftIds,
  type DraftData,
} from '../src/shared/draft';
import { winRateClass, winRateTone, type Hero } from '../src/shared/domain';
const heroes: Hero[] = [1, 2, 3, 4].map((id) => ({
  id,
  localized_name: `Hero ${id}`,
  primary_attr: 'str',
  attack_type: 'Melee',
  roles: ['Carry'],
}));
// Formula tests use provider pairs as-is; shrinkage has its own test below.
const data: DraftData = {
  source: 'STRATZ',
  fetchedAt: new Date().toISOString(),
  rawPairs: true,
  positions: [3, 4].flatMap((heroId) => [
    { heroId, position: 'POSITION_5', week: 1, matchCount: 1000, winCount: 500 },
    { heroId, position: 'POSITION_1', week: 1, matchCount: 10, winCount: 9 },
  ]),
  matchups: [
    {
      heroId: 1,
      vs: [3, 4].map((heroId2) => ({
        heroId1: 1,
        heroId2,
        matchCount: 1000,
        winCount: 500,
        synergy: heroId2 === 3 ? -3 : 0,
      })),
      with: [],
    },
    {
      heroId: 2,
      vs: [],
      with: [3, 4].map((heroId2) => ({
        heroId1: 2,
        heroId2,
        matchCount: 1000,
        winCount: 500,
        synergy: heroId2 === 4 ? 8 : 0,
      })),
    },
  ],
};
describe('position recommendations', () => {
  it('uses actual positions, inverts enemy advantage, and lets ally synergy change the order', () => {
    const alone = scorePositions(heroes, data, [], [1]);
    expect(alone[5][0].hero.id).toBe(3);
    expect(alone[5][0].counter).toBeGreaterThan(0);
    const withAlly = scorePositions(heroes, data, [2], [1]);
    expect(withAlly[5][0].hero.id).toBe(4);
    expect(withAlly[5][0].synergy).toBeGreaterThan(0);
    expect(withAlly[1]).toEqual([]);
  });
  it('excludes picked/banned heroes and does not invent missing enemy data', () => {
    expect(scorePositions(heroes, data, [2, 4], [1], [3])[5]).toEqual([]);
    expect(scorePositions(heroes, { ...data, matchups: [] }, [2], [1])[5]).toEqual([]);
  });
  it('rejects malformed pairs and low sample sizes', () => {
    const bad = structuredClone(data);
    bad.matchups[0].vs.forEach((row) => {
      row.winCount = row.matchCount + 1;
    });
    expect(scorePositions(heroes, bad, [], [1])[5]).toEqual([]);
  });
});
it('colours the displayed win rate rather than making every value green', () => {
  expect(winRateClass(49, 100)).toBe('negative');
  expect(winRateClass(50, 100)).toBe('neutral');
  expect(winRateClass(51, 100)).toBe('positive');
  expect(winRateClass(0, 0)).toBe('neutral');
  expect(winRateClass(501, 1000)).toBe('neutral');
});

it('weights synergy without shrinking each pair', () => {
  // Both heroes win exactly 50% in position 5, so the win rate part is 0 and the score is pairs only.
  const rows = scorePositions(heroes, data, [2], [1])[5];
  expect(rows.find((row) => row.hero.id === 3)).toMatchObject({ score: 3, winRateScore: 0 });
  expect(rows.find((row) => row.hero.id === 4)).toMatchObject({ score: 4, winRateScore: 0 });
  expect(rows[0].hero.id).toBe(4);
  expect(scorePositions(heroes, data, [2], [1], [], 0)[5][0].hero.id).toBe(3);
});

describe('hero win rate in the score', () => {
  const withWins = (wins: Record<number, number>, source: DraftData = data) => {
    const input = structuredClone(source);
    for (const [id, winCount] of Object.entries(wins))
      input.positions.find((row) => row.heroId === Number(id) && row.position === 'POSITION_5')!.winCount = winCount;
    return input;
  };
  it('shrinks the position win rate toward 50% with 290 virtual games', () => {
    expect(POSITION_WIN_RATE_SHRINKAGE).toBe(290);
    expect(WIN_RATE_WEIGHT).toBe(0.2);
    // (wins + 0.5 × 290) / (games + 290), in percent: (550 + 145) / 1290 = 53.8759...
    expect(shrunkWinRate(550, 1000)).toBeCloseTo((100 * (550 + 145)) / 1290, 10);
    // The same raw 55% is pulled further for a small sample: (110 + 145) / 490 = 52.0408...
    expect(shrunkWinRate(110, 200)).toBeCloseTo((100 * (110 + 145)) / 490, 10);
    expect(shrunkWinRate(110, 200)).toBeLessThan(shrunkWinRate(5500, 10000));
    expect(shrunkWinRate(5500, 10000)).toBeLessThan(55);
    // A rate of exactly 50% stays 50% whatever the sample, and the sign follows the rate.
    expect(shrunkWinRate(500, 1000)).toBe(50);
    expect(shrunkWinRate(450, 1000)).toBeLessThan(50);
  });
  it('adds weight × (shrunk rate − 50) as its own part, while base stays the raw rate', () => {
    const rows = scorePositions(heroes, withWins({ 3: 900 }), [2], [1])[5];
    const hero3 = rows.find((row) => row.hero.id === 3)!;
    // 900 of 1000 is 90% raw, shrunk to 50 + 40 × 1000 / 1290 = 81.0078; × 0.2 = 8 × 1000 / 1290 = 6.2016.
    const strength = (8 * 1000) / 1290;
    expect(hero3.base).toBe(90);
    expect(hero3.winRateScore).toBeCloseTo(strength, 10);
    // Pairs: counter 3 (hero 1 loses 3 points to hero 3), synergy 0 (ally pair of 0).
    expect(hero3).toMatchObject({ counter: 3, synergy: 0 });
    expect(hero3.score).toBeCloseTo(3 + strength, 10);
    // Hero 4 wins exactly 50%: pairs only (counter 0 + synergy 8 × 0.5), and it now trails hero 3.
    expect(rows.find((row) => row.hero.id === 4)).toMatchObject({ score: 4, winRateScore: 0 });
    expect(rows.map((row) => row.hero.id)).toEqual([3, 4]);
    // A losing hero is penalised: 450 of 1000 → 0.2 × (50 − 5 × 1000 / 1290 − 50) = −0.7752.
    const losing = scorePositions(heroes, withWins({ 4: 450 }), [2], [1])[5].find((row) => row.hero.id === 4)!;
    expect(losing.winRateScore).toBeCloseTo(-(0.2 * 5 * 1000) / 1290, 10);
    expect(losing.score).toBeCloseTo(4 - 1000 / 1290, 10);
  });
  it('ranks the stronger hero first when the pair evidence is equal', () => {
    // Both heroes are 2 points ahead of hero 1; the higher id would lose the id tie-break.
    const equal = structuredClone(data);
    for (const pair of equal.matchups[0].vs) pair.synergy = -2;
    equal.matchups[1].with = [];
    for (const [stronger, weaker] of [
      [4, 3],
      [3, 4],
    ]) {
      const input = withWins({ [stronger]: 560, [weaker]: 500 }, equal);
      const rows = scorePositions(heroes, input, [], [1])[5];
      expect(rows.map((row) => row.hero.id)).toEqual([stronger, weaker]);
      expect(rows[0].counter).toBe(rows[1].counter);
      // 56% raw is 6 points above 50, shrunk by 1000 / 1290, weighted 0.2.
      expect(rows[0].score - rows[1].score).toBeCloseTo((0.2 * 6 * 1000) / 1290, 10);
    }
  });
  it('never makes a hero without pair evidence a candidate, however strong it is', () => {
    const input = withWins({ 3: 900, 4: 900 });
    // Hero 3 has no pair against the enemy (and no ally is picked): it drops out entirely.
    input.matchups[0].vs = input.matchups[0].vs.filter((pair) => pair.heroId2 !== 3);
    expect(scorePositions(heroes, input, [], [1])[5].map((row) => row.hero.id)).toEqual([4]);
    // No enemy and no usable ally pair: nothing, as before.
    expect(scorePositions(heroes, input, [], [])[5]).toEqual([]);
    expect(scorePositions(heroes, { ...input, matchups: [] }, [2], [1])[5]).toEqual([]);
  });
  it('shrinks the win rate in raw-pair test mode too: rawPairs only switches pair shrinkage off', () => {
    const input = withWins({ 3: 900 });
    const raw = scorePositions(heroes, { ...input, rawPairs: true }, [], [1])[5].find((row) => row.hero.id === 3)!;
    const shrunk = scorePositions(heroes, { ...input, rawPairs: false }, [], [1])[5].find((row) => row.hero.id === 3)!;
    expect(raw.winRateScore).toBeCloseTo((8 * 1000) / 1290, 10);
    expect(shrunk.winRateScore).toBe(raw.winRateScore);
    // The pair part differs (n / (n + 1300) of 3 points), the win rate part does not.
    expect(raw.counter).toBe(3);
    expect(shrunk.counter).toBeCloseTo((3 * 1000) / 2300, 10);
  });
  it('does not change the minimum win rate filter, which reads the raw rate', async () => {
    const { laneSuggestions } = await import('../src/shared/draft');
    // 52.5% raw passes a 52% minimum; its shrunk rate, 50 + 2.5 × 1000 / 1290 = 51.94, would not.
    const rows = scorePositions(heroes, withWins({ 3: 525 }), [], [1]);
    expect(rows[5].find((row) => row.hero.id === 3)?.base).toBe(52.5);
    expect(laneSuggestions(rows, [5], 52).map((row) => row.hero.id)).toEqual([3]);
  });
});
it('keeps missing pairs in the team divisor and penalizes a sole shared role', () => {
  expect(scorePositions(heroes, data, [], [1, 2])[5][0].score).toBe(1.5);
  const input = structuredClone(data);
  input.positions.push({ heroId: 2, position: 'POSITION_5', week: 1, matchCount: 1000, winCount: 500 });
  expect(scorePositions(heroes, input, [2], [1])[5].find((row) => row.hero.id === 4)?.synergy).toBe(-96);
});

it('deduplicates flexible heroes and pages the twelve strongest candidates per category', async () => {
  const { laneSuggestions, draftLanes } = await import('../src/shared/draft');
  const sample = scorePositions(heroes, data, [2], [1])[5][0];
  const many = Array.from({ length: 15 }, (_, index) => ({
    ...sample,
    hero: { ...sample.hero, id: index + 10 },
    score: 20 - index,
  }));
  const rows = { 1: many, 2: [{ ...many[0], score: 30 }], 3: [], 4: [], 5: [sample] };
  const core = laneSuggestions(rows, draftLanes[0].core);
  expect(core).toHaveLength(12);
  expect(new Set(core.map((row) => row.hero.id)).size).toBe(12);
  expect(core[0].score).toBe(30);
  expect(core.slice(6).map((row) => row.hero.id)).toEqual([16, 17, 18, 19, 20, 21]);
  expect(laneSuggestions(rows, draftLanes[1].support)).toEqual([sample]);
  expect(laneSuggestions(rows, draftLanes[3].support)).toEqual([]);
});

it('keeps only candidates above the minimum position win rate, before paging', async () => {
  const { laneSuggestions } = await import('../src/shared/draft');
  const sample = scorePositions(heroes, data, [2], [1])[5][0];
  const row = (id: number, score: number, base: number) => ({ ...sample, hero: { ...sample.hero, id }, score, base });
  // Hero 10 is flexible: its stronger position 1 row is below the threshold, position 5 is not.
  const rows = {
    1: [row(10, 9, 47), row(11, 8, 50), row(12, 7, 50.01)],
    2: [],
    3: [],
    4: [],
    5: [row(10, 6, 53)],
  };
  expect(laneSuggestions(rows, [1, 5]).map((item) => [item.hero.id, item.score])).toEqual([
    [10, 9],
    [11, 8],
    [12, 7],
  ]);
  expect(laneSuggestions(rows, [1, 5], 50).map((item) => [item.hero.id, item.score])).toEqual([
    [12, 7],
    [10, 6],
  ]);
});

it('uses bidirectional advantage, preserves team signs, and never substitutes raw win rate', async () => {
  const { matchupAdvantage, meanAdvantage, sumAdvantage, advantageTone } = await import('../src/shared/draft');
  const input = structuredClone(data);
  input.matchups = [
    { heroId: 1, with: [], vs: [{ heroId1: 1, heroId2: 2, matchCount: 1000, winCount: 750, synergy: 5 }] },
    { heroId: 2, with: [], vs: [{ heroId1: 2, heroId2: 1, matchCount: 1000, winCount: 250, synergy: -3 }] },
  ];
  expect(matchupAdvantage(input, 1, 2)).toBe(4);
  expect(matchupAdvantage(input, 2, 1)).toBe(-4);
  expect(matchupAdvantage(input, 1, 3)).toBeUndefined();
  expect(meanAdvantage([4, undefined, -2])).toBe(1);
  expect(meanAdvantage([undefined])).toBeUndefined();
  expect(sumAdvantage([4, undefined, -2.5])).toBe(1.5);
  expect(sumAdvantage([undefined])).toBeUndefined();
  expect(advantageTone(1.4).tone).toBe('neutral');
  expect(advantageTone(1.5).tone).toBe('radiant');
  expect(advantageTone(-4).tone).toBe('dire');
  expect(advantageTone(-6).intensity).toBeGreaterThan(advantageTone(-2).intensity);
  input.matchups[1].vs[0].synergy = 666;
  expect(matchupAdvantage(input, 1, 2)).toBeUndefined();
  input.matchups[1].vs[0].synergy = -3;
  input.matchups[1].vs[0].matchCount = MIN_PAIR_GAMES - 1;
  expect(matchupAdvantage(input, 1, 2)).toBeUndefined();
});

it('win rate tones follow the sample and gap thresholds', () => {
  expect(winRateTone(60, 100, true)).toBe('positive');
  expect(winRateTone(40, 100, true)).toBe('negative');
  expect(winRateTone(56, 100, true)).toBe('positive moderate');
  expect(winRateTone(54, 100, true)).toBe('neutral');
  expect(winRateTone(30, 40, true)).toBe('neutral');
  expect(winRateTone(3, 3)).toBe('positive moderate');
  expect(winRateTone(47, 100)).toBe('negative moderate');
  expect(winRateTone(48, 100)).toBe('neutral');
  expect(winRateTone(90, 100)).toBe('positive moderate');
  expect(winRateTone(1, 2)).toBe('neutral');
  expect(winRateTone(0, 0)).toBe('neutral');
});

it('uses ally and enemy hovers in scores but excludes only confirmed heroes and bans', () => {
  const baseline = scorePositions(heroes, data, [], [1], [], 50, [1])[5];
  const hoveredAlly = scorePositions(heroes, data, [2], [1], [], 50, [1])[5];
  expect(baseline[0].hero.id).toBe(3);
  expect(hoveredAlly[0].hero.id).toBe(4);
  expect(hoveredAlly[0].score).toBe(4);
  const hoveredCandidate = scorePositions(heroes, data, [2, 4], [1], [], 50, [1, 2])[5];
  expect(hoveredCandidate.find((row) => row.hero.id === 4)).toMatchObject({ score: 4, expected: 2, coverage: 2 });
  expect(scorePositions(heroes, data, [2, 4], [1], [4], 50, [1, 2])[5].some((row) => row.hero.id === 4)).toBe(false);
  expect(scorePositions(heroes, data, [2, 4], [1], [], 50, [1, 2, 4])[5].some((row) => row.hero.id === 4)).toBe(false);
  const hoveredEnemy = scorePositions(heroes, data, [2], [1], [], 50, [2])[5];
  expect(hoveredEnemy.find((row) => row.hero.id === 3)?.counter).toBe(3);
  expect(scorePositions(heroes, data, [2], [], [], 50, [2])[5].find((row) => row.hero.id === 3)?.counter).toBe(0);
});

it('shrinks pair advantage by sample size and keeps the sign', () => {
  const pair = (matchCount: number, synergy: number) => ({
    heroId1: 1,
    heroId2: 2,
    matchCount,
    winCount: Math.round(matchCount / 2),
    synergy,
  });
  expect(pairAdvantage(pair(1300, 4))).toBeCloseTo(2);
  expect(pairAdvantage(pair(2500, -6), 'with')).toBeCloseTo(-3);
  expect(pairAdvantage(pair(1000, 4), 'vs', 0)).toBe(4);
  // More evidence moves the estimate toward the observed value, never past it.
  const small = pairAdvantage(pair(200, 5))!,
    large = pairAdvantage(pair(20000, 5))!;
  expect(small).toBeLessThan(large);
  expect(large).toBeLessThan(5);
  expect(pairAdvantage(pair(MIN_PAIR_GAMES - 1, 5))).toBeUndefined();
  expect(pairAdvantage(pair(MIN_PAIR_GAMES, 5))).toBeGreaterThan(0);
  expect(PAIR_SHRINKAGE.with).toBeGreaterThan(PAIR_SHRINKAGE.vs);
  // Production data (no rawPairs) is shrunk in both the matrix and the scores.
  const shrunk: DraftData = { ...structuredClone(data), rawPairs: undefined };
  shrunk.matchups = [
    { heroId: 1, with: [], vs: [{ heroId1: 1, heroId2: 2, matchCount: 1300, winCount: 650, synergy: 4 }] },
    { heroId: 2, with: [], vs: [{ heroId1: 2, heroId2: 1, matchCount: 1300, winCount: 650, synergy: -4 }] },
  ];
  expect(matchupAdvantage(shrunk, 1, 2)).toBeCloseTo(2);
  expect(matchupAdvantage({ ...shrunk, rawPairs: true }, 1, 2)).toBe(4);
});

it('tints matrix cells grey near zero and towards the winning team as the advantage grows', async () => {
  const { matchupTint } = await import('../src/shared/draft');
  expect(matchupTint(0)).toMatchObject({ tone: 'neutral', rgb: '115, 115, 115' });
  expect(matchupTint(0.03)).toMatchObject({ tone: 'neutral', rgb: '115, 115, 115' });
  expect(matchupTint(-0.5).tone).toBe('dire');
  expect(matchupTint(-1.5).strength).toBeGreaterThan(matchupTint(-0.5).strength);
  expect(matchupTint(-9)).toMatchObject({ tone: 'dire', rgb: '239, 68, 68', strength: 1 });
  expect(matchupTint(2.5)).toMatchObject({ tone: 'radiant', rgb: '34, 197, 94' });
});

it('turns a matrix pair grey below the even boundary and tinted from it', async () => {
  const { matchupTint, MATCHUP_EVEN } = await import('../src/shared/draft');
  expect(matchupTint(MATCHUP_EVEN - 0.01).tone).toBe('neutral');
  expect(matchupTint(-(MATCHUP_EVEN + 0.01)).tone).toBe('dire');
});

it('states that draft tables cover all ranks and when they were fetched', async () => {
  const { draftDataNote } = await import('../src/shared/draft');
  expect(draftDataNote(undefined)).toBe('STRATZ, all ranks');
  expect(draftDataNote({ fetchedAt: 'not a date' })).toBe('STRATZ, all ranks');
  expect(draftDataNote({ fetchedAt: '2026-10-23T10:00:00Z' })).toMatch(/^STRATZ, all ranks · updated Oct 23, 2026/);
  expect(draftDataNote({ fetchedAt: 'x', bracket: 'DIVINE_IMMORTAL' })).toBe('STRATZ, Divine – Immortal');
  expect(draftDataNote({ fetchedAt: 'x', bracket: 'ALL' })).toBe('STRATZ, all ranks');
});

describe('draft data while the heroes change', () => {
  const reply = (ids: number[], fetchedAt: string): DraftData => ({
    ...data,
    fetchedAt,
    matchups: ids.map((heroId) => ({ heroId, vs: [], with: [] })),
  });
  it('adds replies by hero and asks only for heroes it has not asked for', () => {
    const first = mergeDraft(undefined, '9-0', [1, 2], reply([1, 2], '2026-10-23T10:00:00Z'));
    expect(missingDraftIds(first, '9-0', [2, 1])).toEqual([]);
    expect(missingDraftIds(first, '9-0', [1, 3])).toEqual([3]);
    // Hero 4 has no STRATZ row: it is known, not asked for again.
    const second = mergeDraft(first, '9-0', [3, 4], reply([3], '2026-10-23T11:00:00Z'));
    expect(second.data.matchups.map((row) => row.heroId)).toEqual([1, 2, 3]);
    expect(missingDraftIds(second, '9-0', [1, 2, 3, 4])).toEqual([]);
    expect(second.data.fetchedAt).toBe('2026-10-23T10:00:00Z');
  });
  it('starts over for another match or provider', () => {
    const store = mergeDraft(undefined, '9-0', [1], reply([1], '2026-10-23T10:00:00Z'));
    expect(missingDraftIds(store, '10-0', [1])).toEqual([1]);
    expect(missingDraftIds(undefined, '9-0', [1])).toEqual([1]);
    const next = mergeDraft(store, '9-1', [2], reply([2], '2026-10-23T11:00:00Z'));
    expect(next.data.matchups.map((row) => row.heroId)).toEqual([2]);
    expect(next.known).toEqual([2]);
  });
  it('warms the service with every valid hero in batches of ten', () => {
    const ids = [...Array.from({ length: 23 }, (_, i) => i + 1), 0, 1001, 5];
    const batches = draftWarmBatches(ids.map((id) => ({ id })));
    expect(batches.map((batch) => batch.length)).toEqual([10, 10, 3]);
    expect(batches.flat()).toEqual(Array.from({ length: 23 }, (_, i) => i + 1));
  });
});
