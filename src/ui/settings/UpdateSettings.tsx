import { useState } from 'react';
import { CircleArrowUp } from 'lucide-react';
import type { AppInfo, LocalState, ReleaseInfo } from '../../shared/domain';
import { api, errorMessage, Notice } from '../App';

export function UpdateSettings({
  info,
  local,
  update,
  release,
}: {
  info?: AppInfo;
  local: LocalState;
  update(value: LocalState): void;
  release?: ReleaseInfo;
}) {
  const [error, setError] = useState('');
  const on = local.updateCheck !== false;
  const latest = on ? release?.latest : null;
  const version = info?.version ?? release?.current;
  return (
    <section className="panel" id="settings-updates">
      <h2 className="panel-title">
        <CircleArrowUp size={16} aria-hidden="true" />
        New versions
        {(info?.platform || version) && (
          <span className="badge panel-title-badge">
            {info?.platform ?? 'Desktop'} · v{version ?? '…'}
          </span>
        )}
      </h2>
      <p className="muted">
        Shortly after start and every 12 hours, Ancient Lens asks GitHub for its list of releases and shows a notice
        above the match screen when a newer version is out. Nothing is downloaded or installed.
      </p>

      <label className="setting-row">
        <span className="setting-copy">
          <span className="setting-name">Tell me when a new version is released</span>
          <span className="fine-print">
            The request contains no account, settings or app version; GitHub sees your IP address.
          </span>
        </span>
        <input
          type="checkbox"
          checked={on}
          onChange={(event) => {
            setError('');
            api.setUpdateCheck(event.target.checked).then(update, (e) => setError(errorMessage(e)));
          }}
        />
      </label>

      <div className="setting-row release-status-row">
        <p className="muted release-status">
          You have {release?.current ?? info?.version ?? '…'}.{' '}
          {latest ? (
            <>
              Newest release: <b>{latest.version}</b>
              {latest.prerelease ? ' (prerelease)' : ''}.
            </>
          ) : on ? (
            'No newer release is known.'
          ) : (
            'Checking is off.'
          )}
        </p>
        {latest && (
          <button className="secondary" onClick={() => void api.openRelease().catch((e) => setError(errorMessage(e)))}>
            What's new
          </button>
        )}
      </div>
      {error && <Notice error>{error}</Notice>}
    </section>
  );
}
