import { app } from 'electron';
import { existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import path from 'node:path';

type Level = 'INFO' | 'WARN' | 'ERROR';

type RecentErrorEntry = {
  timestamp: string;
  scope: string;
  message: string;
  detail: string;
};

const MAX_LOG_FILE_BYTES = 1024 * 1024;
const MAX_LOG_BACKUP_BYTES = 1024 * 1024;
const MAX_RECENT_ERRORS = 100;
const recentErrors: RecentErrorEntry[] = [];

const redactUrlLikeText = (value: string): string => value.replace(/https?:\/\/[^\s)]+/g, (candidate) => {
  try {
    const parsed = new URL(candidate);
    parsed.search = '';
    return parsed.toString();
  } catch {
    return candidate;
  }
});

const formatPrefix = (level: Level, scope: string): string => `[${new Date().toISOString()}] [${level}] [${scope}]`;

const getLogDir = (): string => path.join(app.getPath('userData'), 'logs');
const getLogFilePath = (): string => path.join(getLogDir(), 'main.log');
const getBackupLogFilePath = (): string => path.join(getLogDir(), 'main.log.1');

const ensureLogDir = (): void => {
  const dir = getLogDir();
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
};

const rotateLogsIfNeeded = (): void => {
  try {
    ensureLogDir();
    const logFile = getLogFilePath();
    if (!existsSync(logFile)) {
      return;
    }

    const size = statSync(logFile).size;
    if (size < MAX_LOG_FILE_BYTES) {
      return;
    }

    const backup = getBackupLogFilePath();
    if (existsSync(backup) && statSync(backup).size > MAX_LOG_BACKUP_BYTES) {
      renameSync(backup, `${backup}.old`);
    }

    renameSync(logFile, backup);
  } catch {
    // ignore logger rotation errors
  }
};

const writeToFile = async (line: string): Promise<void> => {
  try {
    rotateLogsIfNeeded();
    ensureLogDir();
    await appendFile(getLogFilePath(), `${line}\n`, 'utf8');
  } catch {
    // ignore logger file write errors
  }
};

const writeLog = (level: Level, scope: string, message: string, meta?: unknown): void => {
  const prefix = formatPrefix(level, scope);
  const lineRaw = meta === undefined ? `${prefix} ${message}` : `${prefix} ${message} ${JSON.stringify(meta)}`;
  const line = redactUrlLikeText(lineRaw);

  if (level === 'INFO') console.info(line);
  if (level === 'WARN') console.warn(line);
  if (level === 'ERROR') console.error(line);

  void writeToFile(line);
};

export const logInfo = (scope: string, message: string, meta?: unknown): void => {
  writeLog('INFO', scope, message, meta);
};

export const logWarn = (scope: string, message: string, meta?: unknown): void => {
  writeLog('WARN', scope, message, meta);
};

export const logError = (scope: string, message: string, error: unknown): void => {
  const detail = redactUrlLikeText(typeof error === 'string' ? error : JSON.stringify(error));
  recentErrors.unshift({ timestamp: new Date().toISOString(), scope, message: redactUrlLikeText(message), detail });
  if (recentErrors.length > MAX_RECENT_ERRORS) {
    recentErrors.length = MAX_RECENT_ERRORS;
  }
  writeLog('ERROR', scope, message, error);
};

export const getLogFileCandidates = (): string[] => [getLogFilePath(), getBackupLogFilePath()];

export const getRecentErrors = (limit = 20): RecentErrorEntry[] => recentErrors.slice(0, Math.max(0, Math.min(limit, MAX_RECENT_ERRORS)));
