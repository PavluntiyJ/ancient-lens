// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MatchToolbar } from '../src/ui/match/MatchToolbar';

afterEach(cleanup);

describe('MatchToolbar (#250)', () => {
  it('hides profile count and period selector when no match is connected', () => {
    render(
      <MatchToolbar
        online={false}
        suspended={false}
        lingering={false}
        connected={false}
        mode={undefined}
        match=""
        anonymousDraft={false}
        loaded={0}
        total={0}
        privateProfiles={0}
        updating={false}
        days={14}
        setDays={vi.fn()}
        onRelease={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    expect(screen.getByText('Waiting for a match')).toBeTruthy();
    expect(screen.queryByText(/0\/0 loaded/)).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Statistics period' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Refresh match statistics' })).toBeNull();
  });

  it('shows profile count, period selector, and refresh when a match is connected', () => {
    render(
      <MatchToolbar
        online={true}
        suspended={false}
        lingering={false}
        connected={true}
        mode="spectator"
        phase="DOTA_GAMERULES_STATE_GAME_IN_PROGRESS"
        match="8123456789"
        anonymousDraft={false}
        loaded={5}
        total={10}
        privateProfiles={1}
        updating={false}
        days={14}
        setDays={vi.fn()}
        onRelease={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    expect(screen.getByText('Match in progress')).toBeTruthy();
    expect(screen.getByText('#8123456789')).toBeTruthy();
    expect(screen.getByText(/Profiles · 5\/10 loaded · 1 private/)).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Statistics period' })).toBeTruthy();
    expect(screen.getByText('SPECTATOR')).toBeTruthy();
  });
});
