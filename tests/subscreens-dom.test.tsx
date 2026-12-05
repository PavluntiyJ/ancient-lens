// @vitest-environment happy-dom
import { bridge, resetBridge } from './dom/bridge';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/ui/App';
import { Diagnostics } from '../src/ui/Diagnostics';
import { ShortcutsProvider } from '../src/ui/shortcut-context';
import { defaultShortcuts } from '../src/shared/shortcuts';

beforeEach(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  }
  bridge.getState.mockResolvedValue({
    accountId: '123',
    notes: [],
    mmr: [],
    nativeRosterReader: 'on',
  });
  bridge.getInfo.mockResolvedValue({
    version: '0.9.0',
    platform: 'win32',
    overlay: false,
    shortcut: true,
    readerPrompt: false,
  });
  bridge.getLive.mockResolvedValue({ status: 'waiting', receivedAt: null });
  bridge.getProvider.mockResolvedValue({
    source: 'STRATZ',
    hasToken: false,
    persistent: false,
    automatic: true,
    connectable: true,
    serviceConfigured: true,
  });
  bridge.getRelease.mockResolvedValue({ current: '0.9.0', latest: null });
  bridge.getHeroes.mockResolvedValue([]);
  bridge.getHistory.mockResolvedValue(null);
  bridge.getSteamSetup.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  resetBridge();
  vi.unstubAllGlobals();
});

describe('sub-screens (#248)', () => {
  it('shows the bound overlay shortcut in Diagnostics and reports when none is bound', () => {
    const { rerender } = render(
      <ShortcutsProvider value={{ ...defaultShortcuts, global: 'Ctrl+Alt+KeyM' }}>
        <Diagnostics
          live={{ status: 'waiting', receivedAt: null }}
          connected={false}
          info={{ version: '0.9.0', platform: 'win32', wayland: false, shortcut: true, dataPath: '', gsiPort: 1 }}
          setup={() => {}}
          back={() => {}}
        />
      </ShortcutsProvider>,
    );
    expect(screen.getByLabelText('Ctrl + Alt + M')).toBeTruthy();
    expect(screen.queryByText(/Alt \+ Num 5/)).toBeNull();

    rerender(
      <ShortcutsProvider value={{ ...defaultShortcuts, global: '' }}>
        <Diagnostics
          live={{ status: 'waiting', receivedAt: null }}
          connected={false}
          info={{ version: '0.9.0', platform: 'win32', wayland: false, shortcut: false, dataPath: '', gsiPort: 1 }}
          setup={() => {}}
          back={() => {}}
        />
      </ShortcutsProvider>,
    );
    expect(screen.getByText(/No overlay shortcut is bound/)).toBeTruthy();
    expect(screen.queryByLabelText(/Num 5|Ctrl \+ Alt \+ M/)).toBeNull();
  });

  it('shows plain headings and working back links on Manual draft, Manual roster, and GSI diagnostics', async () => {
    render(<App />);
    await waitFor(() => expect(screen.queryByText('Opening workspace…')).toBeNull());

    const homeButton = () => screen.getByRole('button', { name: 'Match and draft' });
    const settingsButton = () => screen.getByRole('button', { name: 'Settings' });

    fireEvent.click(screen.getByRole('button', { name: 'Manual draft' }));
    expect(screen.getByRole('heading', { name: 'Manual draft' })).toBeTruthy();
    expect(homeButton().className).toContain('active');
    fireEvent.click(screen.getByRole('button', { name: 'Back to Match and draft' }));
    await waitFor(() => expect(homeButton().getAttribute('aria-current')).toBe('page'));

    fireEvent.click(screen.getByRole('button', { name: 'Add players manually' }));
    expect(screen.getByRole('heading', { name: 'Manual roster' })).toBeTruthy();
    expect(homeButton().className).toContain('active');
    fireEvent.click(screen.getByRole('button', { name: 'Back to Match and draft' }));
    await waitFor(() => expect(homeButton().getAttribute('aria-current')).toBe('page'));

    fireEvent.click(settingsButton());
    const diagBtn = await screen.findByRole('button', { name: 'Open GSI diagnostics' });
    fireEvent.click(diagBtn);
    expect(await screen.findByRole('heading', { name: 'GSI diagnostics' })).toBeTruthy();
    expect(settingsButton().className).toContain('active');
    fireEvent.click(screen.getByRole('button', { name: 'Back to Settings' }));
    await waitFor(() => expect(settingsButton().getAttribute('aria-current')).toBe('page'));
  });
});
