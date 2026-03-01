export type PerformanceProcessMetric = {
  pid: number;
  type: string;
  memoryMb: number | null;
};

export type PerformanceSnapshot = {
  tabsCount: number;
  activeTabId: string | null;
  processes: PerformanceProcessMetric[];
  activePageLoadMs: number | null;
};

export const sanitizePerformanceSnapshot = (
  value: unknown,
  fallback: PerformanceSnapshot
): PerformanceSnapshot => {
  if (!value || typeof value !== 'object') {
    return fallback;
  }

  const candidate = value as Partial<PerformanceSnapshot>;
  return {
    tabsCount: typeof candidate.tabsCount === 'number' ? candidate.tabsCount : fallback.tabsCount,
    activeTabId: typeof candidate.activeTabId === 'string' || candidate.activeTabId === null ? candidate.activeTabId : fallback.activeTabId,
    processes: Array.isArray(candidate.processes)
      ? candidate.processes.filter((entry): entry is PerformanceProcessMetric => {
        if (!entry || typeof entry !== 'object') {
          return false;
        }

        const c = entry as Partial<PerformanceProcessMetric>;
        return typeof c.pid === 'number' && typeof c.type === 'string' && (typeof c.memoryMb === 'number' || c.memoryMb === null);
      })
      : fallback.processes,
    activePageLoadMs: typeof candidate.activePageLoadMs === 'number' ? candidate.activePageLoadMs : null
  };
};
