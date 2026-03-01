import { parseInternalPageUrl } from './internal-pages';

export const GOOGLE_SEARCH_URL = 'https://www.google.com/search?q=';

export type ParsedInput =
  | {
      type: 'url';
      value: string;
    }
  | {
      type: 'search';
      value: string;
    };

export type AllowedNavigationTarget =
  | { type: 'app'; value: string }
  | { type: 'web'; value: string }
  | { type: 'mailto'; value: string };

const hasHttpScheme = (value: string): boolean => value.startsWith('http://') || value.startsWith('https://');

const hasDomainDot = (value: string): boolean => {
  if (value.includes(' ')) {
    return false;
  }

  const withoutScheme = hasHttpScheme(value) ? value.replace(/^https?:\/\//, '') : value;
  return withoutScheme.includes('.');
};

const stripControlChars = (value: string): string => value.replace(/[\u0000-\u001F\u007F]/g, '').trim();

const isSafeScheme = (protocol: string): protocol is 'http:' | 'https:' | 'mailto:' => protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:';

export const validateAllowedNavigationTarget = (rawUrl: string): AllowedNavigationTarget | null => {
  const cleaned = stripControlChars(rawUrl);
  if (!cleaned) {
    return null;
  }

  if (parseInternalPageUrl(cleaned)) {
    return {
      type: 'app',
      value: cleaned
    };
  }

  const normalized = hasHttpScheme(cleaned) || cleaned.startsWith('mailto:') ? cleaned : `https://${cleaned}`;

  try {
    const parsed = new URL(normalized);
    if (!isSafeScheme(parsed.protocol)) {
      return null;
    }

    if (parsed.protocol === 'mailto:') {
      return {
        type: 'mailto',
        value: parsed.toString()
      };
    }

    return {
      type: 'web',
      value: parsed.toString()
    };
  } catch {
    return null;
  }
};

export const sanitizeUrl = (rawUrl: string): string | null => {
  const target = validateAllowedNavigationTarget(rawUrl);
  if (!target) {
    return null;
  }

  return target.type === 'mailto' ? null : target.value;
};

export const parseInputToUrlOrSearch = (rawInput: string): ParsedInput | null => {
  const input = stripControlChars(rawInput);
  if (!input) {
    return null;
  }

  if (parseInternalPageUrl(input)) {
    return {
      type: 'url',
      value: input
    };
  }

  if (hasHttpScheme(input) || hasDomainDot(input)) {
    const safeUrl = sanitizeUrl(input);
    if (safeUrl) {
      return {
        type: 'url',
        value: safeUrl
      };
    }
  }

  return {
    type: 'search',
    value: `${GOOGLE_SEARCH_URL}${encodeURIComponent(input)}`
  };
};
