import { describe, expect, it } from 'vitest';
import { getProfileDataPath, isValidProfileId, sanitizeProfileName } from '../shared/profile-utils';

describe('profile utils', () => {
  it('sanitizes names', () => {
    expect(sanitizeProfileName('   ')).toBe('Profile');
    expect(sanitizeProfileName('  Work    Browser  ')).toBe('Work Browser');
  });

  it('validates profile ids', () => {
    expect(isValidProfileId('default')).toBe(true);
    expect(isValidProfileId('user_1')).toBe(true);
    expect(isValidProfileId('../evil')).toBe(false);
    expect(isValidProfileId('A')).toBe(false);
  });

  it('builds safe profile data path', () => {
    expect(getProfileDataPath('/tmp/profiles', 'default')).toBe('/tmp/profiles/default');
    expect(() => getProfileDataPath('/tmp/profiles', '../evil')).toThrowError();
  });
});
