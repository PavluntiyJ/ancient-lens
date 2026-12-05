// @vitest-environment happy-dom
import { bridge, resetBridge } from './dom/bridge';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Settings } from '../src/ui/settings/Settings';

beforeEach(() => {
  bridge.getProvider.mockResolvedValue({
    source: 'OpenDota',
    hasToken: false,
    persistent: false,
    automatic: true,
    connectable: true,
    serviceConfigured: false,
  });
});

afterEach(() => {
  cleanup();
  resetBridge();
  vi.restoreAllMocks();
});

describe('Settings status strip (#251)', () => {
  it('jumps to each connection section when clicked', async () => {
    const scrolled: string[] = [];
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: HTMLElement) {
      scrolled.push(this.id);
    });

    render(
      <Settings
        info={{
          version: '0.9.0',
          platform: 'win32',
          wayland: false,
          shortcut: true,
          dataPath: '/data',
          logPath: '/logs',
          gsiPort: 32123,
        }}
        local={{ accountId: '', notes: [], mmr: [], nativeRosterReader: 'off' }}
        update={vi.fn()}
        live={{ status: 'waiting', receivedAt: null }}
        connected={false}
        providerRevision={0}
        providerChanged={vi.fn()}
        steamChanged={vi.fn()}
        openDiagnostics={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByRole('button', { name: /STRATZ:/ })).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: /Dota 2 \(GSI\):/ }));
    fireEvent.click(screen.getByRole('button', { name: /STRATZ:/ }));
    fireEvent.click(screen.getByRole('button', { name: /Memory reading:/ }));

    expect(scrolled).toEqual(['settings-game', 'settings-provider', 'settings-reader']);
  });
});
