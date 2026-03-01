import { describe, expect, it } from 'vitest';
import { canOpenDevTools, isDevToolsShortcut } from '../shared/devtools-guard';

describe('devtools-guard', () => {
  it('detects common devtools shortcuts', () => {
    expect(isDevToolsShortcut({ key: 'F12' })).toBe(true);
    expect(isDevToolsShortcut({ control: true, shift: true, key: 'I' })).toBe(true);
    expect(isDevToolsShortcut({ meta: true, alt: true, key: 'i' })).toBe(false);
    expect(isDevToolsShortcut({ meta: true, shift: true, key: 'J' })).toBe(true);
  });

  it('blocks shortcuts when developer mode is off', () => {
    expect(canOpenDevTools(false, { key: 'F12' })).toBe(false);
    expect(canOpenDevTools(false, { control: true, shift: true, key: 'I' })).toBe(false);
    expect(canOpenDevTools(false, { control: true, key: 'R' })).toBe(true);
  });

  it('allows devtools shortcuts when developer mode is on', () => {
    expect(canOpenDevTools(true, { key: 'F12' })).toBe(true);
    expect(canOpenDevTools(true, { control: true, shift: true, key: 'I' })).toBe(true);
  });
});
