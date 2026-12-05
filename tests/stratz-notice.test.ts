import { describe, expect, it } from 'vitest';
import type { ProviderInfo } from '../src/shared/domain';
import { shouldAskStratz } from '../src/shared/stratz-notice';

const provider: ProviderInfo = {
  source: 'OpenDota',
  hasToken: false,
  persistent: false,
  automatic: true,
  connectable: true,
  serviceConfigured: false,
};

describe('first-run STRATZ offer', () => {
  it('offers the unconfigured provider on both supported systems independently of reading', () => {
    for (const platform of ['linux', 'win32']) {
      expect(shouldAskStratz({ platform }, provider, false)).toBe(true);
    }
  });
  it('does not nag after dismissal or when a service is already configured', () => {
    const info = { platform: 'linux' };
    expect(shouldAskStratz(info, provider, true)).toBe(false);
    expect(shouldAskStratz(info, { ...provider, serviceConfigured: true }, false)).toBe(false);
    expect(shouldAskStratz(info, { ...provider, connectable: false }, false)).toBe(false);
  });
  it('does not prompt during ordinary isolated tests or on unsupported systems', () => {
    expect(shouldAskStratz({ platform: 'linux', readerPrompt: false }, provider, false)).toBe(false);
    expect(shouldAskStratz({ platform: 'darwin' }, provider, false)).toBe(false);
    expect(shouldAskStratz(undefined, provider, false)).toBe(false);
  });

  it('matches the explicit truth table across all input combinations', () => {
    const expectedTrue = new Set([
      'linux|undefined|true|undefined|false',
      'linux|undefined|true|false|false',
      'linux|true|true|undefined|false',
      'linux|true|true|false|false',
      'win32|undefined|true|undefined|false',
      'win32|undefined|true|false|false',
      'win32|true|true|undefined|false',
      'win32|true|true|false|false',
    ]);

    for (const platform of [undefined, 'linux', 'win32', 'darwin'] as const) {
      for (const readerPrompt of [undefined, true, false] as const) {
        const info = platform === undefined ? undefined : { platform, readerPrompt };
        for (const connectable of [undefined, true, false] as const) {
          for (const serviceConfigured of [undefined, true, false] as const) {
            for (const asked of [false, true]) {
              const key = `${platform}|${readerPrompt}|${connectable}|${serviceConfigured}|${asked}`;
              const candidate: ProviderInfo = { ...provider, connectable, serviceConfigured };
              expect(shouldAskStratz(info, candidate, asked), key).toBe(expectedTrue.has(key));
            }
          }
        }
      }
    }
  });
});
