import { describe, expect, it } from 'vitest';
import {
  matchupSlots,
  visibleCaptains,
  visibleDraftBans,
  visibleDraftHovers,
  visibleDraftPicks,
  visibleDraftSlots,
} from '../src/shared/live-draft';
import { scorePositions, type DraftData } from '../src/shared/draft';
import { draftPickIds } from '../src/ui/match/draftPicks';
import { captainsTurnLabel } from '../src/ui/match/MatchToolbar';
import type { Hero, LiveCaptains, LiveState } from '../src/shared/domain';

const phase = 'DOTA_GAMERULES_STATE_HERO_SELECTION';
/** A Captains Mode draft: no player owns a hero, the captains have banned and picked. */
function captainsLive(captains: Partial<LiveCaptains> = {}, picks: LiveState['draft'] = undefined): LiveState {
  return {
    status: 'connected',
    receivedAt: 1000,
    matchId: '123',
    gameState: phase,
    mode: 'player',
    players: [{ key: 'self', team: 'dire' }],
    draftStatus: 'ready',
    draft: picks ?? {
      matchId: '123',
      gameState: phase,
      source: 'native',
      observedAt: 1000,
      picks: [],
      hovers: [{ slot: 5, team: 'dire', heroId: 7 }],
      bans: [14, 74, 93],
      captains: {
        mode: 'captains-mode',
        turn: { kind: 'pick', number: 4 },
        activeTeam: 'dire',
        picks: [
          { order: 1, heroId: 1, team: 'radiant' },
          { order: 2, heroId: 2, team: 'dire' },
          { order: 3, heroId: 7, team: null },
        ],
        ...captains,
      },
    },
  };
}

describe('captains draft on the page', () => {
  it('counts captain picks for their side before any player owns a hero', () => {
    expect(visibleDraftPicks(captainsLive(), true, 1001)).toEqual([
      { team: 'radiant', heroId: 1 },
      { team: 'dire', heroId: 2 },
    ]);
    // A player who took the hero replaces the captain pick, without a duplicate.
    const owned = captainsLive();
    owned.draft!.picks = [{ slot: 0, team: 'radiant', heroId: 1 }];
    expect(visibleDraftPicks(owned, true, 1001)).toEqual([
      { team: 'radiant', heroId: 1 },
      { team: 'dire', heroId: 2 },
    ]);
  });

  it('puts captain picks into the matchup matrix without giving them a player', () => {
    const matrix = (live: LiveState) =>
      matchupSlots(visibleDraftSlots(live, true, 1001), visibleDraftPicks(live, true, 1001));
    const heroes = (slots: ReturnType<typeof matrix>) => ({
      radiant: slots.radiant.map((row) => row.pick),
      dire: slots.dire.map((row) => row.pick),
    });
    const live = captainsLive();
    const slots = matrix(live);
    // The side-less pick 7 stays out; each side's picks fill its free rows in draft order.
    expect(heroes(slots)).toEqual({
      radiant: [1, undefined, undefined, undefined, undefined],
      dire: [2, undefined, undefined, undefined, undefined],
    });
    expect(slots.radiant[0]).toMatchObject({ captainPick: true, isSelf: false });
    // Player rows are unchanged.
    expect(visibleDraftSlots(live, true, 1001).radiant.every((row) => row.pick === undefined)).toBe(true);
    // A hovered row gives way only when no empty row is left; an owned hero is not repeated.
    const owned = captainsLive({
      picks: [
        { order: 1, heroId: 1, team: 'radiant' },
        { order: 2, heroId: 2, team: 'radiant' },
      ],
    });
    owned.draft!.picks = [{ slot: 1, team: 'radiant', heroId: 1 }];
    owned.draft!.hovers = [{ slot: 0, team: 'radiant', heroId: 9 }];
    owned.draft!.slots = [
      { slot: 0, team: 'radiant', teamSlot: 0 },
      { slot: 1, team: 'radiant', teamSlot: 1 },
    ];
    const ownedSlots = matrix(owned);
    expect(heroes(ownedSlots).radiant).toEqual([undefined, 1, 2, undefined, undefined]);
    expect(ownedSlots.radiant[0]!.hover).toBe(9);
    expect(ownedSlots.radiant[1]!.captainPick).toBeUndefined();
  });

  it('keeps a pick whose side is unknown out of suggestions without giving it a side', () => {
    const live = captainsLive();
    const captains = visibleCaptains(live, true, 1001)!;
    expect(captains.unassigned).toEqual([7]);
    // A hover on a taken hero is not a hover any more.
    expect(visibleDraftHovers(live, true, 1001)).toEqual([]);
    const heroes = [1, 2, 7, 14].map((id) => ({ id }) as Hero);
    const ids = draftPickIds(
      visibleDraftPicks(live, true, 1001),
      [],
      visibleDraftBans(live, true, 1001),
      heroes,
      captains.unassigned,
    );
    expect(ids).toMatchObject({ radiantIds: '1', direIds: '2', confirmedIds: '1,2,7', banIds: '14' });
  });

  it('rejects a ban list that contains a captain pick and malformed captain picks', () => {
    const banned = captainsLive();
    banned.draft!.bans = [14, 7];
    expect(visibleDraftBans(banned, true, 1001)).toBeUndefined();
    const twice = captainsLive({
      picks: [
        { order: 1, heroId: 1, team: 'radiant' },
        { order: 2, heroId: 1, team: 'dire' },
      ],
    });
    expect(visibleDraftPicks(twice, true, 1001)).toEqual([]);
    expect(visibleCaptains(twice, true, 1001)?.unassigned).toEqual([]);
  });

  it('reads the turn only from a live native captains draft', () => {
    expect(visibleCaptains(captainsLive(), true, 1001)).toMatchObject({
      mode: 'captains-mode',
      turn: { kind: 'pick', number: 4 },
      activeTeam: 'dire',
    });
    expect(visibleCaptains(captainsLive(), false, 1001)).toBeUndefined();
    expect(visibleCaptains(captainsLive(), true, 20_000)).toBeUndefined();
    const plain = captainsLive();
    delete plain.draft!.captains;
    expect(visibleCaptains(plain, true, 1001)).toBeUndefined();
    // Between turns nobody is on turn.
    expect(visibleCaptains(captainsLive({ turn: { kind: 'assign', number: null } }), true, 1001)).toMatchObject({
      turn: { kind: 'assign', number: null },
      activeTeam: undefined,
    });
  });

  it('labels the turn for the title bar', () => {
    const turn = (captains: Partial<LiveCaptains>) => visibleCaptains(captainsLive(captains), true, 1001)!;
    expect(captainsTurnLabel(turn({ turn: { kind: 'ban', number: 3 } }), 'dire')).toBe('Ban 3/14 · Your turn');
    expect(captainsTurnLabel(turn({ turn: { kind: 'pick', number: 4 } }), 'radiant')).toBe('Pick 4/10 · Dire');
    expect(
      captainsTurnLabel(turn({ mode: 'captains-draft', turn: { kind: 'ban', number: 2 }, activeTeam: 'radiant' })),
    ).toBe('Ban 2/6 · Radiant');
    expect(captainsTurnLabel(turn({ turn: { kind: 'assign', number: null } }))).toBe('Heroes to players');
    expect(captainsTurnLabel(turn({ turn: { kind: 'waiting', number: null } }))).toBeUndefined();
  });
});

describe('suggestions before the first pick', () => {
  const heroes: Hero[] = [3, 4, 5].map((id) => ({
    id,
    localized_name: `Hero ${id}`,
    primary_attr: 'str',
    attack_type: 'Melee',
    roles: ['Carry'],
  }));
  const data: DraftData = {
    source: 'STRATZ',
    fetchedAt: new Date().toISOString(),
    rawPairs: true,
    positions: [
      { heroId: 3, position: 'POSITION_1', week: 1, matchCount: 5000, winCount: 2400 },
      { heroId: 4, position: 'POSITION_1', week: 1, matchCount: 5000, winCount: 2800 },
      { heroId: 5, position: 'POSITION_5', week: 1, matchCount: 5000, winCount: 2600 },
    ],
    matchups: [],
  };

  it('ranks by position win rate in a captains draft and stays empty otherwise', () => {
    expect(scorePositions(heroes, data, [], [])[1]).toEqual([]);
    const open = scorePositions(heroes, data, [], [], [], 50, [], true);
    expect(open[1].map((row) => row.hero.id)).toEqual([4, 3]);
    expect(open[5].map((row) => row.hero.id)).toEqual([5]);
    expect(open[1][0]).toMatchObject({ counter: 0, synergy: 0, coverage: 0, expected: 0 });
    expect(open[1][0].score).toBe(open[1][0].winRateScore);
  });

  it('never suggests a banned or taken hero', () => {
    const open = scorePositions(heroes, data, [], [], [4], 50, [5], true);
    expect(open[1].map((row) => row.hero.id)).toEqual([3]);
    expect(open[5]).toEqual([]);
  });

  it('switches to pair evidence once a pick counts', () => {
    // Hero 1 picked by the enemy, with no pairs known: nothing is invented.
    expect(scorePositions(heroes, data, [], [1], [], 50, [1], true)[1]).toEqual([]);
  });
});
