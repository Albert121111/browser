import { parseInputToUrlOrSearch } from '../shared/url-utils';

export const toNavigableUrl = (rawInput: string): string | null => {
  const parsed = parseInputToUrlOrSearch(rawInput);
  if (parsed === null) {
    return null;
  }

  return parsed.value;
};
