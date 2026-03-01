import { describe, expect, it } from 'vitest';
import { parseInputToUrlOrSearch, sanitizeUrl, validateAllowedNavigationTarget } from '../shared/url-utils';

describe('sanitizeUrl', () => {
  it('adds https scheme for bare domains', () => {
    expect(sanitizeUrl('example.com')).toBe('https://example.com/');
  });

  it('keeps valid http/https urls', () => {
    expect(sanitizeUrl('https://google.com/search?q=test')).toBe('https://google.com/search?q=test');
    expect(sanitizeUrl('http://example.com')).toBe('http://example.com/');
  });

  it('rejects dangerous or invalid urls', () => {
    expect(sanitizeUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeUrl('file:///etc/passwd')).toBeNull();
    expect(sanitizeUrl('data:text/html;base64,SGk=')).toBeNull();
    expect(sanitizeUrl('not a url')).toBeNull();
  });

  it('trims and strips controls from urls', () => {
    expect(sanitizeUrl('   https://example.com/path\n')).toBe('https://example.com/path');
  });

  it('normalizes unicode hosts', () => {
    expect(sanitizeUrl('https://пример.рф')).toBe('https://xn--e1afmkfd.xn--p1ai/');
  });

  it('accepts app internal urls', () => {
    expect(sanitizeUrl('app://newtab')).toBe('app://newtab');
  });
});

describe('validateAllowedNavigationTarget', () => {
  it('allows only app/web/mailto schemes', () => {
    expect(validateAllowedNavigationTarget('mailto:test@example.com')).toEqual({
      type: 'mailto',
      value: 'mailto:test@example.com'
    });
    expect(validateAllowedNavigationTarget('ftp://example.com')).toBeNull();
    expect(validateAllowedNavigationTarget('javascript:alert(1)')).toBeNull();
  });
});

describe('parseInputToUrlOrSearch', () => {
  it('parses URL-like input as url target', () => {
    expect(parseInputToUrlOrSearch('openai.com')).toEqual({
      type: 'url',
      value: 'https://openai.com/'
    });
  });

  it('parses plain text as google search', () => {
    const result = parseInputToUrlOrSearch('hello world');
    expect(result?.type).toBe('search');
    expect(result?.value).toBe('https://www.google.com/search?q=hello%20world');
  });

  it('returns null for empty input', () => {
    expect(parseInputToUrlOrSearch('   ')).toBeNull();
  });

  it('accepts app internal urls', () => {
    expect(parseInputToUrlOrSearch('app://settings')).toEqual({
      type: 'url',
      value: 'app://settings'
    });
  });
});
