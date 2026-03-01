export type ParentalControlMode = 'off' | 'blocklist' | 'allowlist';

export type ParentalControlSettings = {
  mode: ParentalControlMode;
  rules: string[];
  exceptions: string[];
};

export type PolicyReason =
  | 'allowed_off'
  | 'allowed_internal'
  | 'allowed_exception'
  | 'blocked_by_blocklist'
  | 'blocked_not_in_allowlist'
  | 'invalid_or_unsupported_url';

export type PolicyDecision = {
  allowed: boolean;
  reason: PolicyReason;
  host: string | null;
};

const MAX_RULE_LENGTH = 253;
const MAX_RULES_COUNT = 2000;
const TRAILING_DOT = /\.+$/;

const isIpv4 = (value: string): boolean => /^(?:\d{1,3}\.){3}\d{1,3}$/.test(value);
const isLikelyIpv6 = (value: string): boolean => value.includes(':');

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const sanitizeRule = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed.length > MAX_RULE_LENGTH) {
    return null;
  }

  if (/[^a-z0-9.*_:\-\[\]]/.test(trimmed)) {
    return null;
  }

  return trimmed;
};

const hostFromUrl = (rawUrl: string): string | null => {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'app:') {
      return '__internal__';
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }

    const hostname = parsed.hostname.toLowerCase().replace(TRAILING_DOT, '');
    if (!hostname) {
      return null;
    }

    if (hostname.startsWith('[') && hostname.endsWith(']')) {
      return hostname.slice(1, -1);
    }

    return hostname;
  } catch {
    return null;
  }
};

export const normalizeHost = (rawUrl: string): string | null => {
  const normalized = hostFromUrl(rawUrl);
  if (normalized === '__internal__') {
    return null;
  }
  return normalized;
};

const hostMatchesRule = (host: string, rule: string): boolean => {
  if (rule.includes('*')) {
    const regex = new RegExp(`^${escapeRegex(rule).replace(/\\\*/g, '[a-z0-9-._:]*')}$`, 'i');
    return regex.test(host);
  }

  if (host === rule) {
    return true;
  }

  if (isLikelyIpv6(rule) || isIpv4(rule)) {
    return false;
  }

  return host.endsWith(`.${rule}`);
};

const sanitizeRuleList = (rules: string[]): string[] => {
  const safe: string[] = [];
  const seen = new Set<string>();
  for (const raw of rules) {
    const sanitized = sanitizeRule(raw);
    if (!sanitized || seen.has(sanitized)) {
      continue;
    }
    seen.add(sanitized);
    safe.push(sanitized);
    if (safe.length >= MAX_RULES_COUNT) {
      break;
    }
  }
  return safe;
};

export const sanitizeParentalControlSettings = (candidate: Partial<ParentalControlSettings> | null | undefined): ParentalControlSettings => {
  const mode = candidate?.mode === 'blocklist' || candidate?.mode === 'allowlist' ? candidate.mode : 'off';
  return {
    mode,
    rules: sanitizeRuleList(Array.isArray(candidate?.rules) ? candidate.rules : []),
    exceptions: sanitizeRuleList(Array.isArray(candidate?.exceptions) ? candidate.exceptions : [])
  };
};

export const checkUrlAllowed = (rawUrl: string, settings: ParentalControlSettings): PolicyDecision => {
  try {
    const url = new URL(rawUrl);
    if (url.protocol === 'app:') {
      return { allowed: true, reason: 'allowed_internal', host: null };
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return { allowed: false, reason: 'invalid_or_unsupported_url', host: null };
    }

    const host = hostFromUrl(rawUrl);
    if (!host) {
      return { allowed: false, reason: 'invalid_or_unsupported_url', host: null };
    }

    const safe = sanitizeParentalControlSettings(settings);

    if (safe.mode === 'off') {
      return { allowed: true, reason: 'allowed_off', host };
    }

    if (safe.exceptions.some((rule) => hostMatchesRule(host, rule))) {
      return { allowed: true, reason: 'allowed_exception', host };
    }

    const listed = safe.rules.some((rule) => hostMatchesRule(host, rule));

    if (safe.mode === 'blocklist') {
      return listed
        ? { allowed: false, reason: 'blocked_by_blocklist', host }
        : { allowed: true, reason: 'allowed_off', host };
    }

    return listed
      ? { allowed: true, reason: 'allowed_off', host }
      : { allowed: false, reason: 'blocked_not_in_allowlist', host };
  } catch {
    return { allowed: false, reason: 'invalid_or_unsupported_url', host: null };
  }
};

export const toBlockedPageUrl = (rawUrl: string, reason: PolicyReason, locale: 'en' | 'ru' = 'en'): string => {
  const encodedUrl = encodeURIComponent(rawUrl);
  const encodedReason = encodeURIComponent(reason);
  const encodedLocale = encodeURIComponent(locale);
  return `app://blocked?url=${encodedUrl}&reason=${encodedReason}&lang=${encodedLocale}`;
};
