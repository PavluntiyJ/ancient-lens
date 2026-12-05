import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { matchWon, type Match } from '../src/shared/domain';
import { meetings } from '../src/shared/meetings';

const participantArb = (targetId: number) =>
  fc.oneof(
    fc.record({ id: fc.constant(targetId), hero: fc.integer({ min: 1, max: 140 }) }),
    fc.record({
      id: fc.integer({ min: 1, max: 50 }).filter((id) => id !== targetId),
      hero: fc.integer({ min: 1, max: 140 }),
    }),
  );

const matchArb = (targetId: number): fc.Arbitrary<Match> =>
  fc.record({
    match_id: fc.integer({ min: 1, max: 1_000_000 }),
    hero_id: fc.integer({ min: 1, max: 140 }),
    start_time: fc.integer({ min: 1_600_000_000, max: 1_900_000_000 }),
    duration: fc.integer({ min: 60, max: 7200 }),
    player_slot: fc.oneof(fc.integer({ min: 0, max: 4 }), fc.integer({ min: 128, max: 132 })),
    radiant_win: fc.oneof(fc.boolean(), fc.constant(null), fc.constant(undefined)),
    allies: fc.option(fc.array(participantArb(targetId), { maxLength: 4 }), { nil: undefined }),
    enemies: fc.option(fc.array(participantArb(targetId), { maxLength: 5 }), { nil: undefined }),
  });

describe('meetings properties', () => {
  it('enforces win/loss bounds, unknown outcomes, current match exclusion, and newest-first order', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50 }),
        fc.array(matchArb(25), { minLength: 0, maxLength: 20 }),
        fc.option(fc.integer({ min: 1, max: 1_000_000 }), { nil: undefined }),
        (rawTarget, rawMatches, maybeCurrent) => {
          // Make targetId and currentMatchId realistic across generated histories.
          const targetId = rawTarget <= 25 ? 25 : rawTarget;
          const matches = rawMatches.map((m, i) => ({ ...m, match_id: m.match_id + i * 1_000_001 }));
          const currentMatchId =
            maybeCurrent !== undefined && matches.length > 0
              ? String(matches[maybeCurrent % matches.length]!.match_id)
              : maybeCurrent !== undefined
                ? String(maybeCurrent)
                : undefined;

          const result = meetings(matches, String(targetId), currentMatchId);
          if (!result) {
            const seenOutsideCurrent = matches.some(
              (m) =>
                String(m.match_id) !== currentMatchId &&
                (m.allies?.some((p) => p.id === targetId) || m.enemies?.some((p) => p.id === targetId)),
            );
            expect(seenOutsideCurrent).toBe(false);
            return;
          }

          expect(result.ally.wins + result.ally.losses).toBeLessThanOrEqual(result.ally.games);
          expect(result.enemy.wins + result.enemy.losses).toBeLessThanOrEqual(result.enemy.games);
          expect(result.ally.games + result.enemy.games).toBe(result.games.length);

          for (const game of result.games) {
            expect(String(game.match.match_id)).not.toBe(currentMatchId);
            if (game.match.radiant_win == null) {
              expect(game.won).toBeNull();
            } else {
              expect(game.won).toBe(matchWon(game.match));
            }
          }

          const knownAllyWins = result.games.filter((g) => g.ally && g.won === true).length;
          const knownAllyLosses = result.games.filter((g) => g.ally && g.won === false).length;
          const knownEnemyWins = result.games.filter((g) => !g.ally && g.won === true).length;
          const knownEnemyLosses = result.games.filter((g) => !g.ally && g.won === false).length;
          expect(result.ally.wins).toBe(knownAllyWins);
          expect(result.ally.losses).toBe(knownAllyLosses);
          expect(result.enemy.wins).toBe(knownEnemyWins);
          expect(result.enemy.losses).toBe(knownEnemyLosses);

          for (let i = 1; i < result.games.length; i++) {
            const prev = result.games[i - 1]!.match;
            const curr = result.games[i]!.match;
            const ordered =
              prev.start_time > curr.start_time ||
              (prev.start_time === curr.start_time && prev.match_id >= curr.match_id);
            expect(ordered).toBe(true);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('unknown outcomes never increase wins or losses', () => {
    fc.assert(
      fc.property(
        fc.array(matchArb(10), { minLength: 1, maxLength: 15 }),
        fc.constantFrom(null, undefined),
        (rawMatches, unknownOutcome) => {
          const matches = rawMatches.map((m, i) => ({
            ...m,
            match_id: i + 1,
            radiant_win: unknownOutcome,
          }));
          const result = meetings(matches, '10');
          if (result) {
            expect(result.ally.wins).toBe(0);
            expect(result.ally.losses).toBe(0);
            expect(result.enemy.wins).toBe(0);
            expect(result.enemy.losses).toBe(0);
            expect(result.games.every((g) => g.won === null)).toBe(true);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('returns null for invalid account IDs', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(''),
          fc.constant('0'),
          fc.integer({ max: 0 }).map(String),
          fc.constant('1.5'),
          fc.constant('not-an-id'),
          fc.constant('9007199254740992'),
        ),
        (badId) => {
          const sample: Match[] = [
            {
              match_id: 1,
              hero_id: 1,
              start_time: 100,
              duration: 1800,
              player_slot: 0,
              radiant_win: true,
              allies: [{ id: 1 }],
            },
          ];
          expect(meetings(sample, badId)).toBeNull();
        },
      ),
      { numRuns: 200 },
    );
  });
});
