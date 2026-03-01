import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, mergeSettings } from '../shared/settings';

describe('settings', () => {
  it('keeps default spellcheck languages when invalid list passed', () => {
    const merged = mergeSettings({ spellcheck: { languages: ['', '   '] } });
    expect(merged.spellcheck.languages).toEqual(DEFAULT_SETTINGS.spellcheck.languages);
  });

  it('limits and trims spellcheck language list', () => {
    const merged = mergeSettings({
      spellcheck: {
        languages: [' ru-RU ', 'en-US', 'de-DE', 'fr-FR', 'es-ES', 'it-IT', 'pt-BR', 'uk-UA', 'pl-PL']
      }
    });

    expect(merged.spellcheck.languages).toEqual(['ru-RU', 'en-US', 'de-DE', 'fr-FR', 'es-ES', 'it-IT', 'pt-BR', 'uk-UA']);
  });

  it('allows enabling developer mode', () => {
    const merged = mergeSettings({ developerMode: true });
    expect(merged.developerMode).toBe(true);
  });

  it('limits parental control lists', () => {
    const merged = mergeSettings({
      parentalControl: {
        mode: 'blocklist',
        rules: new Array(2105).fill('example.com'),
        exceptions: ['ok.example.com']
      }
    });

    expect(merged.parentalControl.mode).toBe('blocklist');
    expect(merged.parentalControl.rules.length).toBeLessThanOrEqual(2000);
    expect(merged.parentalControl.exceptions).toEqual(['ok.example.com']);
  });
});
