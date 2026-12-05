import { useState } from 'react';
import { Monitor } from 'lucide-react';
import type { AppInfo, LocalState } from '../../shared/domain';
import { api, errorMessage, Notice } from '../App';

export function WindowSettings({
  info,
  local,
  update,
}: {
  info?: AppInfo;
  local: LocalState;
  update(value: LocalState): void;
}) {
  return (
    <section className="panel" id="settings-window">
      <h2 className="panel-title">
        <Monitor size={16} aria-hidden="true" />
        Windows over the game
      </h2>
      <p className="muted">
        The match and profile windows stay above the game and toggle with their keys under Shortcuts above. Run Dota 2
        in borderless windowed mode.
      </p>
      {(info?.overlay || info?.wayland) && (
        <details className="setting-details">
          <summary>How focus and keyboard work</summary>
          <p className="fine-print">
            {info?.overlay
              ? 'Showing a window leaves the keyboard with the game, so it keeps its sound. Clicks work as usual; clicking a text field or the keyboard button in the title bar lets you type, and the game goes to the background until you click it again.'
              : 'On Wayland the desktop decides: showing a window activates it, so the game goes to the background, and keeping a window above the game is set in its window menu (Keep above others).'}
          </p>
        </details>
      )}
      <AutoHideSetting local={local} update={update} available={!!info?.autoHide} />
      <KeysSetting local={local} update={update} info={info} />
      <TraySetting local={local} update={update} available={!!info?.tray} />
    </section>
  );
}

function AutoHideSetting({
  local,
  update,
  available,
}: {
  local: LocalState;
  update(value: LocalState): void;
  available: boolean;
}) {
  const [error, setError] = useState('');
  return (
    <>
      <label className={available ? 'setting-row' : 'setting-row unavailable'}>
        <span className="setting-copy">
          <span className="setting-name">Minimize when you switch to another app</span>
          <span className={available ? 'fine-print' : 'fine-print reason'}>
            {available
              ? 'Activating another program minimizes both windows; clicking Dota or these windows keeps them up.'
              : 'Unavailable: Wayland does not tell applications which window is active, so the windows stay up.'}
          </span>
        </span>
        <input
          type="checkbox"
          disabled={!available}
          checked={available && local.autoHide !== false}
          onChange={(event) => {
            setError('');
            api.setAutoHide(event.target.checked).then(update, (e) => setError(errorMessage(e)));
          }}
        />
      </label>
      {error && <Notice error>{error}</Notice>}
    </>
  );
}

function KeysSetting({ local, update, info }: { local: LocalState; update(value: LocalState): void; info?: AppInfo }) {
  const [error, setError] = useState('');
  const available = !!info?.keysOverGame;
  return (
    <>
      <label className={available ? 'setting-row' : 'setting-row unavailable'}>
        <span className="setting-copy">
          <span className="setting-name">Window keys only while Dota is in front</span>
          <span className={available ? 'fine-print' : 'fine-print reason'}>
            {available
              ? 'Window keys work over Dota and these windows only, and pass through to other apps.'
              : info?.wayland
                ? 'Unavailable: Wayland does not tell applications which window is active, so the keys work everywhere.'
                : 'Unavailable: your desktop binds these keys for every application.'}
          </span>
        </span>
        <input
          type="checkbox"
          disabled={!available}
          checked={available && local.keysOverGame !== false}
          onChange={(event) => {
            setError('');
            api.setKeysOverGame(event.target.checked).then(update, (e) => setError(errorMessage(e)));
          }}
        />
      </label>
      {error && <Notice error>{error}</Notice>}
    </>
  );
}

function TraySetting({
  local,
  update,
  available,
}: {
  local: LocalState;
  update(value: LocalState): void;
  available: boolean;
}) {
  const [error, setError] = useState('');
  return (
    <>
      <label className={available ? 'setting-row' : 'setting-row unavailable'}>
        <span className="setting-copy">
          <span className="setting-name">Closing a window keeps Ancient Lens in the tray</span>
          <span className={available ? 'fine-print' : 'fine-print reason'}>
            {available
              ? 'Match data and the rating reader keep working in the background. Quit from the tray icon menu.'
              : 'Unavailable: this desktop shows no tray icons, so closing the last visible window quits the app.'}
          </span>
        </span>
        <input
          type="checkbox"
          disabled={!available}
          checked={available && local.closeToTray !== false}
          onChange={(event) => {
            setError('');
            api.setCloseToTray(event.target.checked).then(update, (e) => setError(errorMessage(e)));
          }}
        />
      </label>
      {error && <Notice error>{error}</Notice>}
    </>
  );
}
