export type RuleKind = 'domain' | 'wildcard';

export type CompiledRule = {
  kind: RuleKind;
  source: string;
  match: (hostname: string) => boolean;
};

export type CompileRulesResult = {
  rules: CompiledRule[];
  rejected: string[];
};

export const BUILTIN_BLOCKLIST: string[] = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'adservice.google.ru',
  'adnxs.com',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
  'scorecardresearch.com',
  'quantserve.com',
  'zedo.com',
  'hotjar.com',
  'fullstory.com',
  'newrelic.com',
  'segment.com',
  'mixpanel.com',
  'optimizely.com',
  'facebook.net',
  'connect.facebook.net',
  'analytics.twitter.com',
  'ads-twitter.com',
  'snapads.com',
  'branch.io',
  'appsflyer.com',
  'adjust.com',
  'advertising.com',
  'rubiconproject.com',
  'openx.net',
  'pubmatic.com',
  'moatads.com',
  'adsystem.com',
  'tracking.*',
  '*.tracker.com',
  '*.analytics.*',
  '*.doubleclick.net'
];

const MAX_RULE_LENGTH = 255;
const DOMAIN_RE = /^[a-z0-9.-]+$/;
const WILDCARD_RE = /^[a-z0-9.*-]+$/;

const normalizeRule = (value: string): string => value.trim().toLowerCase();

const compileDomainRule = (source: string): CompiledRule => {
  const needle = source.replace(/^\.+|\.+$/g, '');
  return {
    kind: 'domain',
    source,
    match: (hostname: string) => hostname === needle || hostname.endsWith(`.${needle}`)
  };
};

const escapeRegexLiteral = (value: string): string => value.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');

const compileWildcardRule = (source: string): CompiledRule => {
  const pattern = `^${escapeRegexLiteral(source).replace(/\*/g, '.*')}$`;
  const regex = new RegExp(pattern, 'i');
  return {
    kind: 'wildcard',
    source,
    match: (hostname: string) => regex.test(hostname)
  };
};

export const compileBlockRules = (rawRules: string[]): CompileRulesResult => {
  const rules: CompiledRule[] = [];
  const rejected: string[] = [];

  for (const raw of rawRules) {
    const normalized = normalizeRule(raw);
    if (!normalized || normalized.startsWith('#')) {
      continue;
    }

    if (normalized.length > MAX_RULE_LENGTH) {
      rejected.push(raw);
      continue;
    }

    if (normalized.includes('*')) {
      if (!WILDCARD_RE.test(normalized)) {
        rejected.push(raw);
        continue;
      }
      rules.push(compileWildcardRule(normalized));
      continue;
    }

    if (!DOMAIN_RE.test(normalized) || normalized.startsWith('-') || normalized.endsWith('-')) {
      rejected.push(raw);
      continue;
    }

    rules.push(compileDomainRule(normalized));
  }

  return { rules, rejected };
};

export const parseImportedBlockList = (content: string, limit = 5000): string[] => {
  const lines = content
    .split(/\r?\n/g)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
    .slice(0, limit);

  return lines;
};

export const shouldBlockHostname = (hostname: string, compiledRules: CompiledRule[]): boolean => {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) {
    return false;
  }

  return compiledRules.some((rule) => rule.match(normalized));
};
