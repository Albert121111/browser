import { describe, expect, it } from 'vitest';
import { sanitizeExtensionPath, toggleExtensionEnabledById, type ExtensionEntry } from '../shared/extensions-utils';

describe('extensions utils', () => {
  it('toggles enabled flag by id', () => {
    const items: ExtensionEntry[] = [
      { id: '1', name: 'A', path: '/a', enabled: true, version: '1' },
      { id: '2', name: 'B', path: '/b', enabled: false, version: '1' }
    ];

    const next = toggleExtensionEnabledById(items, '2');
    expect(next[0]?.enabled).toBe(true);
    expect(next[1]?.enabled).toBe(true);
  });

  it('sanitizes extension path', () => {
    expect(sanitizeExtensionPath('   /tmp/ext   ')).toBe('/tmp/ext');
    expect(sanitizeExtensionPath('')).toBeNull();
    expect(sanitizeExtensionPath(`abc${String.fromCharCode(0)}def`)).toBeNull();
  });
});
