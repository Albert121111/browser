import { describe, expect, it } from 'vitest';
import { isExactOriginMatch, normalizeOrigin } from '../shared/password-utils';

describe('normalizeOrigin', () => {
  it('normalizes http/https origins with default ports', () => {
    expect(normalizeOrigin('https://Example.com:443/path?q=1')).toBe('https://example.com');
    expect(normalizeOrigin('http://example.com:80/login')).toBe('http://example.com');
    expect(normalizeOrigin('https://example.com:8443')).toBe('https://example.com:8443');
  });

  it('rejects unsupported schemes and invalid urls', () => {
    expect(normalizeOrigin('app://newtab')).toBeNull();
    expect(normalizeOrigin('javascript:alert(1)')).toBeNull();
    expect(normalizeOrigin('notaurl')).toBeNull();
  });
});

describe('isExactOriginMatch', () => {
  const cases: Array<{ a: string; b: string; ok: boolean }> = [
    { a: 'https://example.com/login', b: 'https://example.com', ok: true },
    { a: 'https://example.com:443', b: 'https://example.com', ok: true },
    { a: 'http://example.com', b: 'https://example.com', ok: false },
    { a: 'https://sub.example.com', b: 'https://example.com', ok: false },
    { a: 'https://example.com.evil.test', b: 'https://example.com', ok: false },
    { a: 'https://example.com:8443', b: 'https://example.com', ok: false },
    { a: 'https://xn--e1afmkfd.xn--p1ai', b: 'https://xn--e1afmkfd.xn--p1ai', ok: true },
    { a: 'app://settings', b: 'https://example.com', ok: false }
  ];

  for (const c of cases) {
    it(`${c.a} === ${c.b} => ${c.ok}`, () => {
      expect(isExactOriginMatch(c.a, c.b)).toBe(c.ok);
    });
  }
});
