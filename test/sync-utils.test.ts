import { describe, expect, it } from 'vitest';
import { decryptBackupPayload, encryptBackupPayload, type BackupPayload } from '../shared/sync-utils';

describe('sync-utils', () => {
  it('encrypt/decrypt roundtrip', () => {
    const payload: BackupPayload = {
      version: 1,
      exportedAt: Date.now(),
      includeHistory: true,
      bookmarks: [{ url: 'https://example.com', title: 'Example', createdAt: 1 }],
      settings: { foo: 'bar' },
      history: [{ url: 'https://example.com', title: 'Example', timestamp: 2 }]
    };

    const encrypted = encryptBackupPayload(payload, 'secret-pass');
    const decrypted = decryptBackupPayload(encrypted, 'secret-pass');
    expect(decrypted.bookmarks[0]?.url).toBe('https://example.com');
    expect(decrypted.includeHistory).toBe(true);
  });

  it('throws on wrong password', () => {
    const payload: BackupPayload = {
      version: 1,
      exportedAt: Date.now(),
      includeHistory: false,
      bookmarks: [],
      settings: {}
    };

    const encrypted = encryptBackupPayload(payload, 'a');
    expect(() => decryptBackupPayload(encrypted, 'b')).toThrowError();
  });
});
