import { describe, expect, it } from 'vitest';
import { buildGoogleTranslateUrl, isValidTranslateTargetUrl } from '../shared/translate-utils';

describe('translate-utils', () => {
  it('builds encoded google translate URL for web pages', () => {
    const target = 'https://example.com/path?q=a b';
    const url = buildGoogleTranslateUrl(target, { sourceLang: 'auto', targetLang: 'ru' });
    expect(url).toContain('translate.google.com');
    expect(url).toContain('sl=auto');
    expect(url).toContain('tl=ru');
    expect(url).toContain(encodeURIComponent(target));
  });

  it('rejects unsafe/internal schemes', () => {
    expect(isValidTranslateTargetUrl('app://settings')).toBe(false);
    expect(isValidTranslateTargetUrl('javascript:alert(1)')).toBe(false);
    expect(buildGoogleTranslateUrl('app://settings', { sourceLang: 'auto', targetLang: 'ru' })).toBeNull();
  });

  it('rejects overly long resulting URL', () => {
    const huge = `https://example.com/${'a'.repeat(5000)}`;
    expect(buildGoogleTranslateUrl(huge, { sourceLang: 'auto', targetLang: 'ru' })).toBeNull();
  });
});
