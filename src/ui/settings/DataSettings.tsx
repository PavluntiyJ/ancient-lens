import { useState } from 'react';
import { Download, FolderOpen, Shield } from 'lucide-react';
import type { AppInfo } from '../../shared/domain';
import { api, errorMessage, Notice } from '../App';
import { useSavedFile } from './SavedFile';

export function DataSettings({ info }: { info?: AppInfo }) {
  const backup = useSavedFile(() => api.exportData());
  const [logError, setLogError] = useState('');
  return (
    <section className="panel" id="settings-data">
      <h2 className="panel-title">
        <Shield size={16} aria-hidden="true" />
        Your data belongs to you
      </h2>
      <p className="muted">
        No ads, usage analytics, or cloud account. Your statistics provider receives your IP address and the requested
        player IDs. When the service is connected, personal history and match statistics load from STRATZ.
      </p>
      <div className="setting-row-stack">
        <div className="setting-row setting-row-bare">
          <span className="setting-copy">
            <span className="setting-name">Data folder</span>
            <span className="fine-print">Notes, rating history, and local caches live on this computer.</span>
          </span>
          <button className="secondary" onClick={backup.run}>
            <Download size={16} />
            Export notes and MMR
          </button>
        </div>
        <code className="path">{info?.dataPath ?? 'Loading…'}</code>
        {backup.notice}
      </div>
      <div className="setting-row-stack">
        <div className="setting-row setting-row-bare">
          <span className="setting-copy">
            <span className="setting-name">Log file, to attach to a bug report</span>
            <span className="fine-print">
              Connection outcomes and errors, without tokens, player or match IDs. Read it before you share it.
            </span>
          </span>
          <button
            className="secondary"
            onClick={() => {
              setLogError('');
              void api.openLogFolder().catch((e) => setLogError(errorMessage(e)));
            }}
          >
            <FolderOpen size={16} />
            Open log folder
          </button>
        </div>
        <code className="path">{info?.logPath ?? 'Loading…'}</code>
        {logError && <Notice error>{logError}</Notice>}
      </div>
    </section>
  );
}
