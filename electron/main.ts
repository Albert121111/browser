import { app, BrowserView, BrowserWindow, Menu, clipboard, crashReporter, dialog, ipcMain, protocol, session, shell } from 'electron';
import type { DownloadItem, MenuItemConstructorOptions } from 'electron';
import { autoUpdater } from 'electron-updater';
import Store from 'electron-store';
import { readFile } from 'node:fs/promises';
import { readFile as readNodeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseInternalPageUrl, toInternalPageUrl, type InternalPageRoute } from '../shared/internal-pages.js';
import { getProfileDataPath, isValidProfileId, sanitizeProfileName, type ProfileMeta } from '../shared/profile-utils.js';
import { parseInputToUrlOrSearch, sanitizeUrl, validateAllowedNavigationTarget } from '../shared/url-utils.js';
import { isExactOriginMatch, normalizeOrigin } from '../shared/password-utils.js';
import { BUILTIN_BLOCKLIST, compileBlockRules, parseImportedBlockList, shouldBlockHostname, type CompiledRule } from '../shared/content-blocker.js';
import { sanitizeExtensionPath, toggleExtensionEnabledById } from '../shared/extensions-utils.js';
import { normalizeReaderArticle, type ReaderArticle } from '../shared/reader-utils.js';
import { decryptBackupPayload, encryptBackupPayload, type BackupPayload, type EncryptedBackupFile } from '../shared/sync-utils.js';
import { sanitizePerformanceSnapshot, type PerformanceProcessMetric, type PerformanceSnapshot } from '../shared/performance-utils.js';
import { buildGoogleTranslateUrl } from '../shared/translate-utils.js';
import { checkUrlAllowed, sanitizeParentalControlSettings, toBlockedPageUrl } from '../shared/parental-control.js';
import { canOpenDevTools } from '../shared/devtools-guard.js';
import {
  DEFAULT_SETTINGS,
  isBrowserSettings,
  mergeSettings,
  sanitizeZoomPercent,
  type BrowserSettings,
  type PermissionKey,
  type SitePermissionRule
} from '../shared/settings.js';
import { getLogFileCandidates, getRecentErrors, logError, logInfo, logWarn } from './logger.js';

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { secure: true, standard: true, supportFetchAPI: true } }
]);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDev = process.env.NODE_ENV !== 'production';
const rendererDevUrl = 'http://localhost:5173';
const TOOLBAR_HEIGHT = 124;
const MAX_INPUT_LENGTH = 2048;
const MAX_HISTORY_ENTRIES = 2000;

type TabId = string;
type NavigationState = { canGoBack: boolean; canGoForward: boolean };
type TabState = { id: TabId; title: string; url: string; isNewTab: boolean; isPrivate: boolean; canGoBack: boolean; canGoForward: boolean };
type RuntimeTab = TabState & { view: BrowserView | null; navigationToken: number; navigationStartedAt: number | null; lastLoadDurationMs: number | null };
type BookmarkEntry = { url: string; title: string; createdAt: number };
type HistoryEntry = { url: string; title: string; timestamp: number };

type DownloadStatus = 'progressing' | 'paused' | 'completed' | 'cancelled' | 'interrupted';
type DownloadEntry = {
  id: string;
  fileName: string;
  savePath: string;
  totalBytes: number;
  receivedBytes: number;
  speedBytesPerSec: number;
  status: DownloadStatus;
};

type FindInPageResult = {
  requestId: number;
  activeMatchOrdinal: number;
  matches: number;
  finalUpdate: boolean;
};

type UpdateStatus =
  | { state: 'idle'; message: string }
  | { state: 'checking'; message: string }
  | { state: 'available'; message: string }
  | { state: 'downloading'; message: string }
  | { state: 'downloaded'; message: string }
  | { state: 'error'; message: string };

type AppCommand =
  | 'file.newTab'
  | 'file.newWindow'
  | 'file.newIncognitoWindow'
  | 'file.closeTab'
  | 'file.closeWindow'
  | 'view.reload'
  | 'view.hardReload'
  | 'view.zoomIn'
  | 'view.zoomOut'
  | 'view.zoomReset'
  | 'view.toggleFullscreen'
  | 'view.toggleDevTools'
  | 'history.back'
  | 'history.forward'
  | 'history.show'
  | 'bookmarks.show'
  | 'bookmarks.add'
  | 'help.about'
  | 'help.checkUpdates'
  | 'help.showDiagnostics'
  | 'help.exportDiagnostics';

type BlockedRequestRecord = {
  tabId: string;
  url: string;
  reason: string;
  timestamp: number;
};

type PermissionPromptDecision = 'allow_once' | 'deny_always';
type SupportedPermission = PermissionKey;
type PendingPermissionRequest = {
  id: string;
  origin: string;
  domain: string;
  permission: SupportedPermission;
  resolve: (allowed: boolean) => void;
  timeout: NodeJS.Timeout;
};


type PasswordCredentialMeta = {
  id: string;
  origin: string;
  username: string;
  createdAt: number;
  updatedAt: number;
};

type PasswordSavePromptPayload = {
  tabId: string;
  origin: string;
  username: string;
};

type PendingPasswordCandidate = PasswordSavePromptPayload & { createdAt: number };

type ProfilesMetaStoreData = {
  version: 1;
  activeProfileId: string;
  profiles: ProfileMeta[];
};


type ExtensionEntry = {
  id: string;
  name: string;
  path: string;
  enabled: boolean;
  version: string;
};

type ExtensionsState = {
  developerModeEnabled: boolean;
  items: ExtensionEntry[];
};

type PersistedData = {
  bookmarks: BookmarkEntry[];
  history: HistoryEntry[];
  settings: BrowserSettings;
  sessionSnapshot: SessionSnapshot;
  lastExitClean: boolean;
  settingsVersion: number;
  downloadDirectory: string;
  passwordsMeta: PasswordCredentialMeta[];
  profileDataVersion: number;
  extensions: ExtensionsState;
};

type SessionTabSnapshot = {
  url: string;
  title: string;
  isPrivate: boolean;
};

type SessionSnapshot = {
  tabs: SessionTabSnapshot[];
  activeTabIndex: number;
};

const INTERNAL_PAGE_FILES: Record<InternalPageRoute, string> = {
  newtab: 'newtab.html',
  settings: 'settings.html',
  history: 'history.html',
  bookmarks: 'bookmarks.html',
  downloads: 'downloads.html',
  passwords: 'passwords.html',
  extensions: 'extensions.html',
  sync: 'sync.html',
  performance: 'performance.html',
  blocked: 'blocked.html',
  diagnostics: 'diagnostics.html'
};


type DiagnosticsSnapshot = {
  versions: { electron?: string; chromium?: string; node?: string };
  profiles: ProfileMeta[];
  activeProfileId: string;
  partitions: string[];
  recentErrors: ReturnType<typeof getRecentErrors>;
};

const browserState: { mainWindow: BrowserWindow | null; tabs: RuntimeTab[]; activeTabId: TabId | null } = {
  mainWindow: null,
  tabs: [],
  activeTabId: null
};

const runtimePrefs = { settings: DEFAULT_SETTINGS };
const downloadEntries = new Map<string, DownloadEntry>();
const activeDownloads = new Map<string, { item: DownloadItem; lastBytes: number; lastTime: number }>();
const pendingPermissionRequests = new Map<string, PendingPermissionRequest>();
const recentlyClosedTabs: SessionTabSnapshot[] = [];
const downloadListenerAttachedSessions = new WeakSet<Electron.Session>();
const pendingPasswordCandidatesByTab = new Map<string, PendingPasswordCandidate>();
const passwordPromptedTabs = new Set<string>();

const PASSWORD_SERVICE_BASE = 'electron-react-browser-passwords';

type KeytarClient = {
  setPassword: (service: string, account: string, password: string) => Promise<void>;
  getPassword: (service: string, account: string) => Promise<string | null>;
  deletePassword: (service: string, account: string) => Promise<boolean>;
};

let keytarClientPromise: Promise<KeytarClient | null> | null = null;
let persistSessionTimeout: NodeJS.Timeout | null = null;
let periodicPersistTimer: NodeJS.Timeout | null = null;
let isAppClosing = false;

const SESSION_SAVE_DEBOUNCE_MS = 800;
const SESSION_SAVE_INTERVAL_MS = 30000;
const MAX_RECENTLY_CLOSED_TABS = 20;
const ZOOM_STEP = 0.1;
const MIN_ZOOM_FACTOR = 0.25;
const MAX_ZOOM_FACTOR = 3;
const INCOGNITO_PARTITION = 'incognito-browser-session';

const configuredSessions = new WeakSet<Electron.Session>();
const configuredNetworkSessions = new WeakSet<Electron.Session>();
let updateStatus: UpdateStatus = { state: 'idle', message: '' };
let compiledContentBlockerRules: CompiledRule[] = [];
const blockedRequestsByTab = new Map<string, BlockedRequestRecord[]>();
const logRateLimiter = new Map<string, number>();

const MAX_BLOCKED_RECORDS_PER_TAB = 50;
const BLOCK_LOG_INTERVAL_MS = 5000;

const getKeytarClient = async (): Promise<KeytarClient | null> => {
  if (!keytarClientPromise) {
    keytarClientPromise = import('keytar').then((mod) => mod.default ?? mod).catch((error) => {
      logWarn('main', 'keytar module is unavailable, password manager disabled', error);
      return null;
    });
  }

  return keytarClientPromise;
};


const appDataRoot = path.join(app.getPath('appData'), app.getName());
const profilesRootDir = path.join(appDataRoot, 'profiles');

const profileMetaStore = new Store<ProfilesMetaStoreData>({
  name: 'profiles-meta',
  cwd: appDataRoot,
  defaults: {
    version: 1,
    activeProfileId: 'default',
    profiles: [{ id: 'default', name: 'Default', color: '#3b82f6' }]
  }
});

const readSafeProfilesMeta = (): ProfilesMetaStoreData => {
  try {
    const raw = profileMetaStore.store as Partial<ProfilesMetaStoreData>;
    const profiles = Array.isArray(raw.profiles)
      ? raw.profiles.filter((entry): entry is ProfileMeta =>
        typeof entry?.id === 'string'
        && isValidProfileId(entry.id)
        && typeof entry.name === 'string'
        && typeof entry.color === 'string')
      : [];
    const safeProfiles = profiles.length > 0 ? profiles : [{ id: 'default', name: 'Default', color: '#3b82f6' }];

    const active = typeof raw.activeProfileId === 'string' && safeProfiles.some((entry) => entry.id === raw.activeProfileId)
      ? raw.activeProfileId
      : safeProfiles[0].id;

    const safe: ProfilesMetaStoreData = { version: 1, profiles: safeProfiles, activeProfileId: active };
    profileMetaStore.store = safe;
    return safe;
  } catch (error) {
    logError('main', 'Failed to read profiles meta store', error);
    const fallback: ProfilesMetaStoreData = {
      version: 1,
      activeProfileId: 'default',
      profiles: [{ id: 'default', name: 'Default', color: '#3b82f6' }]
    };
    profileMetaStore.store = fallback;
    return fallback;
  }
};

const cliProfileId = process.env.BROWSER_PROFILE_ID ?? '';
const initialProfilesMeta = readSafeProfilesMeta();
const activeProfileId = isValidProfileId(cliProfileId) && initialProfilesMeta.profiles.some((entry) => entry.id === cliProfileId)
  ? cliProfileId
  : initialProfilesMeta.activeProfileId;

profileMetaStore.set('activeProfileId', activeProfileId);
app.setPath('userData', getProfileDataPath(profilesRootDir, activeProfileId));
const PROFILE_PARTITION = `persist:profile-${activeProfileId}`;
const PASSWORD_SERVICE = `${PASSWORD_SERVICE_BASE}-${activeProfileId}`;

const permissionMap: Record<string, SupportedPermission | null> = {
  media: 'camera',
  microphone: 'microphone',
  geolocation: 'geolocation'
};

const store = new Store<PersistedData>({
  name: 'browser-data',
  defaults: {
    bookmarks: [],
    history: [],
    settings: DEFAULT_SETTINGS,
    settingsVersion: 8,
    sessionSnapshot: {
      tabs: [{ url: toInternalPageUrl('newtab'), title: 'New Tab', isPrivate: false }],
      activeTabIndex: 0
    },
    lastExitClean: true,
    downloadDirectory: app.getPath('downloads'),
    passwordsMeta: [],
    profileDataVersion: 1,
    extensions: { developerModeEnabled: false, items: [] }
  }
});

const getInternalPagesDir = (): string => path.resolve(__dirname, '../internal-pages');
const isSafeHttpUrl = (rawUrl: string): boolean => validateAllowedNavigationTarget(rawUrl)?.type === 'web';

const sanitizeFilename = (rawName: string): string => {
  const base = path.basename(rawName || 'download');
  const cleaned = base.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();
  return cleaned.length > 0 ? cleaned : 'download';
};

const isBookmarkEntry = (value: unknown): value is BookmarkEntry => {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Partial<BookmarkEntry>;
  return typeof c.url === 'string' && typeof c.title === 'string' && typeof c.createdAt === 'number';
};

const isHistoryEntry = (value: unknown): value is HistoryEntry => {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Partial<HistoryEntry>;
  return typeof c.url === 'string' && typeof c.title === 'string' && typeof c.timestamp === 'number';
};

const isAllowedStoredUrl = (url: string): boolean => isSafeHttpUrl(url) || parseInternalPageUrl(url) !== null;

const enforceParentalControl = (url: string): { allowed: boolean; blockedPageUrl: string | null; reason: string } => {
  const decision = checkUrlAllowed(url, sanitizeParentalControlSettings(runtimePrefs.settings.parentalControl));
  if (decision.allowed) {
    return { allowed: true, blockedPageUrl: null, reason: decision.reason };
  }

  return {
    allowed: false,
    blockedPageUrl: toBlockedPageUrl(url, decision.reason, runtimePrefs.settings.locale),
    reason: decision.reason
  };
};

const isPasswordCredentialMeta = (value: unknown): value is PasswordCredentialMeta => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<PasswordCredentialMeta>;
  return (
    typeof candidate.id === 'string'
    && typeof candidate.origin === 'string'
    && normalizeOrigin(candidate.origin) !== null
    && typeof candidate.username === 'string'
    && typeof candidate.createdAt === 'number'
    && typeof candidate.updatedAt === 'number'
  );
};

const readSafePasswordMeta = (): PasswordCredentialMeta[] => {
  try {
    const raw = store.get('passwordsMeta');
    if (!Array.isArray(raw)) {
      store.set('passwordsMeta', []);
      return [];
    }

    const normalized = raw
      .filter((entry): entry is PasswordCredentialMeta => isPasswordCredentialMeta(entry))
      .map((entry) => ({ ...entry, origin: normalizeOrigin(entry.origin) ?? entry.origin }))
      .slice(0, 2000);

    if (normalized.length !== raw.length) {
      store.set('passwordsMeta', normalized);
    }

    return normalized;
  } catch (error) {
    logError('main', 'Failed to read password metadata', error);
    store.set('passwordsMeta', []);
    return [];
  }
};

const writePasswordMeta = (entries: PasswordCredentialMeta[]): PasswordCredentialMeta[] => {
  const safe = entries.filter((entry) => isPasswordCredentialMeta(entry)).slice(0, 2000);
  store.set('passwordsMeta', safe);
  return safe;
};

const ensureProfileDataVersion = (): void => {
  try {
    const raw = store.get('profileDataVersion');
    if (raw !== 1) {
      store.set('profileDataVersion', 1);
    }
  } catch (error) {
    logWarn('main', 'Failed to ensure profile data version', error);
    store.set('profileDataVersion', 1);
  }
};


const isExtensionEntry = (value: unknown): value is ExtensionEntry => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const c = value as Partial<ExtensionEntry>;
  return typeof c.id === 'string'
    && typeof c.name === 'string'
    && typeof c.path === 'string'
    && typeof c.enabled === 'boolean'
    && typeof c.version === 'string';
};

const readSafeExtensionsState = (): ExtensionsState => {
  try {
    const raw = store.get('extensions');
    if (typeof raw !== 'object' || raw === null) {
      const fallback: ExtensionsState = { developerModeEnabled: false, items: [] };
      store.set('extensions', fallback);
      return fallback;
    }

    const candidate = raw as Partial<ExtensionsState>;
    const safe: ExtensionsState = {
      developerModeEnabled: candidate.developerModeEnabled === true,
      items: Array.isArray(candidate.items) ? candidate.items.filter((entry): entry is ExtensionEntry => isExtensionEntry(entry)).slice(0, 50) : []
    };
    store.set('extensions', safe);
    return safe;
  } catch (error) {
    logError('main', 'Failed to read extensions state', error);
    const fallback: ExtensionsState = { developerModeEnabled: false, items: [] };
    store.set('extensions', fallback);
    return fallback;
  }
};

const writeExtensionsState = (state: ExtensionsState): ExtensionsState => {
  const safe: ExtensionsState = {
    developerModeEnabled: state.developerModeEnabled === true,
    items: state.items.filter((entry) => isExtensionEntry(entry)).slice(0, 50)
  };
  store.set('extensions', safe);
  return safe;
};

const getProfileSession = (): Electron.Session => session.fromPartition(PROFILE_PARTITION);

const unloadManagedExtensions = async (): Promise<void> => {
  const targetSession = getProfileSession();
  for (const ext of readSafeExtensionsState().items) {
    try {
      if (targetSession.getExtension(ext.name)) {
        targetSession.removeExtension(ext.name);
      }
    } catch (error) {
      logWarn('extensions', 'Failed to unload extension', { error, extension: ext.name });
    }
  }
};

const loadEnabledExtensions = async (): Promise<void> => {
  const state = readSafeExtensionsState();
  await unloadManagedExtensions();
  if (!state.developerModeEnabled) {
    return;
  }

  const targetSession = getProfileSession();
  for (const ext of state.items) {
    if (!ext.enabled) {
      continue;
    }

    try {
      await targetSession.loadExtension(ext.path, { allowFileAccess: false });
    } catch (error) {
      logWarn('extensions', 'Failed to load extension', { error, path: ext.path, name: ext.name });
    }
  }
};

const readSafeSettings = (): BrowserSettings => {
  try {
    const maybeVersion = store.get('settingsVersion');
    const version = typeof maybeVersion === 'number' ? maybeVersion : 0;
    const raw = store.get('settings');

    let next = DEFAULT_SETTINGS;
    if (isBrowserSettings(raw)) {
      next = raw;
    } else if (typeof raw === 'object' && raw !== null) {
      next = mergeSettings(raw as Partial<BrowserSettings>);
    }

    if (version !== 8 || !isBrowserSettings(raw)) {
      store.set('settingsVersion', 8);
      store.set('settings', next);
    }

    runtimePrefs.settings = next;
    buildCompiledContentBlockerRules();
    return next;
  } catch (error) {
    logError('main', 'Failed to read settings; fallback to defaults', error);
    runtimePrefs.settings = DEFAULT_SETTINGS;
    buildCompiledContentBlockerRules();
    store.set('settingsVersion', 8);
    store.set('settings', DEFAULT_SETTINGS);
    return DEFAULT_SETTINGS;
  }
};

const readDownloadDirectory = (): string => {
  try {
    const raw = store.get('downloadDirectory');
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      const fallback = app.getPath('downloads');
      store.set('downloadDirectory', fallback);
      return fallback;
    }

    return raw;
  } catch (error) {
    logError('main', 'Failed to read download directory setting', error);
    return app.getPath('downloads');
  }
};

const writeDownloadDirectory = (directory: string): void => {
  try {
    store.set('downloadDirectory', directory);
  } catch (error) {
    logError('main', 'Failed to persist download directory', error);
  }
};

const writeSettings = (settings: BrowserSettings): void => {
  try {
    store.set('settingsVersion', 8);
    store.set('settings', settings);
    runtimePrefs.settings = settings;
    buildCompiledContentBlockerRules();
  } catch (error) {
    logError('main', 'Failed to persist settings', error);
  }
};

const getDomainFromUrl = (rawUrl: string): string | null => {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
};

const getSitePermissionRule = (domain: string): SitePermissionRule => {
  const stored = runtimePrefs.settings.privacy.sitePermissions[domain];
  if (!stored) {
    return {
      camera: 'prompt',
      microphone: 'prompt',
      geolocation: 'prompt'
    };
  }

  return stored;
};

const updateSitePermissionRule = (domain: string, permission: SupportedPermission, value: 'deny'): void => {
  const current = getSitePermissionRule(domain);
  const next: BrowserSettings = {
    ...runtimePrefs.settings,
    privacy: {
      ...runtimePrefs.settings.privacy,
      sitePermissions: {
        ...runtimePrefs.settings.privacy.sitePermissions,
        [domain]: {
          ...current,
          [permission]: value
        }
      }
    }
  };

  writeSettings(mergeSettings(next));
  sendSettingsChanged();
};

const readSafeBookmarks = (): BookmarkEntry[] => {
  try {
    const raw = store.get('bookmarks');
    if (!Array.isArray(raw)) {
      store.set('bookmarks', []);
      return [];
    }

    const valid = raw.filter(isBookmarkEntry).filter((entry) => isAllowedStoredUrl(entry.url));
    if (valid.length !== raw.length) store.set('bookmarks', valid);
    return valid;
  } catch (error) {
    logError('main', 'Failed to read bookmarks store; reset to empty', error);
    store.set('bookmarks', []);
    return [];
  }
};

const readSafeHistory = (): HistoryEntry[] => {
  try {
    const raw = store.get('history');
    if (!Array.isArray(raw)) {
      store.set('history', []);
      return [];
    }

    const valid = raw.filter(isHistoryEntry).filter((entry) => isAllowedStoredUrl(entry.url));
    const limited = valid.slice(-MAX_HISTORY_ENTRIES);
    if (limited.length !== raw.length) store.set('history', limited);
    return limited;
  } catch (error) {
    logError('main', 'Failed to read history store; reset to empty', error);
    store.set('history', []);
    return [];
  }
};

const writeBookmarks = (bookmarks: BookmarkEntry[]): void => {
  try {
    store.set('bookmarks', bookmarks);
  } catch (error) {
    logError('main', 'Failed to persist bookmarks', error);
  }
};

const writeHistory = (history: HistoryEntry[]): void => {
  try {
    store.set('history', history.slice(-MAX_HISTORY_ENTRIES));
  } catch (error) {
    logError('main', 'Failed to persist history', error);
  }
};

const MAX_SYNC_FILE_SIZE_BYTES = 5 * 1024 * 1024;

const buildBackupPayload = (includeHistory: boolean): BackupPayload => ({
  version: 1,
  exportedAt: Date.now(),
  includeHistory,
  bookmarks: readSafeBookmarks(),
  settings: runtimePrefs.settings,
  history: includeHistory ? readSafeHistory() : undefined
});

const applyBackupPayload = (payload: BackupPayload, strategy: 'merge' | 'replace'): void => {
  const nextSettings = mergeSettings(payload.settings as Partial<BrowserSettings>);
  const currentBookmarks = readSafeBookmarks();
  const currentHistory = readSafeHistory();

  const importedBookmarks = Array.isArray(payload.bookmarks)
    ? payload.bookmarks.filter(isBookmarkEntry).filter((entry) => isAllowedStoredUrl(entry.url))
    : [];
  const importedHistory = Array.isArray(payload.history)
    ? payload.history.filter(isHistoryEntry).filter((entry) => isAllowedStoredUrl(entry.url))
    : [];

  const mergedBookmarks = strategy === 'replace'
    ? importedBookmarks
    : [...currentBookmarks, ...importedBookmarks].reduce<BookmarkEntry[]>((acc, entry) => {
      if (!acc.some((item) => item.url === entry.url)) {
        acc.push(entry);
      }
      return acc;
    }, []);

  const mergedHistory = strategy === 'replace'
    ? importedHistory
    : [...currentHistory, ...importedHistory].slice(-MAX_HISTORY_ENTRIES);

  writeBookmarks(mergedBookmarks);
  writeHistory(mergedHistory);
  writeSettings(nextSettings);
  sendSettingsChanged();
};

const toSessionTabSnapshot = (tab: RuntimeTab): SessionTabSnapshot | null => {
  if (tab.isPrivate) return null;
  const internalRoute = parseInternalPageUrl(tab.url);
  if (internalRoute && internalRoute !== 'newtab') {
    return null;
  }
  if (!internalRoute && !isSafeHttpUrl(tab.url)) {
    return null;
  }

  return {
    url: tab.url,
    title: tab.title || tab.url || 'New Tab',
    isPrivate: false
  };
};

const buildSessionSnapshot = (): SessionSnapshot => {
  const persistableTabs = browserState.tabs.map(toSessionTabSnapshot);
  const indexMap: number[] = [];
  const tabs: SessionTabSnapshot[] = [];

  for (const candidate of persistableTabs) {
    if (candidate) {
      indexMap.push(tabs.length);
      tabs.push(candidate);
    } else {
      indexMap.push(-1);
    }
  }

  if (tabs.length === 0) {
    return {
      tabs: [{ url: toInternalPageUrl('newtab'), title: 'New Tab', isPrivate: false }],
      activeTabIndex: 0
    };
  }

  const activeIndexInRuntime = browserState.tabs.findIndex((tab) => tab.id === browserState.activeTabId);
  const mappedActive = activeIndexInRuntime >= 0 ? indexMap[activeIndexInRuntime] ?? -1 : -1;

  return {
    tabs,
    activeTabIndex: mappedActive >= 0 ? mappedActive : 0
  };
};

const writeSessionSnapshot = (snapshot: SessionSnapshot): void => {
  try {
    store.set('sessionSnapshot', snapshot);
  } catch (error) {
    logError('main', 'Failed to persist session snapshot', error);
  }
};

const persistSessionSnapshotNow = (): void => {
  writeSessionSnapshot(buildSessionSnapshot());
};

const scheduleSessionPersist = (): void => {
  if (persistSessionTimeout) {
    clearTimeout(persistSessionTimeout);
  }

  persistSessionTimeout = setTimeout(() => {
    persistSessionTimeout = null;
    persistSessionSnapshotNow();
  }, SESSION_SAVE_DEBOUNCE_MS);
};

const readSessionSnapshot = (): SessionSnapshot => {
  try {
    const raw = store.get('sessionSnapshot');
    if (typeof raw !== 'object' || raw === null) {
      const fallback = {
        tabs: [{ url: toInternalPageUrl('newtab'), title: 'New Tab', isPrivate: false }],
        activeTabIndex: 0
      } satisfies SessionSnapshot;
      store.set('sessionSnapshot', fallback);
      return fallback;
    }

    const candidate = raw as Partial<SessionSnapshot>;
    const rawTabs = Array.isArray(candidate.tabs) ? candidate.tabs : [];
    const tabs = rawTabs
      .filter((tab): tab is SessionTabSnapshot => typeof tab === 'object' && tab !== null)
      .map((tab) => ({
        url: typeof tab.url === 'string' ? tab.url : '',
        title: typeof tab.title === 'string' ? tab.title : '',
        isPrivate: tab.isPrivate === true
      }))
      .filter((tab) => !tab.isPrivate)
      .filter((tab) => {
        const route = parseInternalPageUrl(tab.url);
        if (route) return route === 'newtab';
        return isSafeHttpUrl(tab.url);
      });

    const safeTabs = tabs.length > 0 ? tabs : [{ url: toInternalPageUrl('newtab'), title: 'New Tab', isPrivate: false }];
    const activeTabIndexRaw = typeof candidate.activeTabIndex === 'number' ? Math.floor(candidate.activeTabIndex) : 0;
    const activeTabIndex = Math.min(Math.max(activeTabIndexRaw, 0), safeTabs.length - 1);

    const normalized = {
      tabs: safeTabs,
      activeTabIndex
    } satisfies SessionSnapshot;

    store.set('sessionSnapshot', normalized);
    return normalized;
  } catch (error) {
    logError('main', 'Failed to read session snapshot', error);
    const fallback = {
      tabs: [{ url: toInternalPageUrl('newtab'), title: 'New Tab', isPrivate: false }],
      activeTabIndex: 0
    } satisfies SessionSnapshot;
    store.set('sessionSnapshot', fallback);
    return fallback;
  }
};

const readLastExitClean = (): boolean => {
  try {
    const value = store.get('lastExitClean');
    return value === true;
  } catch {
    return true;
  }
};

const writeLastExitClean = (isClean: boolean): void => {
  try {
    store.set('lastExitClean', isClean);
  } catch (error) {
    logError('main', 'Failed to persist lastExitClean flag', error);
  }
};


const normalizeInput = (input: unknown): string | null => {
  if (typeof input !== 'string') return null;
  const value = input.trim();
  if (!value) return '';
  if (value.length > MAX_INPUT_LENGTH) return null;
  return value;
};

const getActiveTab = (): RuntimeTab | null => (browserState.activeTabId ? browserState.tabs.find((t) => t.id === browserState.activeTabId) ?? null : null);
const toTabState = (tab: RuntimeTab): TabState => ({ id: tab.id, title: tab.title, url: tab.url, isNewTab: tab.isNewTab, isPrivate: tab.isPrivate, canGoBack: tab.canGoBack, canGoForward: tab.canGoForward });

const sendTabsState = (): void => {
  browserState.mainWindow?.webContents.send('tabs:state', { tabs: browserState.tabs.map(toTabState), activeTabId: browserState.activeTabId });
  if (!isAppClosing) {
    scheduleSessionPersist();
  }
};

const sendActiveNavigation = (): void => {
  const active = getActiveTab();
  browserState.mainWindow?.webContents.send('browser:navigation-state', active ? { canGoBack: active.canGoBack, canGoForward: active.canGoForward } : { canGoBack: false, canGoForward: false });
  browserState.mainWindow?.webContents.send('browser:url-changed', active?.url ?? '');
};

const sendSettingsChanged = (): void => {
  browserState.mainWindow?.webContents.send('settings:changed', runtimePrefs.settings);
};

const sendDownloadsUpdated = (): void => {
  browserState.mainWindow?.webContents.send('downloads:updated', Array.from(downloadEntries.values()));
};

const sendFindInPageResult = (result: FindInPageResult): void => {
  browserState.mainWindow?.webContents.send('browser:find-result', result);
};

const sendUpdateStatus = (): void => {
  browserState.mainWindow?.webContents.send('updates:status', updateStatus);
};

const setUpdateStatus = (next: UpdateStatus): void => {
  updateStatus = next;
  sendUpdateStatus();
};

const collectPerformanceSnapshot = (): PerformanceSnapshot => {
  try {
    const active = getActiveTab();
    const metricsRaw = app.getAppMetrics();
    const processes: PerformanceProcessMetric[] = metricsRaw.map((metric) => ({
      pid: metric.pid,
      type: metric.type,
      memoryMb: typeof metric.memory?.workingSetSize === 'number' ? Math.round((metric.memory.workingSetSize / 1024) * 10) / 10 : null
    }));

    return sanitizePerformanceSnapshot({
      tabsCount: browserState.tabs.length,
      activeTabId: browserState.activeTabId,
      processes,
      activePageLoadMs: active?.lastLoadDurationMs ?? null
    }, { tabsCount: browserState.tabs.length, activeTabId: browserState.activeTabId, processes: [], activePageLoadMs: null });
  } catch (error) {
    logWarn('performance', 'Failed to collect performance snapshot', error);
    return sanitizePerformanceSnapshot(null, { tabsCount: browserState.tabs.length, activeTabId: browserState.activeTabId, processes: [], activePageLoadMs: null });
  }
};

const promptTabUnresponsive = (tab: RuntimeTab): void => {
  const win = browserState.mainWindow;
  if (!win) {
    return;
  }

  void dialog.showMessageBox(win, {
    type: 'warning',
    title: 'Tab is not responding',
    message: `Вкладка "${tab.title || tab.url || 'Untitled'}" не отвечает.`,
    buttons: ['Reload', 'Kill tab', 'Wait'],
    defaultId: 0,
    cancelId: 2,
    noLink: true
  }).then((result) => {
    if (result.response === 0) {
      void navigateTabTo(tab, tab.url || toInternalPageUrl('newtab'));
      return;
    }

    if (result.response === 1) {
      closeTab(tab.id);
    }
  }).catch((error) => {
    logWarn('watchdog', 'Failed to show unresponsive dialog', error);
  });
};

const sendToast = (message: string): void => {
  browserState.mainWindow?.webContents.send('app:toast', message);
};

const createRegularTab = async (): Promise<TabState | null> => {
  const tab = createTab();
  browserState.tabs.push(tab);
  browserState.activeTabId = tab.id;
  await navigateTabTo(tab, toInternalPageUrl('newtab'));
  return toTabState(tab);
};

const createPrivateTab = async (): Promise<TabState | null> => {
  const tab = createTab({ isPrivate: true });
  tab.title = 'Incognito';
  browserState.tabs.push(tab);
  browserState.activeTabId = tab.id;
  await navigateTabTo(tab, toInternalPageUrl('newtab'));
  return toTabState(tab);
};

const addBookmarkForActiveTab = (): BookmarkEntry[] => {
  const tab = getActiveTab();
  if (!tab?.url) {
    return readSafeBookmarks();
  }

  const safe = sanitizeUrl(tab.url);
  if (!safe) {
    return readSafeBookmarks();
  }

  const bookmarks = readSafeBookmarks().filter((entry) => entry.url !== safe);
  bookmarks.unshift({ url: safe, title: tab.title?.trim() || safe, createdAt: Date.now() });
  writeBookmarks(bookmarks);
  return readSafeBookmarks();
};

const executeCommand = async (command: AppCommand, source: 'menu' | 'ipc' = 'ipc'): Promise<{ ok: boolean; message: string }> => {
  try {
    switch (command) {
      case 'file.newTab':
        await createRegularTab();
        return { ok: true, message: '' };
      case 'file.newWindow':
        if (browserState.mainWindow && !browserState.mainWindow.isDestroyed()) {
          await createRegularTab();
          sendToast('Multi-window not supported yet; opened a new tab');
          return { ok: true, message: '' };
        }
        await createMainWindow();
        return { ok: true, message: '' };
      case 'file.newIncognitoWindow':
        await createPrivateTab();
        return { ok: true, message: '' };
      case 'file.closeTab': {
        const activeId = browserState.activeTabId;
        if (!activeId) {
          return { ok: false, message: 'No active tab to close' };
        }
        closeTab(activeId);
        return { ok: true, message: '' };
      }
      case 'file.closeWindow':
        browserState.mainWindow?.close();
        return { ok: true, message: '' };
      case 'view.reload': {
        const active = getActiveTab();
        if (!active?.view) {
          return { ok: false, message: 'No active tab to reload' };
        }
        active.view.webContents.reload();
        return { ok: true, message: '' };
      }
      case 'view.hardReload': {
        const active = getActiveTab();
        if (!active?.view) {
          return { ok: false, message: 'No active tab to reload' };
        }
        active.view.webContents.reloadIgnoringCache();
        return { ok: true, message: '' };
      }
      case 'view.zoomIn':
        {
          const active = getActiveTab();
          if (!active?.view) {
            return { ok: false, message: 'No active tab' };
          }
          const base = sanitizeZoomPercent(runtimePrefs.settings.appearance.defaultZoomPercent) / 100;
          const current = active.view.webContents.getZoomFactor();
          active.view.webContents.setZoomFactor(Math.min(5, current + 0.1));
          if (Math.abs(active.view.webContents.getZoomFactor() - base) < 0.0001) {
            active.view.webContents.setZoomFactor(base);
          }
          return { ok: true, message: '' };
        }
      case 'view.zoomOut': {
        const active = getActiveTab();
        if (!active?.view) {
          return { ok: false, message: 'No active tab' };
        }
        const base = sanitizeZoomPercent(runtimePrefs.settings.appearance.defaultZoomPercent) / 100;
        const current = active.view.webContents.getZoomFactor();
        active.view.webContents.setZoomFactor(Math.max(0.25, current - 0.1));
        if (Math.abs(active.view.webContents.getZoomFactor() - base) < 0.0001) {
          active.view.webContents.setZoomFactor(base);
        }
        return { ok: true, message: '' };
      }
      case 'view.zoomReset': {
        const active = getActiveTab();
        if (!active?.view) {
          return { ok: false, message: 'No active tab' };
        }
        const base = sanitizeZoomPercent(runtimePrefs.settings.appearance.defaultZoomPercent) / 100;
        active.view.webContents.setZoomFactor(base);
        return { ok: true, message: '' };
      }
      case 'view.toggleFullscreen':
        if (browserState.mainWindow) {
          browserState.mainWindow.setFullScreen(!browserState.mainWindow.isFullScreen());
        }
        return { ok: true, message: '' };
      case 'view.toggleDevTools': {
        if (!runtimePrefs.settings.developerMode) {
          return { ok: false, message: 'Developer mode is disabled' };
        }
        const active = getActiveTab();
        active?.view?.webContents.toggleDevTools();
        return { ok: true, message: '' };
      }
      case 'history.back': {
        const active = getActiveTab();
        if (active?.view?.webContents.navigationHistory.canGoBack()) {
          active.view.webContents.navigationHistory.goBack();
          return { ok: true, message: '' };
        }
        return { ok: false, message: 'No page to go back to' };
      }
      case 'history.forward': {
        const active = getActiveTab();
        if (active?.view?.webContents.navigationHistory.canGoForward()) {
          active.view.webContents.navigationHistory.goForward();
          return { ok: true, message: '' };
        }
        return { ok: false, message: 'No page to go forward to' };
      }
      case 'history.show': {
        const active = getActiveTab();
        if (!active) return { ok: false, message: 'No active tab' };
        await navigateTabTo(active, toInternalPageUrl('history'));
        return { ok: true, message: '' };
      }
      case 'bookmarks.show': {
        const active = getActiveTab();
        if (!active) return { ok: false, message: 'No active tab' };
        await navigateTabTo(active, toInternalPageUrl('bookmarks'));
        return { ok: true, message: '' };
      }
      case 'bookmarks.add':
        addBookmarkForActiveTab();
        return { ok: true, message: '' };
      case 'help.about':
        await dialog.showMessageBox(browserState.mainWindow ?? undefined, {
          type: 'info',
          title: 'About',
          message: app.getName(),
          detail: `${app.getName()} ${app.getVersion()}`,
          buttons: ['OK']
        });
        return { ok: true, message: '' };
      case 'help.checkUpdates':
        setUpdateStatus({ state: 'checking', message: 'Проверяем обновления…' });
        await autoUpdater.checkForUpdates();
        return { ok: true, message: '' };
      case 'help.showDiagnostics': {
        const active = getActiveTab();
        if (!active) return { ok: false, message: 'No active tab' };
        await navigateTabTo(active, toInternalPageUrl('diagnostics'));
        return { ok: true, message: '' };
      }
      case 'help.exportDiagnostics':
        return exportDiagnostics();
      default:
        return { ok: false, message: 'Unknown command' };
    }
  } catch (error) {
    logError('command', `Command failed: ${command}`, error);
    const message = 'Command failed';
    if (source === 'menu') {
      sendToast(message);
    }
    return { ok: false, message };
  }
};

const buildAppMenu = (): void => {
  const isMac = process.platform === 'darwin';
  const run = (command: AppCommand): (() => void) => {
    return () => {
      void executeCommand(command, 'menu').then((result) => {
        if (!result.ok && result.message) {
          sendToast(result.message);
        }
      });
    };
  };

  const template: MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        { label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: run('file.newTab') },
        { label: 'New Window', accelerator: 'CmdOrCtrl+N', click: run('file.newWindow') },
        { label: 'New Incognito Window', accelerator: 'CmdOrCtrl+Shift+N', click: run('file.newIncognitoWindow') },
        { type: 'separator' },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: run('file.closeTab') },
        { label: 'Close Window', accelerator: 'CmdOrCtrl+Shift+W', click: run('file.closeWindow') }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: run('view.reload') },
        { label: 'Hard Reload', accelerator: 'CmdOrCtrl+Shift+R', click: run('view.hardReload') },
        { type: 'separator' },
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+Plus', click: run('view.zoomIn') },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: run('view.zoomOut') },
        { label: 'Reset Zoom', accelerator: 'CmdOrCtrl+0', click: run('view.zoomReset') },
        { type: 'separator' },
        { label: 'Toggle Fullscreen', accelerator: isMac ? 'Ctrl+Command+F' : 'F11', click: run('view.toggleFullscreen') },
        ...(runtimePrefs.settings.developerMode ? [{ label: 'Developer Tools', accelerator: isMac ? 'Alt+Command+I' : 'Ctrl+Shift+I', click: run('view.toggleDevTools') } satisfies MenuItemConstructorOptions] : [])
      ]
    },
    {
      label: 'History',
      submenu: [
        { label: 'Back', accelerator: 'Alt+Left', click: run('history.back') },
        { label: 'Forward', accelerator: 'Alt+Right', click: run('history.forward') },
        { type: 'separator' },
        { label: 'Show History', accelerator: 'CmdOrCtrl+Y', click: run('history.show') }
      ]
    },
    {
      label: 'Bookmarks',
      submenu: [
        { label: 'Show Bookmarks', accelerator: 'CmdOrCtrl+Shift+B', click: run('bookmarks.show') },
        { label: 'Add Bookmark', accelerator: 'CmdOrCtrl+D', click: run('bookmarks.add') }
      ]
    },
    {
      label: 'Help',
      submenu: [
        { label: 'About', click: run('help.about') },
        { label: 'Check for updates', click: run('help.checkUpdates') },
        ...(runtimePrefs.settings.developerMode ? [{ label: 'Diagnostics', click: run('help.showDiagnostics') }, { label: 'Export diagnostics', click: run('help.exportDiagnostics') }] : [])
      ]
    }
  ];

  if (isMac) {
    template.unshift({ label: app.name, submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] });
  }

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
};


const collectDiagnosticsSnapshot = (): DiagnosticsSnapshot => ({
  versions: {
    electron: process.versions.electron,
    chromium: process.versions.chrome,
    node: process.versions.node
  },
  profiles: readSafeProfilesMeta().profiles,
  activeProfileId,
  partitions: [PROFILE_PARTITION, INCOGNITO_PARTITION, session.defaultSession.getStoragePath() ?? 'default'],
  recentErrors: getRecentErrors(30)
});

const exportDiagnostics = async (): Promise<{ ok: boolean; message: string }> => {
  const win = browserState.mainWindow;
  if (!win) {
    return { ok: false, message: 'Window is not ready' };
  }

  try {
    const save = await dialog.showSaveDialog(win, {
      title: 'Export diagnostics',
      defaultPath: 'diagnostics.json',
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });

    if (save.canceled || !save.filePath) {
      return { ok: false, message: 'Export cancelled' };
    }

    const fs = await import('node:fs/promises');
    await fs.writeFile(save.filePath, JSON.stringify(collectDiagnosticsSnapshot(), null, 2), 'utf8');
    return { ok: true, message: 'Diagnostics exported' };
  } catch (error) {
    logError('diagnostics', 'Failed to export diagnostics', error);
    return { ok: false, message: 'Failed to export diagnostics' };
  }
};

const buildCompiledContentBlockerRules = (): void => {
  const sources = [...BUILTIN_BLOCKLIST, ...runtimePrefs.settings.privacy.contentBlockerUserRules];
  const compiled = compileBlockRules(sources);
  compiledContentBlockerRules = compiled.rules;
  if (compiled.rejected.length > 0) {
    logWarn('main', 'Some content blocker rules were rejected', { rejectedCount: compiled.rejected.length });
  }
};

const addBlockedRequestRecord = (record: BlockedRequestRecord): void => {
  const current = blockedRequestsByTab.get(record.tabId) ?? [];
  current.unshift(record);
  if (current.length > MAX_BLOCKED_RECORDS_PER_TAB) {
    current.length = MAX_BLOCKED_RECORDS_PER_TAB;
  }
  blockedRequestsByTab.set(record.tabId, current);
  browserState.mainWindow?.webContents.send('blocker:updated', { tabId: record.tabId, records: current });
};

const shouldLogBlockedEvent = (key: string): boolean => {
  const now = Date.now();
  const last = logRateLimiter.get(key) ?? 0;
  if (now - last < BLOCK_LOG_INTERVAL_MS) {
    return false;
  }
  logRateLimiter.set(key, now);
  return true;
};

const getDomain = (rawUrl: string): string | null => {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
};

const isExceptionDomain = (domain: string | null): boolean => {
  if (!domain) {
    return false;
  }
  const exceptions = runtimePrefs.settings.privacy.contentBlockerSiteExceptions.map((entry) => entry.toLowerCase());
  return exceptions.some((entry) => domain === entry || domain.endsWith(`.${entry}`));
};

const findTabByWebContentsId = (id: number | undefined): RuntimeTab | null => {
  if (typeof id !== 'number') {
    return null;
  }
  for (const tab of browserState.tabs) {
    if (tab.view?.webContents.id === id) {
      return tab;
    }
  }
  return null;
};

const applySettingsToWebContents = (webContents: Electron.WebContents): void => {
  try {
    webContents.setZoomFactor(sanitizeZoomPercent(runtimePrefs.settings.appearance.defaultZoomPercent) / 100);
  } catch (error) {
    logWarn('main', 'Failed to apply zoom factor', error);
  }
};

const applySettingsToExistingViews = (): void => {
  for (const tab of browserState.tabs) {
    if (tab.view && !tab.view.webContents.isDestroyed()) {
      applySettingsToWebContents(tab.view.webContents);
    }
  }
};

const applySpellCheckerSettingsToSession = (targetSession: Electron.Session): void => {
  try {
    const rawLanguages = runtimePrefs.settings.spellcheck.languages;
    const languages = Array.isArray(rawLanguages)
      ? rawLanguages.filter((value): value is string => typeof value === 'string').map((value) => value.trim()).filter((value) => value.length > 0)
      : [];
    if (languages.length > 0) {
      targetSession.setSpellCheckerLanguages(languages);
    }
  } catch (error) {
    logWarn('spellcheck', 'Failed to apply spellchecker languages', error);
  }
};

const configureSpellCheckerSessions = (): void => {
  applySpellCheckerSettingsToSession(session.defaultSession);
  applySpellCheckerSettingsToSession(session.fromPartition(PROFILE_PARTITION));
  applySpellCheckerSettingsToSession(session.fromPartition(INCOGNITO_PARTITION));
};

const configurePermissionHandlers = (targetSession: Electron.Session): void => {
  if (configuredSessions.has(targetSession)) {
    return;
  }

  configuredSessions.add(targetSession);

  targetSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    const mapped = permissionMap[permission] ?? null;
    if (!mapped) {
      return false;
    }

    const origin = requestingOrigin || webContents.getURL();
    const domain = getDomainFromUrl(origin);
    if (!domain) {
      return false;
    }

    return getSitePermissionRule(domain)[mapped] !== 'deny';
  });

  targetSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const mapped = permissionMap[permission] ?? null;
    if (!mapped) {
      callback(false);
      return;
    }

    const origin = details.requestingUrl || webContents.getURL();
    const domain = getDomainFromUrl(origin);
    if (!domain) {
      callback(false);
      return;
    }

    if (getSitePermissionRule(domain)[mapped] === 'deny') {
      callback(false);
      return;
    }

    const mainWindow = browserState.mainWindow;
    if (!mainWindow || mainWindow.isDestroyed()) {
      callback(false);
      return;
    }

    const id = crypto.randomUUID();
    const timeout = setTimeout(() => {
      const pending = pendingPermissionRequests.get(id);
      if (!pending) {
        return;
      }

      pendingPermissionRequests.delete(id);
      pending.resolve(false);
    }, 15000);

    pendingPermissionRequests.set(id, {
      id,
      origin,
      domain,
      permission: mapped,
      resolve: callback,
      timeout
    });

    mainWindow.webContents.send('permissions:request', {
      id,
      origin,
      domain,
      permission: mapped
    });
  });
};

const configureSessionNetworkPolicies = (targetSession: Electron.Session): void => {
  if (configuredNetworkSessions.has(targetSession)) {
    return;
  }
  configuredNetworkSessions.add(targetSession);

  targetSession.webRequest.onBeforeRequest((details, callback) => {
    if (details.url.startsWith('app://')) {
      callback({ cancel: false });
      return;
    }

    if (details.resourceType === 'mainFrame' || details.resourceType === 'subFrame') {
      const decision = enforceParentalControl(details.url);
      if (!decision.allowed) {
        callback({ cancel: true });
        const tab = findTabByWebContentsId(details.webContentsId);
        if (tab && decision.blockedPageUrl) {
          void navigateTabTo(tab, decision.blockedPageUrl);
        }
        return;
      }
    }

    if (!runtimePrefs.settings.privacy.contentBlockingEnabled) {
      callback({ cancel: false });
      return;
    }

    const tab = findTabByWebContentsId(details.webContentsId);
    const tabId = tab?.id ?? 'unknown';

    const topLevelDomain = getDomain(details.firstPartyURL || tab?.url || '');
    if (isExceptionDomain(topLevelDomain)) {
      callback({ cancel: false });
      return;
    }

    const requestDomain = getDomain(details.url);
    if (!requestDomain) {
      callback({ cancel: false });
      return;
    }

    const isTrackerBlocked = shouldBlockHostname(requestDomain, compiledContentBlockerRules);
    const isThirdPartyResourceBlocked = runtimePrefs.settings.privacy.blockThirdPartyResources
      && topLevelDomain !== null
      && requestDomain !== topLevelDomain
      && !requestDomain.endsWith(`.${topLevelDomain}`)
      && (details.resourceType === 'script' || details.resourceType === 'image');

    if (!isTrackerBlocked && !isThirdPartyResourceBlocked) {
      callback({ cancel: false });
      return;
    }

    const reason = isTrackerBlocked ? 'rule_match' : 'third_party_resource';
    addBlockedRequestRecord({
      tabId,
      url: details.url,
      reason,
      timestamp: Date.now()
    });

    const logKey = `${tabId}:${requestDomain}:${reason}`;
    if (shouldLogBlockedEvent(logKey)) {
      logInfo('blocker', 'Blocked request', { tabId, url: details.url, reason, resourceType: details.resourceType });
    }

    callback({ cancel: true });
  });

  targetSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const nextHeaders = { ...details.requestHeaders };
    if (runtimePrefs.settings.privacy.doNotTrack) {
      nextHeaders.DNT = '1';
    } else {
      delete nextHeaders.DNT;
    }
    callback({ requestHeaders: nextHeaders });
  });

  targetSession.webRequest.onHeadersReceived((details, callback) => {
    if (!runtimePrefs.settings.privacy.blockThirdPartyCookies) {
      callback({ responseHeaders: details.responseHeaders });
      return;
    }

    const responseHeaders = { ...(details.responseHeaders ?? {}) };

    const firstPartyHost = (() => {
      try {
        return details.firstPartyURL ? new URL(details.firstPartyURL).hostname : null;
      } catch {
        return null;
      }
    })();

    const resourceHost = (() => {
      try {
        return new URL(details.url).hostname;
      } catch {
        return null;
      }
    })();

    const isThirdParty = firstPartyHost !== null && resourceHost !== null && firstPartyHost !== resourceHost;
    if (isThirdParty) {
      delete responseHeaders['set-cookie'];
      delete responseHeaders['Set-Cookie'];
    }

    callback({ responseHeaders });
  });
};

const configureDownloads = (targetSession: Electron.Session): void => {
  if (downloadListenerAttachedSessions.has(targetSession)) {
    return;
  }

  downloadListenerAttachedSessions.add(targetSession);

  targetSession.on('will-download', (_event, item) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const downloadDirectory = readDownloadDirectory();
    const fileName = sanitizeFilename(item.getFilename());
    const savePath = path.join(downloadDirectory, fileName);

    item.setSavePath(savePath);

    const entry: DownloadEntry = {
      id,
      fileName,
      savePath,
      totalBytes: item.getTotalBytes(),
      receivedBytes: item.getReceivedBytes(),
      speedBytesPerSec: 0,
      status: 'progressing'
    };

    downloadEntries.set(id, entry);
    activeDownloads.set(id, {
      item,
      lastBytes: item.getReceivedBytes(),
      lastTime: Date.now()
    });

    sendDownloadsUpdated();

    item.on('updated', (_eventUpdated, state) => {
      const current = downloadEntries.get(id);
      const runtime = activeDownloads.get(id);
      if (!current || !runtime) {
        return;
      }

      const now = Date.now();
      const bytes = item.getReceivedBytes();
      const elapsedSeconds = Math.max((now - runtime.lastTime) / 1000, 0.001);
      const speed = Math.max(0, Math.round((bytes - runtime.lastBytes) / elapsedSeconds));

      runtime.lastTime = now;
      runtime.lastBytes = bytes;

      current.receivedBytes = bytes;
      current.totalBytes = item.getTotalBytes();
      current.speedBytesPerSec = speed;

      if (state === 'interrupted') {
        current.status = 'interrupted';
      } else if (item.isPaused()) {
        current.status = 'paused';
      } else {
        current.status = 'progressing';
      }

      sendDownloadsUpdated();
    });

    item.once('done', (_eventDone, state) => {
      const current = downloadEntries.get(id);
      if (current) {
        current.receivedBytes = item.getReceivedBytes();
        current.totalBytes = item.getTotalBytes();
        current.speedBytesPerSec = 0;
        if (state === 'completed') current.status = 'completed';
        if (state === 'cancelled') current.status = 'cancelled';
        if (state === 'interrupted') current.status = 'interrupted';
      }
      activeDownloads.delete(id);
      sendDownloadsUpdated();
      if (state !== 'completed') {
        logWarn('main', 'Download finished with non-success state', { id, state, savePath });
      }
    });
  });
};

const updateViewBounds = (view: BrowserView): void => {
  const win = browserState.mainWindow;
  if (!win) return;
  const b = win.getContentBounds();
  view.setBounds({ x: 0, y: TOOLBAR_HEIGHT, width: b.width, height: Math.max(0, b.height - TOOLBAR_HEIGHT) });
  view.setAutoResize({ width: true, height: true, horizontal: true, vertical: true });
};

const addHistoryEntryInternal = (entry: HistoryEntry): void => {
  if (!isAllowedStoredUrl(entry.url)) return;
  writeHistory([...readSafeHistory(), entry]);
};


const sendPasswordSavePrompt = (payload: PasswordSavePromptPayload): void => {
  if (passwordPromptedTabs.has(payload.tabId)) {
    return;
  }

  passwordPromptedTabs.add(payload.tabId);
  browserState.mainWindow?.webContents.send('passwords:save-prompt', payload);
};

const maybePromptPasswordSave = (tab: RuntimeTab): void => {
  const pending = pendingPasswordCandidatesByTab.get(tab.id);
  if (!pending) {
    return;
  }

  const currentOrigin = normalizeOrigin(tab.url);
  if (!currentOrigin || !isExactOriginMatch(currentOrigin, pending.origin)) {
    return;
  }

  pendingPasswordCandidatesByTab.delete(tab.id);
  sendPasswordSavePrompt({ tabId: tab.id, origin: pending.origin, username: pending.username });
};

const maybeAutoFillForTab = async (tab: RuntimeTab): Promise<void> => {
  if (!runtimePrefs.settings.passwords.autoFillOnPageLoad) {
    return;
  }

  const currentOrigin = normalizeOrigin(tab.url);
  if (!currentOrigin || !tab.view || tab.view.webContents.isDestroyed()) {
    return;
  }

  const match = readSafePasswordMeta().find((entry) => isExactOriginMatch(entry.origin, currentOrigin));
  if (!match) {
    return;
  }

  const keytar = await getKeytarClient();
  if (!keytar) {
    return;
  }

  const secret = await keytar.getPassword(PASSWORD_SERVICE, match.id);
  if (!secret) {
    return;
  }

  const escapedUser = JSON.stringify(match.username);
  const escapedPassword = JSON.stringify(secret);

  await tab.view.webContents.executeJavaScript(`(() => {
    const textInput = document.querySelector('input[type="email"], input[type="text"], input[name*="user" i], input[autocomplete="username"]');
    const passInput = document.querySelector('input[type="password"]');
    if (!passInput) {
      return false;
    }

    if (textInput && 'value' in textInput) {
      textInput.value = ${escapedUser};
      textInput.dispatchEvent(new Event('input', { bubbles: true }));
      textInput.dispatchEvent(new Event('change', { bubbles: true }));
    }

    passInput.value = ${escapedPassword};
    passInput.dispatchEvent(new Event('input', { bubbles: true }));
    passInput.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })();`, true);
};

const updateTabFromWebContents = (tab: RuntimeTab): void => {
  if (!tab.view) return;
  tab.canGoBack = tab.view.webContents.navigationHistory.canGoBack();
  tab.canGoForward = tab.view.webContents.navigationHistory.canGoForward();
  tab.url = tab.view.webContents.getURL();
  tab.title = tab.view.webContents.getTitle() || tab.url || 'New Tab';
  tab.isNewTab = tab.url === toInternalPageUrl('newtab');
  if (!tab.isPrivate) {
    addHistoryEntryInternal({ url: tab.url, title: tab.title, timestamp: Date.now() });
  }
  if (browserState.activeTabId === tab.id) sendActiveNavigation();
  sendTabsState();
};

const toSafeWebUrl = (raw: unknown): string | null => {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return null;
  }
  const target = validateAllowedNavigationTarget(raw);
  if (!target || target.type !== 'web') {
    return null;
  }
  return target.value;
};

const showContextMenuForTab = (tab: RuntimeTab, params: Electron.ContextMenuParams): void => {
  try {
    const template: MenuItemConstructorOptions[] = [];
    const safeLinkUrl = toSafeWebUrl(params.linkURL);
    const safeImageUrl = toSafeWebUrl(params.srcURL);
    const selectionText = typeof params.selectionText === 'string' ? params.selectionText.trim() : '';

    if (params.isEditable) {
      if (Array.isArray(params.dictionarySuggestions) && params.dictionarySuggestions.length > 0 && typeof params.misspelledWord === 'string' && params.misspelledWord.trim().length > 0) {
        for (const suggestion of params.dictionarySuggestions.slice(0, 5)) {
          template.push({
            label: suggestion,
            click: () => {
              tab.view?.webContents.replaceMisspelling(suggestion);
            }
          });
        }
        template.push({ type: 'separator' });
      }

      if (typeof params.misspelledWord === 'string' && params.misspelledWord.trim().length > 0) {
        template.push({
          label: 'Add to dictionary',
          click: () => {
            try {
              session.fromPartition(tab.isPrivate ? INCOGNITO_PARTITION : PROFILE_PARTITION).addWordToSpellCheckerDictionary(params.misspelledWord);
            } catch (error) {
              logWarn('spellcheck', 'Failed to add word to dictionary', error);
            }
          }
        });
        template.push({ type: 'separator' });
      }

      template.push(
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      );
    } else if (selectionText.length > 0) {
      template.push({ role: 'copy' });
      template.push({
        label: 'Search in Google',
        click: () => {
          const parsed = parseInputToUrlOrSearch(selectionText);
          const searchUrl = parsed?.value ? toSafeWebUrl(parsed.value) : null;
          if (!searchUrl) {
            return;
          }
          const nextTab = createTab({ isPrivate: tab.isPrivate });
          browserState.tabs.push(nextTab);
          browserState.activeTabId = nextTab.id;
          void navigateTabTo(nextTab, searchUrl);
        }
      });
    }

    if (safeLinkUrl) {
      if (template.length > 0) template.push({ type: 'separator' });
      template.push(
        {
          label: 'Open link in new tab',
          click: () => {
            const nextTab = createTab({ isPrivate: tab.isPrivate });
            browserState.tabs.push(nextTab);
            browserState.activeTabId = nextTab.id;
            void navigateTabTo(nextTab, safeLinkUrl);
          }
        },
        {
          label: 'Copy link address',
          click: () => clipboard.writeText(safeLinkUrl)
        }
      );
    }

    if (safeImageUrl) {
      if (template.length > 0) template.push({ type: 'separator' });
      template.push(
        {
          label: 'Open image in new tab',
          click: () => {
            const nextTab = createTab({ isPrivate: tab.isPrivate });
            browserState.tabs.push(nextTab);
            browserState.activeTabId = nextTab.id;
            void navigateTabTo(nextTab, safeImageUrl);
          }
        },
        {
          label: 'Copy image address',
          click: () => clipboard.writeText(safeImageUrl)
        },
        {
          label: 'Save image as…',
          click: () => {
            try {
              session.fromPartition(tab.isPrivate ? INCOGNITO_PARTITION : PROFILE_PARTITION).downloadURL(safeImageUrl);
            } catch (error) {
              logError('context-menu', 'Failed to save image URL', error);
            }
          }
        }
      );
    }

    if (runtimePrefs.settings.developerMode) {
      if (template.length > 0) template.push({ type: 'separator' });
      template.push({
        label: 'Inspect element',
        click: () => tab.view?.webContents.inspectElement(params.x, params.y)
      });
    }

    if (template.length === 0) {
      return;
    }

    const menu = Menu.buildFromTemplate(template);
    const webContentsForWindow = tab.view?.webContents ?? browserState.mainWindow?.webContents;
    const browserWindow = webContentsForWindow ? BrowserWindow.fromWebContents(webContentsForWindow) ?? browserState.mainWindow ?? undefined : browserState.mainWindow ?? undefined;
    menu.popup({ window: browserWindow });
  } catch (error) {
    logWarn('context-menu', 'Failed to build context menu', error);
  }
};

const createBrowserViewForTab = (tab: RuntimeTab): BrowserView => {
  const view = new BrowserView({
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'browser-preload.js'),
      partition: tab.isPrivate ? INCOGNITO_PARTITION : PROFILE_PARTITION
    }
  });

  applySettingsToWebContents(view.webContents);

  view.webContents.setWindowOpenHandler(({ url }) => {
    const target = validateAllowedNavigationTarget(url);
    if (!target) {
      logWarn('main', 'Blocked popup with unsafe URL', { tabId: tab.id, url });
      return { action: 'deny' };
    }

    if (target.type === 'mailto') {
      void shell.openExternal(target.value).catch((error) => {
        logError('main', 'Failed to open mailto link', error);
      });
      return { action: 'deny' };
    }

    const parental = enforceParentalControl(target.value);
    if (!parental.allowed) {
      const blockedTab = createTab({ isPrivate: tab.isPrivate });
      browserState.tabs.push(blockedTab);
      browserState.activeTabId = blockedTab.id;
      void navigateTabTo(blockedTab, parental.blockedPageUrl ?? toInternalPageUrl('blocked'));
      return { action: 'deny' };
    }

    const nextTab = createTab({ isPrivate: tab.isPrivate });
    browserState.tabs.push(nextTab);
    browserState.activeTabId = nextTab.id;
    void navigateTabTo(nextTab, target.value);
    return { action: 'deny' };
  });

  view.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('about:blank')) return;
    const target = validateAllowedNavigationTarget(url);
    if (!target) {
      event.preventDefault();
      logWarn('main', 'Blocked unsafe BrowserView navigation', { tabId: tab.id, url });
      return;
    }

    if (target.type === 'mailto') {
      event.preventDefault();
      void shell.openExternal(target.value).catch((error) => {
        logError('main', 'Failed to open mailto link', error);
      });
      return;
    }

    const parental = enforceParentalControl(target.value);
    if (!parental.allowed) {
      event.preventDefault();
      void navigateTabTo(tab, parental.blockedPageUrl ?? toInternalPageUrl('blocked'));
    }
  });

  const sync = (): void => updateTabFromWebContents(tab);
  view.webContents.on('did-navigate', () => {
    sync();
    maybePromptPasswordSave(tab);
  });
  view.webContents.on('did-navigate-in-page', sync);
  view.webContents.on('did-finish-load', () => {
    sync();
    void maybeAutoFillForTab(tab).catch((error) => {
      logWarn('main', 'Auto-fill failed', { tabId: tab.id, error });
    });
  });
  view.webContents.on('before-input-event', (event, input) => {
    if (!canOpenDevTools(runtimePrefs.settings.developerMode, input)) {
      event.preventDefault();
      sendToast('Developer Tools disabled while Developer mode is OFF');
    }
  });
  view.webContents.on('page-title-updated', sync);
  view.webContents.on('context-menu', (_event, params) => {
    showContextMenuForTab(tab, params);
  });
  view.webContents.on('unresponsive', () => {
    logWarn('watchdog', 'Tab webContents unresponsive', { tabId: tab.id, url: tab.url });
    promptTabUnresponsive(tab);
  });
  view.webContents.on('found-in-page', (_event, result) => {
    if (browserState.activeTabId !== tab.id) {
      return;
    }

    sendFindInPageResult({
      requestId: result.requestId,
      activeMatchOrdinal: result.activeMatchOrdinal,
      matches: result.matches,
      finalUpdate: result.finalUpdate
    });
  });

  return view;
};

const ensureTabView = (tab: RuntimeTab): BrowserView => {
  if (!tab.view) tab.view = createBrowserViewForTab(tab);
  return tab.view;
};

const attachActiveTabView = (): void => {
  const win = browserState.mainWindow;
  const active = getActiveTab();
  if (!win || !active) return;
  if (active.view) {
    win.setBrowserView(active.view);
    updateViewBounds(active.view);
  } else {
    win.setBrowserView(null);
  }
  sendActiveNavigation();
  sendTabsState();
};

const navigateTabTo = async (tab: RuntimeTab, rawInput: string): Promise<void> => {
  const parsed = parseInputToUrlOrSearch(rawInput);
  const requestedUrl = parsed?.value;
  if (!requestedUrl) return;

  const target = validateAllowedNavigationTarget(requestedUrl);
  if (!target) {
    logWarn('main', 'Blocked unsafe target URL', { tabId: tab.id, rawInput });
    return;
  }

  if (target.type === 'mailto') {
    try {
      await shell.openExternal(target.value);
    } catch (error) {
      logError('main', 'Failed to open mailto link', error);
    }
    return;
  }

  const safeUrl = target.value;

  const parental = enforceParentalControl(safeUrl);
  if (!parental.allowed) {
    const blockedUrl = parental.blockedPageUrl ?? toInternalPageUrl('blocked');
    if (safeUrl !== blockedUrl) {
      await navigateTabTo(tab, blockedUrl);
    }
    return;
  }

  const view = ensureTabView(tab);
  tab.navigationStartedAt = Date.now();
  tab.navigationToken += 1;
  const token = tab.navigationToken;

  if (browserState.activeTabId === tab.id) attachActiveTabView();

  try {
    await view.webContents.loadURL(safeUrl);
    if (token !== tab.navigationToken) return;
    tab.url = safeUrl;
    tab.isNewTab = safeUrl === toInternalPageUrl('newtab');
    if (tab.navigationStartedAt) {
      tab.lastLoadDurationMs = Date.now() - tab.navigationStartedAt;
    }
    tab.navigationStartedAt = null;
    updateTabFromWebContents(tab);
  } catch (error) {
    logError('main', 'Failed to navigate tab', { error, tabId: tab.id, safeUrl });
    if (safeUrl !== toInternalPageUrl('newtab')) {
      await view.webContents.loadURL(`${toInternalPageUrl('newtab')}?error=page_not_found`);
      tab.navigationStartedAt = null;
      updateTabFromWebContents(tab);
    }
  }
};

const createTab = (options?: { isPrivate?: boolean }): RuntimeTab => ({
  id: crypto.randomUUID(),
  view: null,
  title: 'New Tab',
  url: toInternalPageUrl('newtab'),
  isPrivate: options?.isPrivate === true,
  canGoBack: false,
  canGoForward: false,
  isNewTab: true,
  navigationToken: 0,
  navigationStartedAt: null,
  lastLoadDurationMs: null
});

const destroyTabResources = (tab: RuntimeTab): void => {
  try {
    if (tab.view && !tab.view.webContents.isDestroyed()) {
      tab.view.webContents.removeAllListeners();
      tab.view.webContents.destroy();
    }
  } catch (error) {
    logError('main', 'Failed to destroy tab resources', { error, tabId: tab.id });
  }
  tab.view = null;
};

const pushRecentlyClosedTab = (tab: RuntimeTab): void => {
  const snapshot = toSessionTabSnapshot(tab);
  if (!snapshot) {
    return;
  }

  recentlyClosedTabs.unshift(snapshot);
  if (recentlyClosedTabs.length > MAX_RECENTLY_CLOSED_TABS) {
    recentlyClosedTabs.length = MAX_RECENTLY_CLOSED_TABS;
  }
};

const closeTab = (tabId: string): void => {
  const hadIncognitoBefore = browserState.tabs.some((tab) => tab.isPrivate);

  if (browserState.tabs.length <= 1) {
    const only = browserState.tabs[0];
    if (!only) return;
    only.navigationToken += 1;
    destroyTabResources(only);
    only.title = 'New Tab';
    only.url = toInternalPageUrl('newtab');
    only.isNewTab = true;
    only.canGoBack = false;
    only.canGoForward = false;
    only.navigationStartedAt = null;
    only.lastLoadDurationMs = null;
    blockedRequestsByTab.delete(only.id);
    browserState.activeTabId = only.id;
    void navigateTabTo(only, toInternalPageUrl('newtab'));

    if (hadIncognitoBefore) {
      void session.fromPartition(INCOGNITO_PARTITION).clearStorageData().catch((error) => {
        logWarn('main', 'Failed to clear incognito session data', error);
      });
    }

    return;
  }

  const idx = browserState.tabs.findIndex((t) => t.id === tabId);
  if (idx < 0) return;
  const [removed] = browserState.tabs.splice(idx, 1);
  if (removed) {
    pushRecentlyClosedTab(removed);
    blockedRequestsByTab.delete(removed.id);
    pendingPasswordCandidatesByTab.delete(removed.id);
    passwordPromptedTabs.delete(removed.id);
    destroyTabResources(removed);
  }
  if (browserState.activeTabId === tabId) {
    browserState.activeTabId = (browserState.tabs[idx] ?? browserState.tabs[idx - 1] ?? browserState.tabs[0])?.id ?? null;
  }

  const hasIncognitoAfter = browserState.tabs.some((tab) => tab.isPrivate);
  if (hadIncognitoBefore && !hasIncognitoAfter) {
    void session.fromPartition(INCOGNITO_PARTITION).clearStorageData().catch((error) => {
      logWarn('main', 'Failed to clear incognito session data', error);
    });
  }

  attachActiveTabView();
};

const registerAppProtocol = (): void => {
  protocol.handle('app', async (request) => {
    const route = parseInternalPageUrl(request.url);
    const internalDir = getInternalPagesDir();

    const targetRoute: InternalPageRoute = route ?? 'newtab';
    const fileName = INTERNAL_PAGE_FILES[targetRoute];
    const resolvedFile = path.resolve(internalDir, fileName);

    if (!resolvedFile.startsWith(path.resolve(internalDir))) {
      logWarn('main', 'Blocked path traversal in app:// protocol', { requestUrl: request.url });
      return new Response('Forbidden', { status: 403 });
    }

    try {
      let html = await readFile(resolvedFile, 'utf8');
      html = route === null
        ? html.replace('<!--ERROR-->', '<p style="color:#ff8080;">Страница не найдена. Открыта New Tab.</p>')
        : html.replace('<!--ERROR-->', '');

      return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    } catch (error) {
      logError('main', 'Failed to serve app:// page, fallback to inline error', error);
      return new Response('<h1>New Tab</h1><p>Ошибка загрузки внутренней страницы</p>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' }
      });
    }
  });
};


const extractReaderArticle = async (tab: RuntimeTab): Promise<ReaderArticle | null> => {
  if (!tab.view || tab.view.webContents.isDestroyed()) {
    return null;
  }

  try {
    const payload = await tab.view.webContents.executeJavaScript(`(() => {
      const title = (document.querySelector('article h1, main h1, h1')?.textContent || document.title || '').trim();
      const nodes = Array.from(document.querySelectorAll('article p, main p, p'));
      const paragraphs = nodes.map((node) => (node.textContent || '').trim()).filter((text) => text.length > 40).slice(0, 200);
      return { title, paragraphs };
    })();`, true);
    return normalizeReaderArticle(payload);
  } catch (error) {
    logWarn('reader', 'Failed to extract reader article', error);
    return null;
  }
};

const registerIpcHandlers = (): void => {
  ipcMain.handle('browser:navigate-to', async (_event, input: unknown) => {
    try {
      const normalized = normalizeInput(input);
      if (normalized === null) return;
      const active = getActiveTab();
      if (!active) return;
      await navigateTabTo(active, normalized || toInternalPageUrl('newtab'));
    } catch (error) {
      logError('main', 'Unhandled browser:navigate-to error', error);
    }
  });

  ipcMain.handle('browser:go-back', async () => {
    const result = await executeCommand('history.back');
    if (!result.ok) {
      logWarn('command', 'browser:go-back command failed', result.message);
    }
  });

  ipcMain.handle('browser:go-forward', async () => {
    const result = await executeCommand('history.forward');
    if (!result.ok) {
      logWarn('command', 'browser:go-forward command failed', result.message);
    }
  });

  ipcMain.handle('browser:reload', async () => {
    const result = await executeCommand('view.reload');
    if (!result.ok) {
      logWarn('command', 'browser:reload command failed', result.message);
    }
  });

  ipcMain.handle('browser:find-in-page', async (_event, payload: unknown) => {
    try {
      const t = getActiveTab();
      if (!t?.view) return;
      if (typeof payload !== 'object' || payload === null) return;
      const candidate = payload as Partial<{ query: string; findNext: boolean; forward: boolean }>;
      const query = typeof candidate.query === 'string' ? candidate.query.trim() : '';
      if (!query) {
        t.view.webContents.stopFindInPage('clearSelection');
        sendFindInPageResult({ requestId: 0, activeMatchOrdinal: 0, matches: 0, finalUpdate: true });
        return;
      }

      t.view.webContents.findInPage(query, {
        findNext: candidate.findNext === true,
        forward: candidate.forward !== false,
        matchCase: false
      });
    } catch (error) {
      logError('main', 'Unhandled browser:find-in-page error', error);
    }
  });

  ipcMain.handle('browser:stop-find-in-page', async (_event, action: unknown) => {
    try {
      const t = getActiveTab();
      if (!t?.view) return;
      const stopAction = action === 'activateSelection' || action === 'keepSelection' || action === 'clearSelection'
        ? action
        : 'clearSelection';
      t.view.webContents.stopFindInPage(stopAction);
      sendFindInPageResult({ requestId: 0, activeMatchOrdinal: 0, matches: 0, finalUpdate: true });
    } catch (error) {
      logError('main', 'Unhandled browser:stop-find-in-page error', error);
    }
  });

  ipcMain.handle('browser:zoom', async (_event, action: unknown) => {
    try {
      const t = getActiveTab();
      if (!t?.view) return null;
      const wc = t.view.webContents;
      const base = sanitizeZoomPercent(runtimePrefs.settings.appearance.defaultZoomPercent) / 100;
      const current = wc.getZoomFactor();

      let next = current;
      if (action === 'in') next = Math.min(MAX_ZOOM_FACTOR, current + ZOOM_STEP);
      else if (action === 'out') next = Math.max(MIN_ZOOM_FACTOR, current - ZOOM_STEP);
      else if (action === 'reset') next = base;
      else return current;

      wc.setZoomFactor(next);
      return next;
    } catch (error) {
      logError('main', 'Unhandled browser:zoom error', error);
      return null;
    }
  });

  ipcMain.handle('browser:print', async () => {
    try {
      const t = getActiveTab();
      if (!t?.view) {
        return { ok: false, message: 'No active page to print' };
      }

      const ok = await new Promise<boolean>((resolve) => {
        t.view?.webContents.print(
          {
            silent: false,
            printBackground: true
          },
          (success) => resolve(success)
        );
      });

      if (!ok) {
        return { ok: false, message: 'Print dialog was cancelled or unavailable' };
      }
      return { ok: true, message: '' };
    } catch (error) {
      logError('main', 'Unhandled browser:print error', error);
      return { ok: false, message: 'Printing is not supported for this page' };
    }
  });

  ipcMain.handle('browser:export-pdf', async () => {
    try {
      const tab = getActiveTab();
      const win = browserState.mainWindow;
      if (!tab?.view || !win) {
        return { ok: false, message: 'No active page to export' };
      }

      const saveResult = await dialog.showSaveDialog(win, {
        title: 'Export to PDF',
        defaultPath: 'page.pdf',
        filters: [{ name: 'PDF', extensions: ['pdf'] }]
      });

      if (saveResult.canceled || !saveResult.filePath) {
        return { ok: false, message: 'PDF export cancelled' };
      }

      const pdfTask = tab.view.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true });
      const timeoutTask = new Promise<never>((_resolve, reject) => {
        setTimeout(() => reject(new Error('printToPDF timeout')), 15000);
      });
      const pdfBuffer = await Promise.race([pdfTask, timeoutTask]);
      await import('node:fs/promises').then((fs) => fs.writeFile(saveResult.filePath, pdfBuffer));
      return { ok: true, message: `PDF saved: ${saveResult.filePath}` };
    } catch (error) {
      logError('main', 'Unhandled browser:export-pdf error', error);
      return { ok: false, message: 'Failed to export PDF' };
    }
  });

  ipcMain.handle('browser:reader-extract', async () => {
    const tab = getActiveTab();
    if (!tab || tab.isNewTab || tab.url.startsWith('app://')) {
      return null;
    }

    return extractReaderArticle(tab);
  });


  ipcMain.handle('browser:translate-current', async () => {
    try {
      const active = getActiveTab();
      if (!active || !active.url) {
        return { ok: false, message: 'No active page to translate' };
      }

      const translateUrl = buildGoogleTranslateUrl(active.url, {
        sourceLang: 'auto',
        targetLang: runtimePrefs.settings.translate.defaultTargetLanguage || 'ru'
      });

      if (!translateUrl) {
        return { ok: false, message: 'Cannot translate this URL (unsupported or too long)' };
      }

      if (runtimePrefs.settings.translate.openInNewTab) {
        const tab = createTab({ isPrivate: active.isPrivate });
        browserState.tabs.push(tab);
        browserState.activeTabId = tab.id;
        await navigateTabTo(tab, translateUrl);
      } else {
        await navigateTabTo(active, translateUrl);
      }

      return { ok: true, message: '' };
    } catch (error) {
      logError('translate', 'Failed to translate current page', error);
      return { ok: false, message: 'Translate failed: translator may be unavailable' };
    }
  });


  ipcMain.handle('tabs:create-tab', async () => {
    const result = await executeCommand('file.newTab');
    if (!result.ok) {
      logWarn('command', 'tabs:create-tab command failed', result.message);
      return null;
    }
    return getActiveTab() ? toTabState(getActiveTab() as RuntimeTab) : null;
  });

  ipcMain.handle('tabs:create-incognito-tab', async () => {
    const result = await executeCommand('file.newIncognitoWindow');
    if (!result.ok) {
      logWarn('command', 'tabs:create-incognito-tab command failed', result.message);
      return null;
    }
    return getActiveTab() ? toTabState(getActiveTab() as RuntimeTab) : null;
  });

  ipcMain.handle('tabs:close-tab', async (_event, tabId: unknown) => {
    if (typeof tabId === 'string') closeTab(tabId);
  });

  ipcMain.handle('tabs:set-active-tab', async (_event, tabId: unknown) => {
    if (typeof tabId !== 'string') return;
    if (!browserState.tabs.some((tab) => tab.id === tabId)) return;
    browserState.activeTabId = tabId;
    attachActiveTabView();
  });

  ipcMain.handle('tabs:list-tabs', async () => ({ tabs: browserState.tabs.map(toTabState), activeTabId: browserState.activeTabId }));

  ipcMain.handle('profiles:list', async () => readSafeProfilesMeta().profiles);
  ipcMain.handle('profiles:get-active', async () => readSafeProfilesMeta().profiles.find((entry) => entry.id === activeProfileId) ?? null);
  ipcMain.handle('profiles:create', async (_event, payload: unknown) => {
    const input = typeof payload === 'object' && payload !== null ? payload as Partial<{ name: string; color: string }> : {};
    const meta = readSafeProfilesMeta();
    const id = `profile_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const profile: ProfileMeta = {
      id,
      name: sanitizeProfileName(typeof input.name === 'string' ? input.name : 'Profile'),
      color: typeof input.color === 'string' && input.color.length <= 16 ? input.color : '#64748b'
    };

    profileMetaStore.set('profiles', [...meta.profiles, profile]);
    return readSafeProfilesMeta().profiles;
  });

  ipcMain.handle('profiles:delete', async (_event, profileId: unknown) => {
    if (typeof profileId !== 'string' || !isValidProfileId(profileId)) {
      return readSafeProfilesMeta().profiles;
    }

    const meta = readSafeProfilesMeta();
    if (profileId === activeProfileId) {
      return meta.profiles;
    }

    const next = meta.profiles.filter((entry) => entry.id !== profileId);
    profileMetaStore.set('profiles', next.length > 0 ? next : meta.profiles);
    return readSafeProfilesMeta().profiles;
  });

  ipcMain.handle('profiles:set-active', async (_event, profileId: unknown) => {
    if (typeof profileId !== 'string' || !isValidProfileId(profileId)) {
      return;
    }

    const meta = readSafeProfilesMeta();
    if (!meta.profiles.some((entry) => entry.id === profileId) || profileId === activeProfileId) {
      return;
    }

    relaunchToProfile(profileId);
  });



  ipcMain.handle('extensions:list', async () => readSafeExtensionsState());

  ipcMain.handle('extensions:set-developer-mode', async (_event, enabled: unknown) => {
    const state = readSafeExtensionsState();
    const next = writeExtensionsState({ ...state, developerModeEnabled: enabled === true });
    await loadEnabledExtensions();
    return next;
  });

  ipcMain.handle('extensions:load-unpacked', async () => {
    const state = readSafeExtensionsState();
    if (!state.developerModeEnabled) {
      return state;
    }

    const mainWindow = browserState.mainWindow;
    if (!mainWindow) {
      return state;
    }

    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: 'Load unpacked extension'
    });

    if (result.canceled || result.filePaths.length === 0) {
      return state;
    }

    const extPath = sanitizeExtensionPath(result.filePaths[0]);
    if (!extPath) {
      return state;
    }
    const targetSession = getProfileSession();
    try {
      const loaded = await targetSession.loadExtension(extPath, { allowFileAccess: false });
      const nextItems = state.items.filter((entry) => entry.path !== extPath);
      nextItems.push({
        id: crypto.randomUUID(),
        name: loaded.name,
        path: extPath,
        enabled: true,
        version: loaded.manifest.version ?? '0'
      });
      return writeExtensionsState({ ...state, items: nextItems });
    } catch (error) {
      logWarn('extensions', 'Load unpacked failed', { error, extPath });
      return state;
    }
  });

  ipcMain.handle('extensions:toggle-enabled', async (_event, id: unknown) => {
    if (typeof id !== 'string') {
      return readSafeExtensionsState();
    }

    const state = readSafeExtensionsState();
    const nextItems = toggleExtensionEnabledById(state.items, id);
    const next = writeExtensionsState({ ...state, items: nextItems });
    await loadEnabledExtensions();
    return next;
  });

  ipcMain.handle('extensions:remove', async (_event, id: unknown) => {
    if (typeof id !== 'string') {
      return readSafeExtensionsState();
    }

    const state = readSafeExtensionsState();
    const item = state.items.find((entry) => entry.id === id);
    if (item) {
      try {
        const targetSession = getProfileSession();
        if (targetSession.getExtension(item.name)) {
          targetSession.removeExtension(item.name);
        }
      } catch (error) {
        logWarn('extensions', 'Failed to unload before removal', error);
      }
    }

    return writeExtensionsState({ ...state, items: state.items.filter((entry) => entry.id !== id) });
  });

  ipcMain.handle('tabs:restore-last-closed', async () => {
    try {
      const lastClosed = recentlyClosedTabs.shift();
      if (!lastClosed) {
        return null;
      }

      const tab = createTab({ isPrivate: lastClosed.isPrivate });
      tab.title = lastClosed.title || tab.title;
      browserState.tabs.push(tab);
      browserState.activeTabId = tab.id;
      await navigateTabTo(tab, lastClosed.url);
      return toTabState(tab);
    } catch (error) {
      logError('main', 'Unhandled tabs:restore-last-closed error', error);
      return null;
    }
  });

  ipcMain.handle('bookmarks:add-bookmark', async (_event, payload: unknown) => {
    try {
      if (typeof payload !== 'object' || payload === null) return readSafeBookmarks();
      const candidate = payload as Partial<BookmarkEntry>;
      if (typeof candidate.url !== 'string' || typeof candidate.title !== 'string') return readSafeBookmarks();
      const safe = sanitizeUrl(candidate.url);
      if (!safe) return readSafeBookmarks();
      const bookmarks = readSafeBookmarks().filter((x) => x.url !== safe);
      bookmarks.unshift({ url: safe, title: candidate.title.trim() || safe, createdAt: Date.now() });
      writeBookmarks(bookmarks);
      return readSafeBookmarks();
    } catch (e) {
      logError('main', 'Unhandled bookmarks:add-bookmark error', e);
      return readSafeBookmarks();
    }
  });

  ipcMain.handle('bookmarks:remove-bookmark', async (_event, url: unknown) => {
    const safe = typeof url === 'string' ? sanitizeUrl(url) : null;
    if (!safe) return readSafeBookmarks();
    const next = readSafeBookmarks().filter((x) => x.url !== safe);
    writeBookmarks(next);
    return next;
  });

  ipcMain.handle('bookmarks:list-bookmarks', async () => readSafeBookmarks());
  ipcMain.handle('history:add-history-entry', async (_event, payload: unknown) => {
    if (isHistoryEntry(payload)) addHistoryEntryInternal(payload);
    return readSafeHistory();
  });
  ipcMain.handle('history:list-history', async () => readSafeHistory());
  ipcMain.handle('history:clear-history', async () => {
    writeHistory([]);
    return [] as HistoryEntry[];
  });

  ipcMain.handle('permissions:respond', async (_event, payload: unknown) => {
    try {
      if (typeof payload !== 'object' || payload === null) return;
      const candidate = payload as Partial<{ id: string; decision: PermissionPromptDecision }>;
      if (typeof candidate.id !== 'string') return;
      if (candidate.decision !== 'allow_once' && candidate.decision !== 'deny_always') return;

      const pending = pendingPermissionRequests.get(candidate.id);
      if (!pending) {
        return;
      }

      clearTimeout(pending.timeout);
      pendingPermissionRequests.delete(candidate.id);

      if (candidate.decision === 'deny_always') {
        updateSitePermissionRule(pending.domain, pending.permission, 'deny');
      }

      pending.resolve(candidate.decision === 'allow_once');
    } catch (error) {
      logError('main', 'Unhandled permissions:respond error', error);
    }
  });

  ipcMain.handle('commands:run', async (_event, command: unknown) => {
    if (typeof command !== 'string') {
      return { ok: false, message: 'Invalid command' };
    }

    const result = await executeCommand(command as AppCommand, 'ipc');
    if (!result.ok && result.message) {
      sendToast(result.message);
    }
    return result;
  });

  ipcMain.handle('settings:get', async () => runtimePrefs.settings);

  ipcMain.handle('performance:get-snapshot', async () => collectPerformanceSnapshot());
  ipcMain.handle('diagnostics:get', async () => collectDiagnosticsSnapshot());
  ipcMain.handle('diagnostics:export', async () => exportDiagnostics());

  ipcMain.handle('logs:export', async () => {
    const win = browserState.mainWindow;
    if (!win) {
      return { ok: false, message: 'Window is not ready' };
    }

    try {
      const saveResult = await dialog.showSaveDialog(win, {
        title: 'Export logs',
        defaultPath: 'browser-logs.txt',
        filters: [{ name: 'Text', extensions: ['txt', 'log'] }]
      });
      if (saveResult.canceled || !saveResult.filePath) {
        return { ok: false, message: 'Export cancelled' };
      }

      const fs = await import('node:fs/promises');
      const parts: string[] = [];
      for (const file of getLogFileCandidates()) {
        try {
          const chunk = await fs.readFile(file, 'utf8');
          if (chunk.trim().length > 0) {
            parts.push(`===== ${file} =====\n${chunk}`);
          }
        } catch {}
      }

      await fs.writeFile(saveResult.filePath, parts.join('\n\n') || 'No logs available', 'utf8');
      return { ok: true, message: 'Logs exported' };
    } catch (error) {
      logError('main', 'Failed to export logs', error);
      return { ok: false, message: 'Failed to export logs' };
    }
  });
  ipcMain.handle('settings:update', async (_event, patch: unknown) => {
    try {
      if (typeof patch !== 'object' || patch === null) return runtimePrefs.settings;
      const patchSettings = patch as Partial<BrowserSettings>;
      const merged = mergeSettings({
        ...runtimePrefs.settings,
        ...patchSettings,
        privacy: {
          ...runtimePrefs.settings.privacy,
          ...(patchSettings.privacy ?? {}),
          sitePermissions: {
            ...runtimePrefs.settings.privacy.sitePermissions,
            ...(patchSettings.privacy?.sitePermissions ?? {})
          }
        },
        appearance: {
          ...runtimePrefs.settings.appearance,
          ...(patchSettings.appearance ?? {})
        },
        translate: {
          ...runtimePrefs.settings.translate,
          ...(patchSettings.translate ?? {})
        },
        developerMode: typeof patchSettings.developerMode === 'boolean' ? patchSettings.developerMode : runtimePrefs.settings.developerMode,
        spellcheck: {
          ...runtimePrefs.settings.spellcheck,
          ...(patchSettings.spellcheck ?? {})
        },
        parentalControl: {
          ...runtimePrefs.settings.parentalControl,
          ...(patchSettings.parentalControl ?? {})
        }
      });
      writeSettings(merged);
      applySettingsToExistingViews();
      configureSpellCheckerSessions();
      try {
        crashReporter.setUploadToServer(merged.privacy.crashReportingEnabled);
      } catch (error) {
        logWarn('main', 'Failed to update crash reporter upload state', error);
      }
      sendSettingsChanged();
      buildAppMenu();
      return merged;
    } catch (error) {
      logError('main', 'Unhandled settings:update error', error);
      return runtimePrefs.settings;
    }
  });

  ipcMain.handle('sync:export-backup', async (_event, options: unknown) => {
    try {
      const win = browserState.mainWindow;
      if (!win) {
        return { ok: false, message: 'Window is not ready' };
      }

      const includeHistory = typeof options === 'object' && options !== null && (options as { includeHistory?: unknown }).includeHistory === true;
      const password = typeof options === 'object' && options !== null && typeof (options as { password?: unknown }).password === 'string'
        ? (options as { password: string }).password
        : '';

      if (password.length < 8) {
        return { ok: false, message: 'Master password must be at least 8 characters' };
      }

      const saveResult = await dialog.showSaveDialog(win, {
        title: 'Export encrypted backup',
        defaultPath: 'profile-backup.sync.json',
        filters: [{ name: 'Sync backup', extensions: ['json', 'sync'] }]
      });
      if (saveResult.canceled || !saveResult.filePath) {
        return { ok: false, message: 'Export cancelled' };
      }

      const backupPayload = buildBackupPayload(includeHistory);
      const encrypted = encryptBackupPayload(backupPayload, password);
      await import('node:fs/promises').then((fs) => fs.writeFile(saveResult.filePath!, JSON.stringify(encrypted, null, 2), 'utf8'));
      return { ok: true, message: 'Backup exported successfully' };
    } catch (error) {
      logError('sync', 'Failed to export encrypted backup', error);
      return { ok: false, message: 'Failed to export backup' };
    }
  });

  ipcMain.handle('sync:import-backup', async (_event, options: unknown) => {
    const win = browserState.mainWindow;
    if (!win) {
      return { ok: false, message: 'Window is not ready' };
    }

    const password = typeof options === 'object' && options !== null && typeof (options as { password?: unknown }).password === 'string'
      ? (options as { password: string }).password
      : '';
    const strategy = typeof options === 'object' && options !== null && (options as { strategy?: unknown }).strategy === 'replace' ? 'replace' : 'merge';

    if (password.length < 8) {
      return { ok: false, message: 'Master password must be at least 8 characters' };
    }

    const openResult = await dialog.showOpenDialog(win, {
      title: 'Import encrypted backup',
      properties: ['openFile'],
      filters: [{ name: 'Sync backup', extensions: ['json', 'sync'] }]
    });

    if (openResult.canceled || openResult.filePaths.length === 0) {
      return { ok: false, message: 'Import cancelled' };
    }

    try {
      const backupPath = openResult.filePaths[0];
      const fileContent = await import('node:fs/promises').then((fs) => fs.readFile(backupPath, 'utf8'));
      if (Buffer.byteLength(fileContent, 'utf8') > MAX_SYNC_FILE_SIZE_BYTES) {
        return { ok: false, message: 'Backup file is too large' };
      }

      const parsed = JSON.parse(fileContent) as EncryptedBackupFile;
      const payload = decryptBackupPayload(parsed, password);

      const snapshot = {
        bookmarks: readSafeBookmarks(),
        history: readSafeHistory(),
        settings: runtimePrefs.settings
      };

      try {
        applyBackupPayload(payload, strategy);
        return { ok: true, message: `Backup imported (${strategy})` };
      } catch (applyError) {
        writeBookmarks(snapshot.bookmarks);
        writeHistory(snapshot.history);
        writeSettings(snapshot.settings);
        sendSettingsChanged();
        throw applyError;
      }
    } catch (error) {
      logError('sync', 'Failed to import encrypted backup', error);
      return { ok: false, message: 'Failed to import backup (file/password/format)' };
    }
  });

  ipcMain.handle('updates:check', async () => {
    const result = await executeCommand('help.checkUpdates');
    if (!result.ok) {
      setUpdateStatus({ state: 'error', message: result.message || 'Не удалось проверить обновления' });
    }
    return updateStatus;
  });

  ipcMain.handle('updates:quit-and-install', async () => {
    try {
      if (updateStatus.state === 'downloaded') {
        autoUpdater.quitAndInstall();
      }
    } catch (error) {
      logError('main', 'Unhandled updates:quit-and-install error', error);
    }
  });

  ipcMain.handle('updates:get-status', async () => updateStatus);

  ipcMain.on('passwords:form-submitted', (_event, payload: unknown) => {
    if (!payload || typeof payload !== 'object') {
      return;
    }

    const candidate = payload as Partial<{ username: string; href: string }>;
    const origin = typeof candidate.href === 'string' ? normalizeOrigin(candidate.href) : null;
    if (!origin) {
      return;
    }

    const tab = findTabByWebContentsId(_event.sender.id);
    if (!tab || tab.isPrivate) {
      return;
    }

    pendingPasswordCandidatesByTab.set(tab.id, {
      tabId: tab.id,
      origin,
      username: typeof candidate.username === 'string' ? candidate.username.slice(0, 256) : '',
      createdAt: Date.now()
    });
    passwordPromptedTabs.delete(tab.id);
  });

  ipcMain.handle('passwords:list', async () => readSafePasswordMeta());

  ipcMain.handle('passwords:save', async (_event, payload: unknown) => {
    if (!payload || typeof payload !== 'object') {
      return readSafePasswordMeta();
    }

    const candidate = payload as Partial<{ tabId: string; origin: string; username: string; password: string }>;
    const origin = typeof candidate.origin === 'string' ? normalizeOrigin(candidate.origin) : null;
    const password = typeof candidate.password === 'string' ? candidate.password : '';
    const username = typeof candidate.username === 'string' ? candidate.username.slice(0, 256) : '';

    if (!origin || !candidate.tabId || password.length === 0) {
      return readSafePasswordMeta();
    }

    const tab = browserState.tabs.find((entry) => entry.id === candidate.tabId);
    if (!tab || tab.isPrivate || !isExactOriginMatch(tab.url, origin)) {
      return readSafePasswordMeta();
    }

    const keytar = await getKeytarClient();
    if (!keytar) {
      return readSafePasswordMeta();
    }

    const existing = readSafePasswordMeta().find((entry) => entry.origin === origin && entry.username === username);
    const nextId = existing?.id ?? crypto.randomUUID();
    await keytar.setPassword(PASSWORD_SERVICE, nextId, password);

    const now = Date.now();
    const nextMeta = readSafePasswordMeta().filter((entry) => entry.id !== nextId);
    nextMeta.push({
      id: nextId,
      origin,
      username,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    });

    pendingPasswordCandidatesByTab.delete(candidate.tabId);
    passwordPromptedTabs.delete(candidate.tabId);
    return writePasswordMeta(nextMeta);
  });

  ipcMain.handle('passwords:dismiss-save', async (_event, tabId: unknown) => {
    if (typeof tabId === 'string') {
      pendingPasswordCandidatesByTab.delete(tabId);
      passwordPromptedTabs.delete(tabId);
    }
  });

  ipcMain.handle('passwords:delete', async (_event, id: unknown) => {
    if (typeof id !== 'string' || id.length === 0) {
      return readSafePasswordMeta();
    }

    const keytar = await getKeytarClient();
    if (keytar) {
      await keytar.deletePassword(PASSWORD_SERVICE, id);
    }

    return writePasswordMeta(readSafePasswordMeta().filter((entry) => entry.id !== id));
  });

  ipcMain.handle('passwords:reveal', async (_event, id: unknown) => {
    if (typeof id !== 'string' || id.length === 0) {
      return null;
    }

    const keytar = await getKeytarClient();
    if (!keytar) {
      return null;
    }

    return keytar.getPassword(PASSWORD_SERVICE, id);
  });

  ipcMain.handle('passwords:copy', async (_event, id: unknown) => {
    if (typeof id !== 'string' || id.length === 0) {
      return false;
    }

    const keytar = await getKeytarClient();
    if (!keytar) {
      return false;
    }

    const secret = await keytar.getPassword(PASSWORD_SERVICE, id);
    if (!secret) {
      return false;
    }

    clipboard.writeText(secret);
    return true;
  });

  ipcMain.handle('passwords:fill-active', async (_event, id: unknown) => {
    if (typeof id !== 'string' || id.length === 0) {
      return false;
    }

    const tab = getActiveTab();
    if (!tab || tab.isPrivate || !tab.view || tab.view.webContents.isDestroyed()) {
      return false;
    }

    const credential = readSafePasswordMeta().find((entry) => entry.id === id);
    if (!credential || !isExactOriginMatch(tab.url, credential.origin)) {
      return false;
    }

    const keytar = await getKeytarClient();
    if (!keytar) {
      return false;
    }

    const secret = await keytar.getPassword(PASSWORD_SERVICE, id);
    if (!secret) {
      return false;
    }

    const escapedUser = JSON.stringify(credential.username);
    const escapedPassword = JSON.stringify(secret);
    return tab.view.webContents.executeJavaScript(`(() => {
      const textInput = document.querySelector('input[type="email"], input[type="text"], input[name*="user" i], input[autocomplete="username"]');
      const passInput = document.querySelector('input[type="password"]');
      if (!passInput) {
        return false;
      }
      if (textInput && 'value' in textInput) {
        textInput.value = ${escapedUser};
        textInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      passInput.value = ${escapedPassword};
      passInput.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })();`, true) as Promise<boolean>;
  });

  ipcMain.handle('blocker:get-active-tab-records', async () => {
    const active = getActiveTab();
    if (!active) {
      return [] as BlockedRequestRecord[];
    }
    return blockedRequestsByTab.get(active.id) ?? [];
  });

  ipcMain.handle('blocker:toggle-site-exception', async () => {
    const active = getActiveTab();
    if (!active) {
      return runtimePrefs.settings;
    }

    const domain = getDomain(active.url);
    if (!domain) {
      return runtimePrefs.settings;
    }

    const exceptions = new Set(runtimePrefs.settings.privacy.contentBlockerSiteExceptions.map((entry) => entry.toLowerCase()));
    if (exceptions.has(domain)) {
      exceptions.delete(domain);
    } else {
      exceptions.add(domain);
    }

    const merged = mergeSettings({
      ...runtimePrefs.settings,
      privacy: {
        ...runtimePrefs.settings.privacy,
        contentBlockerSiteExceptions: Array.from(exceptions)
      }
    });

    writeSettings(merged);
    sendSettingsChanged();
    return merged;
  });
  ipcMain.handle('parental:allow-active-site', async () => {
    const active = getActiveTab();
    if (!active) {
      return runtimePrefs.settings;
    }

    const host = (() => {
      try {
        const parsed = new URL(active.url);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return null;
        }

        return parsed.hostname.toLowerCase();
      } catch {
        return null;
      }
    })();

    if (!host) {
      return runtimePrefs.settings;
    }

    const exceptions = new Set(runtimePrefs.settings.parentalControl.exceptions.map((entry) => entry.toLowerCase()));
    exceptions.add(host);

    const merged = mergeSettings({
      ...runtimePrefs.settings,
      parentalControl: {
        ...runtimePrefs.settings.parentalControl,
        exceptions: Array.from(exceptions)
      }
    });

    writeSettings(merged);
    sendSettingsChanged();
    return merged;
  });


  ipcMain.handle('blocker:import-list', async () => {
    try {
      const win = browserState.mainWindow;
      const selected = await dialog.showOpenDialog(win ?? undefined, {
        properties: ['openFile'],
        filters: [
          { name: 'Text', extensions: ['txt', 'list', 'dat'] },
          { name: 'All', extensions: ['*'] }
        ]
      });

      if (selected.canceled || selected.filePaths.length === 0) {
        return { imported: 0, rejected: 0 };
      }

      const filePath = selected.filePaths[0];
      const content = await readNodeFile(filePath, 'utf8');
      const parsed = parseImportedBlockList(content, 5000);
      const compiled = compileBlockRules(parsed);

      const merged = mergeSettings({
        ...runtimePrefs.settings,
        privacy: {
          ...runtimePrefs.settings.privacy,
          contentBlockerUserRules: parsed
        }
      });

      writeSettings(merged);
      sendSettingsChanged();
      return { imported: compiled.rules.length, rejected: compiled.rejected.length };
    } catch (error) {
      logError('main', 'Unhandled blocker:import-list error', error);
      return { imported: 0, rejected: 0 };
    }
  });

  ipcMain.handle('downloads:list', async () => Array.from(downloadEntries.values()));
  ipcMain.handle('downloads:pause', async (_event, id: unknown) => {
    if (typeof id !== 'string') return;
    const runtime = activeDownloads.get(id);
    if (runtime && !runtime.item.isPaused()) runtime.item.pause();
  });
  ipcMain.handle('downloads:resume', async (_event, id: unknown) => {
    if (typeof id !== 'string') return;
    const runtime = activeDownloads.get(id);
    if (runtime && runtime.item.isPaused()) runtime.item.resume();
  });
  ipcMain.handle('downloads:cancel', async (_event, id: unknown) => {
    if (typeof id !== 'string') return;
    const runtime = activeDownloads.get(id);
    runtime?.item.cancel();
  });
  ipcMain.handle('downloads:show-in-folder', async (_event, id: unknown) => {
    if (typeof id !== 'string') return;
    const entry = downloadEntries.get(id);
    if (!entry) return;
    shell.showItemInFolder(entry.savePath);
  });
  ipcMain.handle('downloads:choose-directory', async () => {
    const win = browserState.mainWindow;
    const result = await dialog.showOpenDialog(win ?? undefined, {
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: readDownloadDirectory()
    });
    if (result.canceled || result.filePaths.length === 0) {
      return readDownloadDirectory();
    }

    const next = result.filePaths[0];
    writeDownloadDirectory(next);
    browserState.mainWindow?.webContents.send('downloads:directory-changed', next);
    return next;
  });
  ipcMain.handle('downloads:get-directory', async () => readDownloadDirectory());
};

const registerProcessErrorHandlers = (): void => {
  process.on('uncaughtException', (error) => logError('main', 'Uncaught exception', error));
  process.on('unhandledRejection', (reason) => logError('main', 'Unhandled rejection', reason));
};

const initCrashReporter = (): void => {
  try {
    const enabled = runtimePrefs.settings.privacy.crashReportingEnabled;
    crashReporter.start({
      companyName: 'Your Company',
      productName: 'Electron React Browser',
      submitURL: enabled ? 'https://example.com/crash-reports' : '',
      uploadToServer: enabled,
      compress: true,
      ignoreSystemCrashHandler: true
    });
  } catch (error) {
    logError('main', 'Failed to initialize crash reporter', error);
  }
};

const initAutoUpdater = (): void => {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    setUpdateStatus({ state: 'checking', message: 'Проверяем обновления…' });
  });

  autoUpdater.on('update-available', () => {
    setUpdateStatus({ state: 'available', message: 'Обновление найдено. Скачиваем…' });
    void autoUpdater.downloadUpdate().catch((error) => {
      logError('main', 'Failed to download update', error);
      setUpdateStatus({ state: 'error', message: 'Ошибка загрузки обновления' });
    });
  });

  autoUpdater.on('update-not-available', () => {
    setUpdateStatus({ state: 'idle', message: 'Обновлений не найдено' });
  });

  autoUpdater.on('download-progress', (progress) => {
    setUpdateStatus({ state: 'downloading', message: `Скачивается… ${Math.round(progress.percent)}%` });
  });

  autoUpdater.on('update-downloaded', () => {
    setUpdateStatus({ state: 'downloaded', message: 'Обновление скачано. Перезапустите приложение.' });
  });

  autoUpdater.on('error', (error) => {
    logError('main', 'Auto-update error', error);
    setUpdateStatus({ state: 'error', message: 'Сервер обновлений недоступен. Работа продолжается.' });
  });
};


const relaunchToProfile = (profileId: string): void => {
  if (!isValidProfileId(profileId)) {
    return;
  }

  profileMetaStore.set('activeProfileId', profileId);
  const env = { ...process.env, BROWSER_PROFILE_ID: profileId };
  app.relaunch({ args: process.argv.slice(1), execPath: process.execPath, env });
  app.exit(0);
};

const chooseStartupProfileIfNeeded = async (): Promise<void> => {
  const meta = readSafeProfilesMeta();
  if (meta.profiles.length <= 1 || process.env.BROWSER_PROFILE_ID) {
    return;
  }

  const selectedIndex = meta.profiles.findIndex((entry) => entry.id === activeProfileId);
  const result = await dialog.showMessageBox({
    type: 'question',
    title: 'Выбор профиля',
    message: 'Выберите профиль для запуска',
    buttons: meta.profiles.map((entry) => entry.name),
    defaultId: selectedIndex >= 0 ? selectedIndex : 0,
    cancelId: selectedIndex >= 0 ? selectedIndex : 0,
    noLink: true
  });

  const chosen = meta.profiles[result.response];
  if (chosen && chosen.id !== activeProfileId) {
    relaunchToProfile(chosen.id);
  }
};

const createMainWindow = async (): Promise<BrowserWindow> => {
  const mainWindow = new BrowserWindow({
    width: 1366,
    height: 900,
    minWidth: 1024,
    minHeight: 720,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.js') }
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (!canOpenDevTools(runtimePrefs.settings.developerMode, input)) {
      event.preventDefault();
      sendToast('Developer Tools disabled while Developer mode is OFF');
    }
  });
  mainWindow.on('resize', () => {
    const active = getActiveTab();
    if (active?.view) updateViewBounds(active.view);
  });
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    sendTabsState();
    sendActiveNavigation();
    sendSettingsChanged();
    sendDownloadsUpdated();
    sendUpdateStatus();
    mainWindow.webContents.send('downloads:directory-changed', readDownloadDirectory());
  });

  if (isDev) await mainWindow.loadURL(rendererDevUrl);
  else await mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));

  browserState.mainWindow = mainWindow;

  const startup = runtimePrefs.settings.startupMode;
  const previousSession = readSessionSnapshot();
  const wasCleanExit = readLastExitClean();

  let shouldRestoreSession = startup === 'restore_session';

  if (!wasCleanExit && previousSession.tabs.length > 0) {
    const choice = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      title: 'Восстановление сессии',
      message: 'Похоже, приложение было закрыто некорректно. Восстановить предыдущую сессию?',
      buttons: ['Restore', 'Start fresh'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    });
    shouldRestoreSession = choice.response === 0;
  }

  const initialTabs = shouldRestoreSession && previousSession.tabs.length > 0
    ? previousSession.tabs
    : [{ url: toInternalPageUrl('newtab'), title: 'New Tab', isPrivate: false }];

  browserState.tabs = [];
  for (const sessionTab of initialTabs) {
    const tab = createTab();
    tab.title = sessionTab.title || tab.title;
    browserState.tabs.push(tab);
    await navigateTabTo(tab, sessionTab.url);
  }
  const activeIndex = shouldRestoreSession
    ? Math.min(Math.max(previousSession.activeTabIndex, 0), browserState.tabs.length - 1)
    : 0;
  browserState.activeTabId = browserState.tabs[activeIndex]?.id ?? browserState.tabs[0]?.id ?? null;
  attachActiveTabView();

  readSafeBookmarks();
  readSafeHistory();

  mainWindow.on('closed', () => {
    isAppClosing = true;
    if (persistSessionTimeout) {
      clearTimeout(persistSessionTimeout);
      persistSessionTimeout = null;
    }
    persistSessionSnapshotNow();
    writeLastExitClean(true);

    for (const tab of browserState.tabs) destroyTabResources(tab);
    for (const pending of pendingPermissionRequests.values()) {
      clearTimeout(pending.timeout);
      pending.resolve(false);
    }
    pendingPermissionRequests.clear();
    browserState.mainWindow = null;
    browserState.tabs = [];
    blockedRequestsByTab.clear();
    browserState.activeTabId = null;
    isAppClosing = false;
  });

  logInfo('main', 'Main window created');
  return mainWindow;
};

app
  .whenReady()
  .then(async () => {
    runtimePrefs.settings = readSafeSettings();
    ensureProfileDataVersion();
    initCrashReporter();
    initAutoUpdater();
    writeLastExitClean(false);
    const profileSession = session.fromPartition(PROFILE_PARTITION);
    configureSpellCheckerSessions();
    configureSessionNetworkPolicies(profileSession);
    configurePermissionHandlers(profileSession);
    configureDownloads(profileSession);
    await loadEnabledExtensions();

    configureSessionNetworkPolicies(session.defaultSession);
    configurePermissionHandlers(session.defaultSession);
    configureDownloads(session.defaultSession);

    const incognitoSession = session.fromPartition(INCOGNITO_PARTITION);
    configureSessionNetworkPolicies(incognitoSession);
    configurePermissionHandlers(incognitoSession);
    configureDownloads(incognitoSession);
    registerProcessErrorHandlers();
    registerAppProtocol();
    registerIpcHandlers();
    buildAppMenu();

    await chooseStartupProfileIfNeeded();

    periodicPersistTimer = setInterval(() => {
      if (browserState.mainWindow && !isAppClosing) {
        persistSessionSnapshotNow();
      }
    }, SESSION_SAVE_INTERVAL_MS);

    await createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow().catch((error) => logError('main', 'Failed to re-create main window', error));
      }
    });
  })
  .catch((error) => logError('main', 'Application initialization failed', error));

app.on('window-all-closed', () => {
  if (periodicPersistTimer) {
    clearInterval(periodicPersistTimer);
    periodicPersistTimer = null;
  }
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  isAppClosing = true;
  if (persistSessionTimeout) {
    clearTimeout(persistSessionTimeout);
    persistSessionTimeout = null;
  }
  persistSessionSnapshotNow();
  writeLastExitClean(true);
});
