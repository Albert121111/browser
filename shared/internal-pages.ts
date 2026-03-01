export const INTERNAL_PAGE_ROUTES = ['newtab', 'settings', 'history', 'bookmarks', 'downloads', 'passwords', 'extensions', 'sync', 'performance', 'blocked', 'diagnostics'] as const;

export type InternalPageRoute = (typeof INTERNAL_PAGE_ROUTES)[number];

const internalRouteSet = new Set<string>(INTERNAL_PAGE_ROUTES);

export const toInternalPageUrl = (route: InternalPageRoute): string => `app://${route}`;

export const parseInternalPageUrl = (rawUrl: string): InternalPageRoute | null => {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'app:') {
      return null;
    }

    const host = url.hostname;
    if (!internalRouteSet.has(host)) {
      return null;
    }

    return host as InternalPageRoute;
  } catch {
    return null;
  }
};
