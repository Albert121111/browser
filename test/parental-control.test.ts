import { describe, expect, it } from 'vitest';
import { checkUrlAllowed, normalizeHost, sanitizeParentalControlSettings, type ParentalControlSettings } from '../shared/parental-control';

const base: ParentalControlSettings = { mode: 'off', rules: [], exceptions: [] };

describe('parental-control normalizeHost', () => {
  it('normalizes typical hosts', () => {
    expect(normalizeHost('https://Example.COM/path')).toBe('example.com');
    expect(normalizeHost('https://example.com.:8443')).toBe('example.com');
    expect(normalizeHost('https://xn--d1acpjx3f.xn--p1ai')).toBe('xn--d1acpjx3f.xn--p1ai');
    expect(normalizeHost('https://127.0.0.1:3000')).toBe('127.0.0.1');
    expect(normalizeHost('https://[2001:db8::1]:443')).toBe('2001:db8::1');
  });

  it('returns null for invalid and internal schemes', () => {
    expect(normalizeHost('app://settings')).toBeNull();
    expect(normalizeHost('javascript:alert(1)')).toBeNull();
    expect(normalizeHost('notaurl')).toBeNull();
  });
});

describe('parental-control sanitizeParentalControlSettings', () => {
  it('sanitizes and limits values', () => {
    const safe = sanitizeParentalControlSettings({
      mode: 'blocklist',
      rules: [' Example.com ', 'bad value !', '', '*.track.test', ...new Array(2500).fill('foo.test')],
      exceptions: [' ok.example.com ', '']
    });

    expect(safe.mode).toBe('blocklist');
    expect(safe.rules).toContain('example.com');
    expect(safe.rules).toContain('*.track.test');
    expect(safe.rules).not.toContain('bad value !');
    expect(safe.rules.length).toBeLessThanOrEqual(2000);
    expect(safe.exceptions).toEqual(['ok.example.com']);
  });
});

describe('parental-control checkUrlAllowed', () => {
  const cases: Array<{ url: string; settings: ParentalControlSettings; allowed: boolean; reason: string }> = [
    { url: 'app://settings', settings: base, allowed: true, reason: 'allowed_internal' },
    { url: 'https://example.com', settings: base, allowed: true, reason: 'allowed_off' },
    { url: 'ftp://example.com', settings: base, allowed: false, reason: 'invalid_or_unsupported_url' },

    { url: 'https://example.com', settings: { mode: 'blocklist', rules: ['example.com'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },
    { url: 'https://sub.example.com', settings: { mode: 'blocklist', rules: ['example.com'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },
    { url: 'https://example.org', settings: { mode: 'blocklist', rules: ['example.com'], exceptions: [] }, allowed: true, reason: 'allowed_off' },

    { url: 'https://foo.track.net', settings: { mode: 'blocklist', rules: ['*.track.net'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },
    { url: 'https://bar.foo.track.net', settings: { mode: 'blocklist', rules: ['*.track.net'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },
    { url: 'https://track.net', settings: { mode: 'blocklist', rules: ['*.track.net'], exceptions: [] }, allowed: true, reason: 'allowed_off' },

    { url: 'https://allowed.com', settings: { mode: 'allowlist', rules: ['allowed.com'], exceptions: [] }, allowed: true, reason: 'allowed_off' },
    { url: 'https://sub.allowed.com', settings: { mode: 'allowlist', rules: ['allowed.com'], exceptions: [] }, allowed: true, reason: 'allowed_off' },
    { url: 'https://blocked.com', settings: { mode: 'allowlist', rules: ['allowed.com'], exceptions: [] }, allowed: false, reason: 'blocked_not_in_allowlist' },

    { url: 'https://blocked.com', settings: { mode: 'allowlist', rules: ['allowed.com'], exceptions: ['blocked.com'] }, allowed: true, reason: 'allowed_exception' },
    { url: 'https://child.blocked.com', settings: { mode: 'allowlist', rules: ['allowed.com'], exceptions: ['blocked.com'] }, allowed: true, reason: 'allowed_exception' },

    { url: 'https://xn--d1acpjx3f.xn--p1ai', settings: { mode: 'blocklist', rules: ['xn--d1acpjx3f.xn--p1ai'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },
    { url: 'https://127.0.0.1', settings: { mode: 'blocklist', rules: ['127.0.0.1'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },
    { url: 'https://127.0.0.2', settings: { mode: 'blocklist', rules: ['127.0.0.1'], exceptions: [] }, allowed: true, reason: 'allowed_off' },
    { url: 'https://[2001:db8::1]', settings: { mode: 'blocklist', rules: ['2001:db8::1'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },
    { url: 'https://[2001:db8::2]', settings: { mode: 'blocklist', rules: ['2001:db8::1'], exceptions: [] }, allowed: true, reason: 'allowed_off' },

    { url: 'https://example.com:443/path', settings: { mode: 'blocklist', rules: ['example.com'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },
    { url: 'https://EXAMPLE.com', settings: { mode: 'blocklist', rules: ['example.com'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },
    { url: 'https://example.com.', settings: { mode: 'blocklist', rules: ['example.com'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },

    { url: 'https://a.b.c.test', settings: { mode: 'allowlist', rules: ['*.c.test'], exceptions: [] }, allowed: true, reason: 'allowed_off' },
    { url: 'https://c.test', settings: { mode: 'allowlist', rules: ['*.c.test'], exceptions: [] }, allowed: false, reason: 'blocked_not_in_allowlist' },

    { url: 'https://safe.com', settings: { mode: 'blocklist', rules: [''], exceptions: [] }, allowed: true, reason: 'allowed_off' },
    { url: 'https://safe.com', settings: { mode: 'allowlist', rules: [''], exceptions: [] }, allowed: false, reason: 'blocked_not_in_allowlist' },

    { url: 'https://a.example.com', settings: { mode: 'blocklist', rules: ['*.example.com'], exceptions: ['a.example.com'] }, allowed: true, reason: 'allowed_exception' },
    { url: 'https://b.example.com', settings: { mode: 'blocklist', rules: ['*.example.com'], exceptions: ['a.example.com'] }, allowed: false, reason: 'blocked_by_blocklist' },

    { url: 'https://my-site.test', settings: { mode: 'blocklist', rules: ['my-site.test'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },
    { url: 'https://my_site.test', settings: { mode: 'blocklist', rules: ['my_site.test'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },

    { url: 'https://one.two', settings: { mode: 'allowlist', rules: ['one.two'], exceptions: [] }, allowed: true, reason: 'allowed_off' },
    { url: 'https://three.two', settings: { mode: 'allowlist', rules: ['one.two'], exceptions: [] }, allowed: false, reason: 'blocked_not_in_allowlist' },

    { url: 'https://site.com', settings: { mode: 'blocklist', rules: ['*.site.com', 'site.com'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },
    { url: 'https://sub.site.com', settings: { mode: 'blocklist', rules: ['site.com'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },

    { url: 'https://ok.test', settings: { mode: 'allowlist', rules: ['ok.test', 'bad.test'], exceptions: ['x.bad.test'] }, allowed: true, reason: 'allowed_off' },
    { url: 'https://x.bad.test', settings: { mode: 'allowlist', rules: ['ok.test'], exceptions: ['x.bad.test'] }, allowed: true, reason: 'allowed_exception' },

    { url: 'https://пример.рф', settings: { mode: 'blocklist', rules: ['пример.рф'], exceptions: [] }, allowed: true, reason: 'allowed_off' },
    { url: 'https://xn--e1afmkfd.xn--p1ai', settings: { mode: 'blocklist', rules: ['xn--e1afmkfd.xn--p1ai'], exceptions: [] }, allowed: false, reason: 'blocked_by_blocklist' },

    { url: 'bad://url', settings: { mode: 'blocklist', rules: ['example.com'], exceptions: [] }, allowed: false, reason: 'invalid_or_unsupported_url' },
    { url: 'https://sub.example.com', settings: { mode: 'allowlist', rules: ['example.com'], exceptions: ['*.forbidden.com'] }, allowed: true, reason: 'allowed_off' },

    { url: 'https://allow.me', settings: { mode: 'allowlist', rules: ['*.allow.me'], exceptions: [] }, allowed: false, reason: 'blocked_not_in_allowlist' },
    { url: 'https://x.allow.me', settings: { mode: 'allowlist', rules: ['*.allow.me'], exceptions: [] }, allowed: true, reason: 'allowed_off' }
  ];

  it('evaluates table of 40+ cases', () => {
    expect(cases.length).toBeGreaterThanOrEqual(40);
    for (const testCase of cases) {
      const decision = checkUrlAllowed(testCase.url, testCase.settings);
      expect(decision.allowed, testCase.url).toBe(testCase.allowed);
      expect(decision.reason, testCase.url).toBe(testCase.reason);
    }
  });
});
