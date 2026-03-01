export type TopSite = {
  origin: string;
  title: string;
  score: number;
  pinned: boolean;
};

type HistoryEntryLike = { url: string; title: string; timestamp: number };

const toOrigin = (rawUrl: string): string | null => {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
};

export const buildTopSites = (history: HistoryEntryLike[], pinnedOrigins: string[], limit = 8): TopSite[] => {
  const pinnedSet = new Set(pinnedOrigins);
  const map = new Map<string, TopSite>();

  for (const entry of history) {
    const origin = toOrigin(entry.url);
    if (!origin) {
      continue;
    }

    const existing = map.get(origin);
    if (existing) {
      existing.score += 1;
      if (!existing.title && entry.title.trim()) {
        existing.title = entry.title.trim();
      }
      continue;
    }

    map.set(origin, {
      origin,
      title: entry.title.trim() || origin,
      score: 1,
      pinned: pinnedSet.has(origin)
    });
  }

  const result = Array.from(map.values()).map((site) => ({ ...site, pinned: pinnedSet.has(site.origin) }));
  result.sort((a, b) => {
    if (a.pinned !== b.pinned) {
      return a.pinned ? -1 : 1;
    }

    if (a.score !== b.score) {
      return b.score - a.score;
    }

    return a.origin.localeCompare(b.origin);
  });

  return result.slice(0, Math.max(1, limit));
};
