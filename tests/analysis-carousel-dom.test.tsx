// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AnalysisCarousel } from '../src/ui/DraftPanels';
import { analysisPages } from '../src/ui/match/analysisPages';
import { laneSummary } from '../src/shared/lane-summary';

afterEach(cleanup);

describe('AnalysisCarousel panel selector (#252)', () => {
  const buildPages = (selfTeam?: 'radiant' | 'dire') =>
    analysisPages({
      match: '123',
      selfTeam,
      ownSide: selfTeam ?? 'radiant',
      otherSide: selfTeam === 'dire' ? 'radiant' : 'dire',
      heroes: [],
      draftSlots: { radiant: [], dire: [] },
      draftBusy: false,
      draftError: '',
      connected: false,
      counters: { radiant: [], dire: [] },
      meta: { 1: [], 2: [], 3: [], 4: [], 5: [] },
      lanes: laneSummary([], [], undefined, 50),
      adviceMessage: 'Waiting for match data',
      pickCount: 0,
      liveHovers: [],
      lane: 0,
      synergyWeight: 50,
      minWinRate: { enabled: false, value: 50 },
    });

  it('shows short visible labels and keeps full accessible names for all seven spectator panels', () => {
    const pages = buildPages(undefined);
    render(
      <AnalysisCarousel
        label="Right panel"
        pages={pages}
        initial={2}
        panel="right"
        active={true}
        lane={0}
        setLane={vi.fn()}
      />,
    );

    const tabs = [...document.querySelectorAll('.lane-dots button')];
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Matchups',
      'Lanes',
      'Rad picks',
      'Dire picks',
      'Meta',
      'vs Dire',
      'vs Rad',
    ]);
    expect(tabs.map((tab) => tab.getAttribute('aria-label'))).toEqual([
      'Right panel: Hero matchups',
      'Right panel: Lanes',
      'Right panel: Picks for Radiant',
      'Right panel: Picks for Dire',
      'Right panel: Meta',
      'Right panel: Counter picks against Dire',
      'Right panel: Counter picks against Radiant',
    ]);
    expect(tabs[2]!.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Right panel: Lanes' }));
    expect(tabs[1]!.getAttribute('aria-pressed')).toBe('true');
    expect(tabs[2]!.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Right panel: previous panel' }));
    expect(tabs[0]!.getAttribute('aria-pressed')).toBe('true');
  });

  it('uses Your picks and Counters in player mode', () => {
    const pages = buildPages('dire');
    render(
      <AnalysisCarousel
        label="Left panel"
        pages={pages}
        initial={0}
        panel="left"
        active={true}
        lane={0}
        setLane={vi.fn()}
      />,
    );

    const tabs = [...document.querySelectorAll('.lane-dots button')];
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Matchups',
      'Lanes',
      'Your picks',
      'Rad picks',
      'Meta',
      'Counters',
    ]);
    expect(tabs.map((tab) => tab.getAttribute('aria-label'))).toEqual([
      'Left panel: Hero matchups',
      'Left panel: Lanes',
      'Left panel: Picks for your team',
      'Left panel: Picks for Radiant',
      'Left panel: Meta',
      'Left panel: Counter picks against Radiant',
    ]);
  });
});
