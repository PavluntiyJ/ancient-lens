import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ShortcutSettings } from '../src/ui/settings/ShortcutSettings';
import { UpdateSettings } from '../src/ui/settings/UpdateSettings';
import { WindowSettings } from '../src/ui/settings/WindowSettings';
import { typingTarget } from '../src/ui/WindowFrame';
import type { AppInfo, LocalState } from '../src/shared/domain';

vi.mock('../src/ui/App', () => ({
  api: {
    setCloseToTray: () => Promise.resolve(),
    setAutoHide: () => Promise.resolve(),
    setKeysOverGame: () => Promise.resolve(),
  },
  errorMessage: String,
}));

const local: LocalState = {
  accountId: '',
  notes: [],
  mmr: [],
  shortcuts: {
    global: 'Alt+Numpad5',
    profile: 'Ctrl+Alt+KeyP',
    leftPrevious: 'Alt+ArrowLeft',
    leftNext: 'Alt+ArrowRight',
    rightPrevious: 'Shift+ArrowLeft',
    rightNext: 'Shift+ArrowRight',
    lanePrevious: 'Alt+ArrowUp',
    laneNext: 'Alt+ArrowDown',
    rightLanePrevious: 'Shift+ArrowUp',
    rightLaneNext: 'Shift+ArrowDown',
  },
};
const info = (extra: Partial<AppInfo>): AppInfo => ({
  version: '0.5.0',
  platform: 'win32',
  wayland: false,
  shortcut: true,
  profileShortcut: true,
  dataPath: '',
  gsiPort: 1,
  ...extra,
});
const rows = (html: string) =>
  [...html.matchAll(/<div class="shortcut-row"><div><b>([^<]+)<\/b>.*?aria-label="([^"]+)"/g)].map((m) => [m[1], m[2]]);

describe('shortcut settings', () => {
  it('lists a rebindable key for each window', () => {
    const html = renderToStaticMarkup(
      <ShortcutSettings local={local} update={() => {}} info={{ platform: 'win32' }} />,
    );
    expect(rows(html).slice(0, 2)).toEqual([
      ['Show or hide the match window', 'Alt + Num 5'],
      ['Show or hide the profile window', 'Ctrl + Alt + P'],
    ]);
    expect(html).toContain('aria-label="Change Show or hide the profile window"');
    // Recording a key needs the keyboard, which a window over the game does not have yet.
    expect(html).toMatch(/data-needs-keyboard="true" aria-label="Change Show or hide the profile window"/);
  });

  it('shows the keys the Linux desktop assigned, without a Change button', () => {
    const html = renderToStaticMarkup(
      <ShortcutSettings
        local={local}
        update={() => {}}
        info={{ platform: 'linux', shortcutTrigger: 'Alt+KP_Begin', profileShortcutTrigger: 'Ctrl+Shift+F8' }}
      />,
    );
    expect(rows(html).slice(0, 2)).toEqual([
      ['Show or hide the match window', 'Alt + Num 5'],
      ['Show or hide the profile window', 'Ctrl + Shift + F8'],
    ]);
    expect(html).not.toContain('Change Show or hide the profile window');
    expect(html).toContain('Change Left panel: previous page');
  });
});

describe('window settings', () => {
  it('points to Shortcuts without duplicating keycaps and shows the platform version badge under Updates', () => {
    const html = renderToStaticMarkup(
      <WindowSettings local={local} update={() => {}} info={info({ overlay: true, tray: true })} />,
    );
    expect(html).toContain('Shortcuts above');
    expect(html).not.toContain('keycaps');
    expect(html).toContain('leaves the keyboard with the game');
    expect(html).not.toContain('win32 · v0.5.0');

    const updates = renderToStaticMarkup(
      <UpdateSettings info={info({})} local={local} update={() => {}} release={{ current: '0.5.0', latest: null }} />,
    );
    expect(updates).toContain('win32 · v0.5.0');
  });

  it('hides for another app by default, where the desktop reports the active window', () => {
    const checkbox = (html: string, title: string) =>
      new RegExp(`${title}.*?<input type="checkbox"([^>]*)\\/>`).exec(html)?.[1];
    const on = renderToStaticMarkup(
      <WindowSettings local={local} update={() => {}} info={info({ overlay: true, autoHide: true })} />,
    );
    expect(checkbox(on, 'Minimize when you switch to another app')).toContain('checked=""');
    expect(checkbox(on, 'Minimize when you switch to another app')).not.toContain('disabled');
    expect(on).toContain('clicking Dota or these windows keeps them up');
    const off = renderToStaticMarkup(
      <WindowSettings local={{ ...local, autoHide: false }} update={() => {}} info={info({ autoHide: true })} />,
    );
    expect(checkbox(off, 'Minimize when you switch to another app')).not.toContain('checked');
    const wayland = renderToStaticMarkup(
      <WindowSettings
        local={local}
        update={() => {}}
        info={info({ platform: 'linux', wayland: true, autoHide: false })}
      />,
    );
    expect(checkbox(wayland, 'Minimize when you switch to another app')).toContain('disabled');
    expect(wayland).toContain('Wayland does not tell applications which window is active');
  });

  it('dims only the box of an unavailable option and keeps its reason readable', () => {
    const wayland = renderToStaticMarkup(
      <WindowSettings
        local={local}
        update={() => {}}
        info={info({ platform: 'linux', wayland: true, autoHide: false, keysOverGame: false, tray: true })}
      />,
    );
    expect(wayland.match(/<label class="setting-row unavailable">/g)).toHaveLength(2);
    expect(wayland).not.toContain('class="setting-row disabled"');
    expect(wayland).toContain('<span class="fine-print reason">Unavailable: Wayland does not tell applications');
    expect(wayland).toContain('<span class="fine-print">Match data and the rating reader keep working');
  });

  it('keeps the window keys to the game by default, where they can be released', () => {
    const checkbox = (html: string, title: string) =>
      new RegExp(`${title}.*?<input type="checkbox"([^>]*)\\/>`).exec(html)?.[1];
    const on = renderToStaticMarkup(
      <WindowSettings local={local} update={() => {}} info={info({ autoHide: true, keysOverGame: true })} />,
    );
    expect(checkbox(on, 'Window keys only while Dota is in front')).toContain('checked=""');
    expect(checkbox(on, 'Window keys only while Dota is in front')).not.toContain('disabled');
    expect(on).toContain('pass through to other apps');
    const off = renderToStaticMarkup(
      <WindowSettings
        local={{ ...local, keysOverGame: false }}
        update={() => {}}
        info={info({ keysOverGame: true })}
      />,
    );
    expect(checkbox(off, 'Window keys only while Dota is in front')).not.toContain('checked');
    const portal = renderToStaticMarkup(
      <WindowSettings
        local={local}
        update={() => {}}
        info={info({ platform: 'linux', shortcutTrigger: 'Alt+KP_Begin', keysOverGame: false })}
      />,
    );
    expect(checkbox(portal, 'Window keys only while Dota is in front')).toContain('disabled');
    expect(portal).toContain('your desktop binds these keys for every application');
  });

  it('reports Wayland limits without claiming keys are bound', () => {
    const html = renderToStaticMarkup(
      <WindowSettings
        local={local}
        update={() => {}}
        info={info({ platform: 'linux', wayland: true, overlay: false, profileShortcut: false })}
      />,
    );
    expect(html).toContain('On Wayland the desktop decides');
    expect(html).not.toContain('leaves the keyboard with the game');
  });
});

describe('keyboard on demand', () => {
  it('asks for the keyboard on text fields, not on buttons, boxes or sliders', () => {
    for (const selector of ['input:not([type=checkbox])', 'textarea', '[data-needs-keyboard]', '[contenteditable]'])
      expect(typingTarget).toContain(selector);
    for (const type of ['checkbox', 'radio', 'range', 'button']) expect(typingTarget).toContain(`[type=${type}]`);
  });
});
