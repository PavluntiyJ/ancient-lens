import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { ConnectionStatus } from '../../shared/connections';
import type { SettingsSection } from './sections';

export type ConnectionRow = { section: SettingsSection; name: string; icon: ReactNode; status: ConnectionStatus };

/** Compact status strip at the top of Settings; clicking an item jumps to its section. */
export function ConnectionsOverview({ rows, open }: { rows: ConnectionRow[]; open(section: SettingsSection): void }) {
  return (
    <nav className="connections-strip" aria-label="Connection status">
      {rows.map(({ section, name, icon, status }) => (
        <button
          key={section}
          type="button"
          className={`connection-pill ${status.tone}`}
          aria-label={`${name}: ${status.label}`}
          title={status.detail || undefined}
          onClick={() => open(section)}
        >
          <span className="connection-pill-icon" aria-hidden="true">
            {icon}
          </span>
          <span className="connection-pill-name">{name}</span>
          <span className={`connection-state ${status.tone}`}>
            <span className="dot" aria-hidden="true" />
            {status.label}
          </span>
          <ChevronRight size={14} className="connection-pill-arrow" aria-hidden="true" />
        </button>
      ))}
    </nav>
  );
}
