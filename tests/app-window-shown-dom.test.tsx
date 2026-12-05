// @vitest-environment happy-dom
import { bridge, resetBridge } from './dom/bridge';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/ui/App';

let shownHandler: (() => void) | undefined;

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
  shownHandler = undefined;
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
  bridge.onWindowShown.mockImplementation((handler: () => void) => {
    shownHandler = handler;
    return () => {
      shownHandler = undefined;
    };
  });
});

afterEach(() => {
  cleanup();
  resetBridge();
  vi.unstubAllGlobals();
});

it('returns to Match and draft from every match-window section on window:shown', async () => {
  render(<App />);
  await waitFor(() => expect(screen.queryByText('Opening workspace…')).toBeNull());
  expect(shownHandler).toBeTypeOf('function');

  const homeButton = () => screen.getByRole('button', { name: 'Match and draft' });
  const assertOnHome = () => expect(homeButton().getAttribute('aria-current')).toBe('page');

  assertOnHome();

  const sections: Array<{ name: string; open: () => Promise<void> }> = [
    {
      name: 'items',
      open: async () => {
        const btn = screen.getByRole('button', { name: 'Item build' });
        fireEvent.click(btn);
        await waitFor(() => expect(btn.getAttribute('aria-current')).toBe('page'));
      },
    },
    {
      name: 'notes',
      open: async () => {
        const btn = screen.getByRole('button', { name: 'Notes' });
        fireEvent.click(btn);
        await waitFor(() => expect(btn.getAttribute('aria-current')).toBe('page'));
      },
    },
    {
      name: 'settings',
      open: async () => {
        const btn = screen.getByRole('button', { name: 'Settings' });
        fireEvent.click(btn);
        await waitFor(() => expect(btn.getAttribute('aria-current')).toBe('page'));
      },
    },
    {
      name: 'live',
      open: async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
        const diagBtn = await screen.findByRole('button', { name: 'Open GSI diagnostics' });
        fireEvent.click(diagBtn);
        await waitFor(() => expect(screen.getByRole('heading', { name: 'GSI diagnostics' })).toBeTruthy());
      },
    },
    {
      name: 'draft',
      open: async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Manual draft' }));
        await waitFor(() => expect(homeButton().getAttribute('aria-current')).toBeNull());
      },
    },
    {
      name: 'roster',
      open: async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Add players manually' }));
        await waitFor(() => expect(homeButton().getAttribute('aria-current')).toBeNull());
      },
    },
  ];

  for (const section of sections) {
    await section.open();
    expect(homeButton().getAttribute('aria-current'), section.name).toBeNull();
    act(() => {
      shownHandler!();
    });
    await waitFor(() => assertOnHome());
  }
});
