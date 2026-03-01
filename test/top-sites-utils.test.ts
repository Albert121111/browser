import { describe, expect, it } from 'vitest';
import { buildTopSites } from '../shared/top-sites-utils';

describe('top-sites utils', () => {
  it('ranks by frequency and deduplicates by origin', () => {
    const history = [
      { url: 'https://a.example/page-1', title: 'A1', timestamp: 1 },
      { url: 'https://b.example/home', title: 'B', timestamp: 2 },
      { url: 'https://a.example/page-2', title: 'A2', timestamp: 3 },
      { url: 'https://a.example/page-3', title: 'A3', timestamp: 4 }
    ];

    const top = buildTopSites(history, [], 5);
    expect(top[0]?.origin).toBe('https://a.example');
    expect(top[0]?.score).toBe(3);
    expect(top[1]?.origin).toBe('https://b.example');
  });

  it('puts pinned sites first', () => {
    const history = [
      { url: 'https://a.example/page', title: 'A', timestamp: 1 },
      { url: 'https://b.example/page', title: 'B', timestamp: 2 },
      { url: 'https://b.example/page-2', title: 'B2', timestamp: 3 }
    ];

    const top = buildTopSites(history, ['https://a.example'], 5);
    expect(top[0]?.origin).toBe('https://a.example');
    expect(top[0]?.pinned).toBe(true);
  });
});
