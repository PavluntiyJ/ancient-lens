import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LocalState } from '../src/shared/domain';
import { ownProfileRank, rankTierFromMmr } from '../src/shared/own-rank';

const VALID_MEDAL_CODES = new Set<number>([
  ...[1, 2, 3, 4, 5, 6, 7].flatMap((medal) => [1, 2, 3, 4, 5].map((star) => medal * 10 + star)),
  80,
]);

describe('own-rank properties', () => {
  it('exhaustively verifies rankTierFromMmr monotonicity and valid medal codes on 1..=20000', () => {
    let previous = 0;
    for (let mmr = 1; mmr <= 20000; mmr++) {
      const tier = rankTierFromMmr(mmr);
      expect(tier).not.toBeNull();
      expect(VALID_MEDAL_CODES.has(tier!)).toBe(true);
      expect(tier!).toBeGreaterThanOrEqual(previous);
      previous = tier!;
    }
  });

  it('returns null outside [1, 20000] and for non-integers, and is monotonic', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: -100_000, max: 0 }),
          fc.integer({ min: 20_001, max: 200_000 }),
          fc.double({ min: -10_000, max: 30_000, noNaN: false }).filter((n) => !Number.isInteger(n)),
        ),
        (invalidMmr) => {
          expect(rankTierFromMmr(invalidMmr)).toBeNull();
        },
      ),
      { numRuns: 200 },
    );

    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20000 }), fc.integer({ min: 1, max: 20000 }), (a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        const tLo = rankTierFromMmr(lo)!;
        const tHi = rankTierFromMmr(hi)!;
        expect(VALID_MEDAL_CODES.has(tLo)).toBe(true);
        expect(VALID_MEDAL_CODES.has(tHi)).toBe(true);
        expect(tLo).toBeLessThanOrEqual(tHi);
      }),
      { numRuns: 200 },
    );
  });

  it('never leaks leaderboard when Dota 2 MMR or calibration is active', () => {
    const now = Date.UTC(2026, 10, 10, 12, 0, 0);
    const freshObservedAt = new Date(now - 2000).toISOString();

    const activeStateArb: fc.Arbitrary<LocalState> = fc.oneof(
      // Live measured Dota 2 reading.
      fc.record({
        accountId: fc.constant('123'),
        notes: fc.constant<LocalState['notes']>([]),
        mmr: fc.constant<LocalState['mmr']>([]),
        ownAccount: fc.record({
          accountId: fc.constant('123'),
          status: fc.constant('measured'),
          source: fc.constant('dota-memory'),
          observedAt: fc.constant(freshObservedAt),
          mmr: fc.integer({ min: 1, max: 20000 }),
          confidence: fc.integer({ min: 30, max: 100 }),
          behaviorScore: fc.constant(null),
          communicationScore: fc.constant(null),
        }),
      }),
      // Live calibrating Dota 2 reading.
      fc.record({
        accountId: fc.constant('123'),
        notes: fc.constant<LocalState['notes']>([]),
        mmr: fc.constant<LocalState['mmr']>([]),
        ownAccount: fc.record({
          accountId: fc.constant('123'),
          status: fc.constant('calibrating'),
          source: fc.constant('dota-memory'),
          observedAt: fc.constant(freshObservedAt),
          mmr: fc.constant(null),
          confidence: fc.integer({ min: 0, max: 29 }),
          behaviorScore: fc.constant(null),
          communicationScore: fc.constant(null),
        }),
      }),
      // Saved measured MMR snapshot (Dota closed).
      fc.record({
        accountId: fc.constant('123'),
        notes: fc.constant<LocalState['notes']>([]),
        mmr: fc.constant<LocalState['mmr']>([]),
        ratingSnapshot: fc.record({
          mmr: fc.integer({ min: 1, max: 20000 }),
          confidence: fc.integer({ min: 30, max: 100 }),
          behaviorScore: fc.constant(9000),
          communicationScore: fc.constant(9000),
          confirmedAt: fc.constant('2026-11-01T08:00:00Z'),
        }),
      }),
      // Saved calibration snapshot (Dota closed).
      fc.record({
        accountId: fc.constant('123'),
        notes: fc.constant<LocalState['notes']>([]),
        mmr: fc.constant<LocalState['mmr']>([]),
        ratingSnapshot: fc.record({
          mmr: fc.constant(null),
          confidence: fc.integer({ min: 0, max: 29 }),
          behaviorScore: fc.constant(9000),
          communicationScore: fc.constant(9000),
          confirmedAt: fc.constant('2026-11-01T08:00:00Z'),
        }),
      }),
    );

    fc.assert(
      fc.property(
        activeStateArb,
        fc.option(fc.integer({ min: 11, max: 80 }), { nil: null }),
        fc.integer({ min: 1, max: 5000 }),
        (local, publicTier, leaderboard) => {
          const result = ownProfileRank(local, publicTier, leaderboard, now);
          expect(result.leaderboard).toBeNull();
        },
      ),
      { numRuns: 200 },
    );
  });
});
