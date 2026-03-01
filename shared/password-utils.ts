export const normalizeOrigin = (rawUrl: string): string | null => {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }

    if (!parsed.hostname) {
      return null;
    }

    const scheme = parsed.protocol;
    const host = parsed.hostname.toLowerCase();
    const port = parsed.port;

    if (!port) {
      return `${scheme}//${host}`;
    }

    const defaultPort = scheme === 'https:' ? '443' : '80';
    if (port === defaultPort) {
      return `${scheme}//${host}`;
    }

    return `${scheme}//${host}:${port}`;
  } catch {
    return null;
  }
};

export const isExactOriginMatch = (a: string, b: string): boolean => {
  const left = normalizeOrigin(a);
  const right = normalizeOrigin(b);
  if (!left || !right) {
    return false;
  }
  return left === right;
};
