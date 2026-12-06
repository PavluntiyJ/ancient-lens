import { useCallback, useMemo } from 'react';
import type { Hero } from '../../shared/domain';
import { counterPicks } from '../../shared/counter-picks';
import { scorePositions, type DraftData } from '../../shared/draft';
import { applyHeroBias, type HeroBias } from '../../shared/hero-bias';
import { metaPicks } from '../../shared/meta-picks';
import type { DraftPickIds } from './draftPicks';

const list = (ids: string) => (ids ? ids.split(',').map(Number) : []);

/**
 * Pick suggestions for both sides, counter picks against each side and meta picks, scored
 * locally from the same draft data: switching panels or sides never refetches.
 */
export function useDraftAdvice({
  draftData,
  heroes,
  picks: { banIds, confirmedIds, radiantIds, direIds, pickedIds },
  synergyWeight,
  heroBias,
  ownTeam,
  open = false,
}: {
  draftData?: DraftData;
  heroes: Hero[];
  picks: DraftPickIds;
  synergyWeight: number;
  /** Prefer and Avoid lists of the user (Settings → Hero bias). */
  heroBias?: HeroBias;
  /** The user's own side, once known. Without it (a spectator, or a roster that does not
   * name the user yet) the preferences cannot tell whose picks they are about. */
  ownTeam?: 'radiant' | 'dire';
  /** A captains draft: suggest from win rates before the first pick (see `scorePositions`). */
  open?: boolean;
}) {
  const idsOf = useCallback(
    (team: 'radiant' | 'dire') => {
      const list = team === 'radiant' ? radiantIds : direIds;
      return list ? list.split(',').map(Number) : [];
    },
    [radiantIds, direIds],
  );
  // Both sides are scored locally from the same draft data; switching panels never refetches.
  const recommendations = useMemo(() => {
    if (!draftData || (!pickedIds && !open)) return undefined;
    const confirmed = list(confirmedIds);
    const bans = list(banIds);
    const score = (team: 'radiant' | 'dire') => {
      const rows = scorePositions(
        heroes,
        draftData,
        idsOf(team),
        idsOf(team === 'radiant' ? 'dire' : 'radiant'),
        bans,
        synergyWeight,
        confirmed,
        open,
      );
      // The preferences are about what the user plays: only their own side's picks move.
      return heroBias && (!ownTeam || ownTeam === team) ? applyHeroBias(rows, heroBias) : rows;
    };
    return { radiant: score('radiant'), dire: score('dire') };
  }, [draftData, heroes, idsOf, pickedIds, confirmedIds, banIds, synergyWeight, heroBias, ownTeam, open]);
  // Counters against a side's heroes, for the other side to pick.
  const counters = useMemo(() => {
    const confirmed = list(confirmedIds);
    const bans = list(banIds);
    return {
      radiant: counterPicks(heroes, draftData, idsOf('radiant'), confirmed, bans),
      dire: counterPicks(heroes, draftData, idsOf('dire'), confirmed, bans),
    };
  }, [heroes, draftData, idsOf, confirmedIds, banIds]);
  const meta = useMemo(
    () => metaPicks(heroes, draftData, list(confirmedIds), list(banIds)),
    [heroes, draftData, confirmedIds, banIds],
  );
  return { recommendations, counters, meta };
}
