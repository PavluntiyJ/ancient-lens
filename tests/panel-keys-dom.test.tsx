// @vitest-environment happy-dom
import { bridge, resetBridge } from './dom/bridge';
import { afterEach, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { usePanelKeys } from '../src/ui/WindowFrame';
import { defaultShortcuts, matchesShortcut, type Shortcuts } from '../src/shared/shortcuts';

afterEach(() => {
  cleanup();
  resetBridge();
});

function Probe({ shortcuts }: { shortcuts: Shortcuts }) {
  usePanelKeys(shortcuts);
  return null;
}

it('replays a globally bound panel key as the press the panels listen for', () => {
  let press: ((name: string) => void) | undefined;
  bridge.onPanelKey.mockImplementation((handler: (name: string) => void) => {
    press = handler;
    return () => {
      press = undefined;
    };
  });
  const seen: string[] = [];
  const listener = (event: KeyboardEvent) => {
    for (const name of ['leftNext', 'rightPrevious'] as const)
      if (matchesShortcut(event, shortcuts[name])) seen.push(name);
  };
  window.addEventListener('keydown', listener);
  const shortcuts = { ...defaultShortcuts, rightPrevious: 'Ctrl+Shift+KeyQ' };
  const { rerender, unmount } = render(<Probe shortcuts={defaultShortcuts} />);
  press?.('leftNext');
  // A rebinding applies to the next press without subscribing again.
  rerender(<Probe shortcuts={shortcuts} />);
  press?.('rightPrevious');
  // An unknown name replays nothing.
  press?.('global-typo');
  expect(seen).toEqual(['leftNext', 'rightPrevious']);
  expect(bridge.onPanelKey).toHaveBeenCalledTimes(1);
  unmount();
  expect(press).toBeUndefined();
  window.removeEventListener('keydown', listener);
});
