// @vitest-environment happy-dom
import { bridge, resetBridge } from './dom/bridge';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Hero } from '../src/shared/domain';
import { scorePositions, type DraftData } from '../src/shared/draft';
import { draftPickIds } from '../src/ui/match/draftPicks';
import { useDraftAdvice } from '../src/ui/match/useDraftAdvice';
import { DraftSuggestions } from '../src/ui/DraftPanels';
import { MatchStatisticsSettings } from '../src/ui/settings/MatchStatistics';
import { useHeroBias } from '../src/ui/preferences';
import { applyHeroBias, type HeroBias } from '../src/shared/hero-bias';

vi.mock('../src/ui/Portrait', () => ({ Portrait: () => <span className="portrait" /> }));

const hero = (id: number, name = `Hero ${id}`): Hero => ({
  id,
  name: `npc_dota_hero_${id}`,
  localized_name: name,
  primary_attr: 'str',
  attack_type: 'Melee',
  roles: ['Carry'],
});
const heroes = [hero(1, 'Axe'), hero(2, 'Bane'), hero(3, 'Lion'), hero(4, 'Mars'), hero(5, 'Nova')];
const key = 'ancient-hero-bias';

beforeEach(() => {
  localStorage.clear();
  bridge.getHeroes.mockResolvedValue(heroes);
});
afterEach(() => {
  cleanup();
  resetBridge();
  localStorage.clear();
});

const stored = () => JSON.parse(localStorage.getItem(key) ?? 'null');
const group = (name: string) => screen.getByRole('group', { name });
const renderSettings = async (suggestions?: boolean) => {
  render(<MatchStatisticsSettings suggestions={suggestions} />);
  await waitFor(() => expect(within(group('Prefer heroes')).getByRole('combobox')).toHaveProperty('disabled', false));
};

it('starts Off with empty lists and saves the strength', async () => {
  await renderSettings();
  const strengths = group('Hero bias');
  expect(within(strengths).getByRole('button', { name: 'Off' }).getAttribute('aria-pressed')).toBe('true');
  expect(within(group('Prefer heroes')).getByText('No heroes')).toBeTruthy();
  fireEvent.click(within(strengths).getByRole('button', { name: 'Strong' }));
  expect(stored()).toEqual({ strength: 'strong', prefer: [], avoid: [] });
  expect(within(strengths).getByRole('button', { name: 'Strong' }).getAttribute('aria-pressed')).toBe('true');
  expect(within(strengths).getByRole('button', { name: 'Off' }).getAttribute('aria-pressed')).toBe('false');
});

it('adds and removes heroes, and a hero is never in both lists', async () => {
  await renderSettings();
  const prefer = () => within(group('Prefer heroes'));
  const avoid = () => within(group('Avoid heroes'));
  fireEvent.change(prefer().getByLabelText('Add hero to Prefer'), { target: { value: '4' } });
  fireEvent.change(prefer().getByLabelText('Add hero to Prefer'), { target: { value: '1' } });
  expect(stored()).toEqual({ strength: 'off', prefer: [4, 1], avoid: [] });
  expect(prefer().getByRole('button', { name: 'Remove Mars from Prefer' })).toBeTruthy();
  // Adding to Avoid moves the hero out of Prefer.
  fireEvent.change(avoid().getByLabelText('Add hero to Avoid'), { target: { value: '4' } });
  expect(stored()).toEqual({ strength: 'off', prefer: [1], avoid: [4] });
  expect(prefer().queryByRole('button', { name: 'Remove Mars from Prefer' })).toBeNull();
  expect(avoid().getByRole('button', { name: 'Remove Mars from Avoid' })).toBeTruthy();
  // A hero already in the list is not offered again.
  expect(within(avoid().getByLabelText('Add hero to Avoid')).queryByRole('option', { name: 'Mars' })).toBeNull();
  fireEvent.change(prefer().getByLabelText('Add hero to Prefer'), { target: { value: '4' } });
  expect(stored()).toEqual({ strength: 'off', prefer: [1, 4], avoid: [] });
  fireEvent.click(prefer().getByRole('button', { name: 'Remove Axe from Prefer' }));
  expect(stored()).toEqual({ strength: 'off', prefer: [4], avoid: [] });
});

it('reads a damaged saved value as Off with empty lists', async () => {
  localStorage.setItem(key, '{"strength":"loud","prefer":[1,1],"avoid":[1,2]}');
  const { result } = renderHook(() => useHeroBias());
  expect(result.current).toEqual({ strength: 'off', prefer: [1], avoid: [2] });
  act(() => localStorage.setItem(key, 'not json'));
  act(() => void window.dispatchEvent(new Event('stats-preferences')));
  expect(result.current).toEqual({ strength: 'off', prefer: [], avoid: [] });
  // The same text gives the same object, which keeps the snapshot stable.
  const again = renderHook(() => useHeroBias());
  expect(again.result.current).toBe(result.current);
});

it('is unavailable without the statistics service', async () => {
  render(<MatchStatisticsSettings suggestions={false} />);
  expect(within(group('Hero bias')).getByRole('button', { name: 'Light' })).toHaveProperty('disabled', true);
  expect(screen.getByText(/Unavailable: pick suggestions need STRATZ/)).toBeTruthy();
});

const data: DraftData = {
  source: 'STRATZ',
  fetchedAt: '',
  rawPairs: true,
  positions: [3, 4, 5].map((heroId) => ({ heroId, position: 'POSITION_5', week: 1, matchCount: 1000, winCount: 500 })),
  matchups: [1, 2].map((heroId) => ({
    heroId,
    with: [],
    vs: [3, 4, 5].map((heroId2) => ({
      heroId1: heroId,
      heroId2,
      matchCount: 1000,
      winCount: 500,
      synergy: -(6 - heroId2),
    })),
  })),
};
const picks = draftPickIds(
  [
    { team: 'radiant', heroId: 1 },
    { team: 'dire', heroId: 2 },
  ] as never,
  [],
  [],
  heroes,
);
const heroBias: HeroBias = { strength: 'strong', prefer: [], avoid: [3] };
const first = (rows?: ReturnType<typeof scorePositions>) => rows?.[5].map((row) => row.hero.id);

it('moves only the own team suggestions when the own team is known, both sides when it is not', () => {
  const advice = (ownTeam?: 'radiant' | 'dire', bias?: HeroBias) =>
    renderHook(() => useDraftAdvice({ draftData: data, heroes, picks, synergyWeight: 50, heroBias: bias, ownTeam }))
      .result.current;
  expect(first(advice('radiant').recommendations?.radiant)).toEqual([3, 4, 5]);
  expect(first(advice('radiant', heroBias).recommendations?.radiant)).toEqual([4, 3, 5]);
  expect(first(advice('radiant', heroBias).recommendations?.dire)).toEqual([3, 4, 5]);
  expect(first(advice('dire', heroBias).recommendations?.radiant)).toEqual([3, 4, 5]);
  expect(first(advice('dire', heroBias).recommendations?.dire)).toEqual([4, 3, 5]);
  expect(first(advice(undefined, heroBias).recommendations?.radiant)).toEqual([4, 3, 5]);
  expect(first(advice(undefined, heroBias).recommendations?.dire)).toEqual([4, 3, 5]);
  // Counter and meta picks do not see the preference.
  expect(advice('radiant', heroBias).counters).toEqual(advice('radiant').counters);
  expect(advice('radiant', heroBias).meta).toEqual(advice('radiant').meta);
});

it('marks a biased suggestion without changing its advantage number', () => {
  const rows = applyHeroBias(scorePositions(heroes, data, [], [2]), { strength: 'strong', prefer: [4], avoid: [3] });
  const html = renderToStaticMarkup(
    <DraftSuggestions rows={rows} lane={0} context="m" weight={50} busy={false} error="" picked={2} partial={false} />,
  );
  // Mars is preferred and now leads; its tile still shows its own +2.00.
  expect(html.indexOf('data-hero-id="4"')).toBeLessThan(html.indexOf('data-hero-id="3"'));
  expect(html).toMatch(/<i class="bias-mark prefer" title="Preferred"/);
  expect(html).toMatch(/<i class="bias-mark avoid" title="Avoided"/);
  expect(html).toContain('Mars · Preferred · Advantage +2');
  expect(html).toContain('Lion · Avoided · Advantage +3');
  const plain = renderToStaticMarkup(
    <DraftSuggestions
      rows={scorePositions(heroes, data, [], [2])}
      lane={0}
      context="m"
      weight={50}
      busy={false}
      error=""
      picked={2}
      partial={false}
    />,
  );
  expect(plain).not.toContain('bias-mark');
});
