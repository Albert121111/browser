type Level = 'INFO' | 'WARN' | 'ERROR';

const prefix = (level: Level, scope: string): string => `[${level}] [${scope}]`;

export const logInfo = (scope: string, message: string, meta?: unknown): void => {
  if (meta === undefined) {
    console.info(`${prefix('INFO', scope)} ${message}`);
    return;
  }

  console.info(`${prefix('INFO', scope)} ${message}`, meta);
};

export const logWarn = (scope: string, message: string, meta?: unknown): void => {
  if (meta === undefined) {
    console.warn(`${prefix('WARN', scope)} ${message}`);
    return;
  }

  console.warn(`${prefix('WARN', scope)} ${message}`, meta);
};

export const logError = (scope: string, message: string, error: unknown): void => {
  console.error(`${prefix('ERROR', scope)} ${message}`, error);
};
