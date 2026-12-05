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

const hero = (id: number, name: string, attr = 'str'): Hero => ({
  id,
  name: `npc_dota_hero_${id}`,
  localized_name: name,
  primary_attr: attr,
  attack_type: 'Melee',
  roles: ['Carry'],
});
const heroes = [
  hero(1, 'Axe'),
  hero(2, 'Bane', 'int'),
  hero(3, 'Lion', 'int'),
  hero(4, 'Mars'),
  hero(5, 'Nova', 'all'),
  hero(6, 'Riki', 'agi'),
];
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
const entry = (id: number, side = 'prefer', strength = 'medium') => ({ id, side, strength });
const renderSettings = async (suggestions?: boolean) => {
  render(<MatchStatisticsSettings suggestions={suggestions} />);
  const input = screen.getByRole('combobox', { name: 'Add a hero' });
  await waitFor(() => expect(input).toHaveProperty('disabled', suggestions === false));
  if (suggestions !== false) await waitFor(() => expect(input).toHaveProperty('disabled', false));
  return input as HTMLInputElement;
};
const grid = () => within(screen.getByRole('listbox', { name: 'Heroes' }));
const optionNames = () =>
  (screen.queryByRole('listbox') ? grid().queryAllByRole('option') : []).map((option) => option.getAttribute('title'));
const rowNames = () =>
  [...screen.getByRole('list', { name: 'Heroes with a bias' }).querySelectorAll(':scope > li[aria-label]')].map((row) =>
    row.getAttribute('aria-label'),
  );
const row = (name: string) => within(screen.getByRole('group', { name }));

it('starts off with no heroes and saves the switch', async () => {
  await renderSettings();
  const toggle = screen.getByRole('checkbox', { name: 'Hero bias' }) as HTMLInputElement;
  expect(toggle.checked).toBe(false);
  expect(screen.getByText('No heroes yet')).toBeTruthy();
  fireEvent.click(toggle);
  expect(stored()).toEqual({ enabled: true, heroes: [] });
  expect(toggle.checked).toBe(true);
  fireEvent.click(toggle);
  expect(stored()).toEqual({ enabled: false, heroes: [] });
});

it('opens a grid of portraits grouped by attribute when the field gets focus', async () => {
  const input = await renderSettings();
  expect(input.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('listbox')).toBeNull();
  fireEvent.focus(input);
  expect(input.getAttribute('aria-expanded')).toBe('true');
  const groups = screen.getAllByRole('group').filter((item) => item.closest('[role="listbox"]'));
  expect(
    groups.map((item) => [
      item.getAttribute('aria-labelledby') && within(item).getByRole('heading').textContent,
      [...item.querySelectorAll('[role="option"]')].map((o) => o.getAttribute('title')),
    ]),
  ).toEqual([
    ['Strength', ['Axe', 'Mars']],
    ['Agility', ['Riki']],
    ['Intelligence', ['Bane', 'Lion']],
    ['Universal', ['Nova']],
  ]);
  // Clicking the field opens it again after Escape.
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(input.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(input);
  expect(input.getAttribute('aria-expanded')).toBe('true');
  // Leaving the field closes the grid.
  fireEvent.blur(input);
  expect(input.getAttribute('aria-expanded')).toBe('false');
});

it('filters the grid as you type, names that start with the text first', async () => {
  const input = await renderSettings();
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'N' } });
  expect(optionNames()).toEqual(['Nova', 'Bane', 'Lion']);
  expect(within(screen.getByRole('listbox')).getAllByRole('heading')).toHaveLength(1);
  fireEvent.change(input, { target: { value: '  ax ' } });
  expect(optionNames()).toEqual(['Axe']);
  fireEvent.change(input, { target: { value: 'zzz' } });
  expect(optionNames()).toEqual([]);
  expect(screen.getByText('No hero matches')).toBeTruthy();
});

it('adds with Enter and the arrow keys, and stays open for the next hero', async () => {
  const input = await renderSettings();
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'n' } });
  // The first match is highlighted.
  expect(input.getAttribute('aria-activedescendant')).toBe(grid().getAllByRole('option')[0]!.id);
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(stored()).toEqual({ enabled: false, heroes: [entry(5)] });
  expect(input.value).toBe('');
  expect(input.getAttribute('aria-expanded')).toBe('true');
  // Nova is listed now: shown dimmed, skipped by the arrows, and not added again.
  const nova = grid().getByRole('option', { name: 'Nova (already listed)' });
  expect(nova.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(nova);
  expect(stored().heroes).toEqual([entry(5)]);
  fireEvent.change(input, { target: { value: 'n' } });
  expect(optionNames()).toEqual(['Nova', 'Bane', 'Lion']);
  expect(
    grid()
      .getAllByRole('option', { selected: true })
      .map((o) => o.getAttribute('title')),
  ).toEqual(['Bane']);
  fireEvent.keyDown(input, { key: 'ArrowRight' });
  expect(
    grid()
      .getAllByRole('option', { selected: true })
      .map((o) => o.getAttribute('title')),
  ).toEqual(['Lion']);
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(stored().heroes).toEqual([entry(5), entry(3)]);
  // With the field empty again, Down moves a row, here to the last hero that can be added (Bane);
  // after an add the highlight returns to the first one, and Up stays there.
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(stored().heroes.map((item: { id: number }) => item.id)).toEqual([5, 3, 2]);
  fireEvent.keyDown(input, { key: 'ArrowUp' });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(stored().heroes.map((item: { id: number }) => item.id)).toEqual([5, 3, 2, 1]);
});

it('adds a hero by clicking its portrait, as Prefer and Medium', async () => {
  const input = await renderSettings();
  fireEvent.focus(input);
  fireEvent.click(grid().getByRole('option', { name: 'Mars' }));
  expect(stored().heroes).toEqual([entry(4)]);
  expect(row('Mars').getByRole('button', { name: 'Prefer' }).getAttribute('aria-pressed')).toBe('true');
  expect(row('Mars').getByRole('button', { name: 'Medium' }).getAttribute('aria-pressed')).toBe('true');
  expect(input.getAttribute('aria-expanded')).toBe('true');
});

it('changes the side and the strength of each hero on its own, and removes it', async () => {
  localStorage.setItem(
    key,
    JSON.stringify({ enabled: true, heroes: [entry(1, 'prefer', 'light'), entry(4, 'prefer', 'light')] }),
  );
  await renderSettings();
  fireEvent.click(row('Axe').getByRole('button', { name: 'Strong' }));
  expect(stored().heroes).toEqual([entry(1, 'prefer', 'strong'), entry(4, 'prefer', 'light')]);
  fireEvent.click(row('Mars').getByRole('button', { name: 'Avoid' }));
  expect(stored().heroes).toEqual([entry(1, 'prefer', 'strong'), entry(4, 'avoid', 'light')]);
  expect(row('Mars').getByRole('button', { name: 'Avoid' }).getAttribute('aria-pressed')).toBe('true');
  expect(row('Axe').getByRole('button', { name: 'Prefer' }).getAttribute('aria-pressed')).toBe('true');
  expect(row('Axe').getByRole('button', { name: 'Strong' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(row('Axe').getByRole('button', { name: 'Remove Axe' }));
  expect(stored()).toEqual({ enabled: true, heroes: [entry(4, 'avoid', 'light')] });
  expect(rowNames()).toEqual(['Mars']);
  fireEvent.click(row('Mars').getByRole('button', { name: 'Remove Mars' }));
  expect(screen.getByText('No heroes yet')).toBeTruthy();
});

it('lists Prefer before Avoid, then Strong to Light, then by name', async () => {
  localStorage.setItem(
    key,
    JSON.stringify({
      enabled: true,
      heroes: [
        entry(3, 'avoid', 'strong'),
        entry(4, 'prefer', 'light'),
        entry(1, 'prefer', 'strong'),
        entry(2, 'prefer', 'light'),
      ],
    }),
  );
  await renderSettings();
  expect(rowNames()).toEqual(['Axe', 'Bane', 'Mars', 'Lion']);
});

it('reads the first stored shape and damaged values', () => {
  localStorage.setItem(key, '{"strength":"strong","prefer":[1,1],"avoid":[1,2]}');
  const { result } = renderHook(() => useHeroBias());
  expect(result.current).toEqual({
    enabled: true,
    heroes: [entry(1, 'prefer', 'strong'), entry(2, 'avoid', 'strong')],
  });
  act(() => localStorage.setItem(key, 'not json'));
  act(() => void window.dispatchEvent(new Event('stats-preferences')));
  expect(result.current).toEqual({ enabled: false, heroes: [] });
  // The same text gives the same object, which keeps the snapshot stable.
  const again = renderHook(() => useHeroBias());
  expect(again.result.current).toBe(result.current);
});

it('is unavailable without the statistics service', async () => {
  const input = await renderSettings(false);
  expect(input.disabled).toBe(true);
  expect(screen.getByRole('checkbox', { name: 'Hero bias' })).toHaveProperty('disabled', true);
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
const heroBias: HeroBias = { enabled: true, heroes: [{ id: 3, side: 'avoid', strength: 'strong' }] };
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
  // Switched off, the list changes nothing.
  expect(first(advice(undefined, { ...heroBias, enabled: false }).recommendations?.radiant)).toEqual([3, 4, 5]);
  // Counter and meta picks do not see the preference.
  expect(advice('radiant', heroBias).counters).toEqual(advice('radiant').counters);
  expect(advice('radiant', heroBias).meta).toEqual(advice('radiant').meta);
});

it('marks a biased suggestion without changing its advantage number', () => {
  const rows = applyHeroBias(scorePositions(heroes, data, [], [2]), {
    enabled: true,
    heroes: [
      { id: 4, side: 'prefer', strength: 'strong' },
      { id: 3, side: 'avoid', strength: 'medium' },
    ],
  });
  const html = renderToStaticMarkup(
    <DraftSuggestions rows={rows} lane={0} context="m" weight={50} busy={false} error="" picked={2} partial={false} />,
  );
  // Mars is preferred and now leads; its tile still shows its own +2.00.
  expect(html.indexOf('data-hero-id="4"')).toBeLessThan(html.indexOf('data-hero-id="3"'));
  expect(html).toMatch(/<i class="bias-mark prefer" title="Preferred · Strong"/);
  expect(html).toMatch(/<i class="bias-mark avoid" title="Avoided · Medium"/);
  expect(html).toContain('Mars · Preferred · Strong · Advantage +2');
  expect(html).toContain('Lion · Avoided · Medium · Advantage +3');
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
