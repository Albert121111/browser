import { describe, expect, it } from 'vitest';
import { sanitizePerformanceSnapshot, type PerformanceSnapshot } from '../shared/performance-utils';

describe('performance-utils', () => {
  const fallback: PerformanceSnapshot = {
    tabsCount: 2,
    activeTabId: 'a',
    processes: [],
    activePageLoadMs: null
  };

  it('keeps valid metrics format', () => {
    const safe = sanitizePerformanceSnapshot(
      {
        tabsCount: 3,
        activeTabId: 'b',
        processes: [{ pid: 1, type: 'Browser', memoryMb: 45.1 }],
        activePageLoadMs: 1200
      },
      fallback
    );

    expect(safe.tabsCount).toBe(3);
    expect(safe.processes).toHaveLength(1);
  });

  it('degrades gracefully for null/undefined', () => {
    expect(sanitizePerformanceSnapshot(null, fallback)).toEqual(fallback);
    expect(sanitizePerformanceSnapshot(undefined, fallback)).toEqual(fallback);
  });
});
