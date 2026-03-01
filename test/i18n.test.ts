import { describe, expect, it } from 'vitest';
import { listMissingKeys, t } from '../src/i18n';

describe('i18n', () => {
  it('has matching keys in ru/en dictionaries', () => {
    expect(listMissingKeys()).toEqual([]);
  });

  it('falls back to en when locale key is missing', () => {
    expect(t('ru', 'nav.newTab')).toBeTruthy();
    expect(t('en', 'nav.newTab')).toBe('New Tab');
  });
});
