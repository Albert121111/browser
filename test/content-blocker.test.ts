import { describe, expect, it } from 'vitest';
import { compileBlockRules, parseImportedBlockList, shouldBlockHostname } from '../shared/content-blocker';

describe('compileBlockRules', () => {
  it('compiles valid domain and wildcard rules and rejects invalid ones', () => {
    const { rules, rejected } = compileBlockRules([
      'doubleclick.net',
      '*.tracker.com',
      'tracking.*',
      'bad rule with spaces',
      'javascript:alert(1)',
      '# comment'
    ]);

    expect(rules.length).toBe(3);
    expect(rejected.length).toBe(2);
  });
});

describe('shouldBlockHostname', () => {
  const compiled = compileBlockRules([
    'doubleclick.net',
    '*.tracker.com',
    'tracking.*',
    '*.analytics.*',
    'ads.example.org',
    'metrics.example.com',
    '*.ads.*',
    'adserver.net',
    '*.beacon.io',
    'pixel.example',
    '*.telemetry.*',
    '*.stats.*'
  ]).rules;

  const cases: Array<{ host: string; blocked: boolean }> = [
    { host: 'doubleclick.net', blocked: true },
    { host: 'a.doubleclick.net', blocked: true },
    { host: 'example.com', blocked: false },
    { host: 'sub.tracker.com', blocked: true },
    { host: 'tracker.com', blocked: false },
    { host: 'tracking.io', blocked: true },
    { host: 'tracking.example.org', blocked: true },
    { host: 'secure-tracking.org', blocked: false },
    { host: 'cdn.analytics.com', blocked: true },
    { host: 'analytics.local', blocked: false },
    { host: 'ads.example.org', blocked: true },
    { host: 'a.ads.example.org', blocked: true },
    { host: 'metrics.example.com', blocked: true },
    { host: 'img.ads.cdn', blocked: true },
    { host: 'adserver.net', blocked: true },
    { host: 'cdn.beacon.io', blocked: true },
    { host: 'pixel.example', blocked: true },
    { host: 'web.telemetry.dev', blocked: true },
    { host: 'cdn.stats.net', blocked: true },
    { host: 'firstparty.site', blocked: false },
    { host: '', blocked: false },
    { host: '   ', blocked: false },
    { host: 'subdomain.example.co.uk', blocked: false },
    { host: 'track.er.com', blocked: false },
    { host: 'TRAcKIng.io', blocked: true }
  ];

  for (const entry of cases) {
    it(`matches ${entry.host} => ${entry.blocked}`, () => {
      expect(shouldBlockHostname(entry.host, compiled)).toBe(entry.blocked);
    });
  }
});

describe('parseImportedBlockList', () => {
  it('parses list lines and removes comments/empty lines', () => {
    const lines = parseImportedBlockList('# comment\n\nexample.com\n*.tracker.com\n  \n#x\n');
    expect(lines).toEqual(['example.com', '*.tracker.com']);
  });
});
