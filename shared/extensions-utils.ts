export type ExtensionEntry = {
  id: string;
  name: string;
  path: string;
  enabled: boolean;
  version: string;
};

export const toggleExtensionEnabledById = (items: ExtensionEntry[], id: string): ExtensionEntry[] =>
  items.map((entry) => (entry.id === id ? { ...entry, enabled: !entry.enabled } : entry));

export const sanitizeExtensionPath = (value: string): string | null => {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 4096) {
    return null;
  }

  if (/\0/.test(trimmed)) {
    return null;
  }

  return trimmed;
};
