import path from 'node:path';

export type ProfileMeta = {
  id: string;
  name: string;
  color: string;
};

export const sanitizeProfileName = (value: string): string => {
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    return 'Profile';
  }

  return trimmed.slice(0, 40);
};

export const isValidProfileId = (value: string): boolean => /^[a-z0-9][a-z0-9_-]{1,63}$/.test(value);

export const getProfileDataPath = (profilesRoot: string, profileId: string): string => {
  if (!isValidProfileId(profileId)) {
    throw new Error('Invalid profile id');
  }

  const resolvedRoot = path.resolve(profilesRoot);
  const resolved = path.resolve(resolvedRoot, profileId);
  if (!resolved.startsWith(resolvedRoot)) {
    throw new Error('Unsafe profile path');
  }

  return resolved;
};
