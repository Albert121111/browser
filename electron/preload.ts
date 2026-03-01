import { contextBridge, ipcRenderer } from 'electron';

type NavigationState = { canGoBack: boolean; canGoForward: boolean };
type TabState = { id: string; title: string; url: string; isNewTab: boolean; isPrivate: boolean; canGoBack: boolean; canGoForward: boolean };
type TabsSnapshot = { tabs: TabState[]; activeTabId: string | null };
type BookmarkEntry = { url: string; title: string; createdAt: number };
type HistoryEntry = { url: string; title: string; timestamp: number };
type DownloadStatus = 'progressing' | 'paused' | 'completed' | 'cancelled' | 'interrupted';
type DownloadEntry = { id: string; fileName: string; savePath: string; totalBytes: number; receivedBytes: number; speedBytesPerSec: number; status: DownloadStatus };
type PermissionRequest = { id: string; origin: string; domain: string; permission: 'camera' | 'microphone' | 'geolocation' };
type PermissionPromptDecision = 'allow_once' | 'deny_always';
type FindInPageResult = { requestId: number; activeMatchOrdinal: number; matches: number; finalUpdate: boolean };
type UpdateStatus = { state: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'error'; message: string };
type BlockedRequestRecord = { tabId: string; url: string; reason: string; timestamp: number };
type PasswordCredentialMeta = { id: string; origin: string; username: string; createdAt: number; updatedAt: number };
type PasswordSavePrompt = { tabId: string; origin: string; username: string };
type ProfileMeta = { id: string; name: string; color: string };
type ExtensionEntry = { id: string; name: string; path: string; enabled: boolean; version: string };
type ExtensionsState = { developerModeEnabled: boolean; items: ExtensionEntry[] };
type ReaderArticle = { title: string; paragraphs: string[] };
type PerformanceSnapshot = { tabsCount: number; activeTabId: string | null; processes: Array<{ pid: number; type: string; memoryMb: number | null }>; activePageLoadMs: number | null };
type DiagnosticsSnapshot = { versions: { electron?: string; chromium?: string; node?: string }; profiles: ProfileMeta[]; activeProfileId: string; partitions: string[]; recentErrors: Array<{ timestamp: string; scope: string; message: string; detail: string }> };

type BrowserSettings = {
  version: 8;
  defaultSearchEngine: 'google';
  startupMode: 'newtab' | 'restore_session';
  privacy: {
    blockThirdPartyCookies: boolean;
    doNotTrack: boolean;
    crashReportingEnabled: boolean;
    contentBlockingEnabled: boolean;
    blockThirdPartyResources: boolean;
    contentBlockerUserRules: string[];
    contentBlockerSiteExceptions: string[];
    sitePermissions: Record<string, { camera: 'prompt' | 'deny'; microphone: 'prompt' | 'deny'; geolocation: 'prompt' | 'deny' }>;
    showTopSites: boolean;
    pinnedTopSiteOrigins: string[];
  };
  appearance: { defaultZoomPercent: number };
  passwords: { autoFillOnPageLoad: boolean };
  translate: { defaultTargetLanguage: string; openInNewTab: boolean };
  developerMode: boolean;
  spellcheck: { languages: string[] };
  parentalControl: { mode: 'off' | 'blocklist' | 'allowlist'; rules: string[]; exceptions: string[] };
  locale: 'en' | 'ru';
};

type Unsubscribe = () => void;
type CommandResult = { ok: boolean; message: string };

type ElectronApi = {
  navigateTo: (input: string) => Promise<void>;
  goBack: () => Promise<void>;
  goForward: () => Promise<void>;
  reload: () => Promise<void>;
  findInPage: (payload: { query: string; findNext: boolean; forward: boolean }) => Promise<void>;
  stopFindInPage: (action: 'clearSelection' | 'keepSelection' | 'activateSelection') => Promise<void>;
  zoomIn: () => Promise<number | null>;
  zoomOut: () => Promise<number | null>;
  zoomReset: () => Promise<number | null>;
  printPage: () => Promise<{ ok: boolean; message: string }>;
  exportPdf: () => Promise<{ ok: boolean; message: string }>;
  extractReaderArticle: () => Promise<ReaderArticle | null>;
  translateCurrentPage: () => Promise<{ ok: boolean; message: string }>;
  createTab: () => Promise<TabState | null>;
  createIncognitoTab: () => Promise<TabState | null>;
  closeTab: (id: string) => Promise<void>;
  restoreLastClosedTab: () => Promise<TabState | null>;
  setActiveTab: (id: string) => Promise<void>;
  listTabs: () => Promise<TabsSnapshot>;
  addBookmark: (entry: { url: string; title: string }) => Promise<BookmarkEntry[]>;
  removeBookmark: (url: string) => Promise<BookmarkEntry[]>;
  listBookmarks: () => Promise<BookmarkEntry[]>;
  addHistoryEntry: (entry: HistoryEntry) => Promise<HistoryEntry[]>;
  listHistory: () => Promise<HistoryEntry[]>;
  clearHistory: () => Promise<HistoryEntry[]>;
  getSettings: () => Promise<BrowserSettings>;
  updateSettings: (patch: Partial<BrowserSettings>) => Promise<BrowserSettings>;
  listDownloads: () => Promise<DownloadEntry[]>;
  pauseDownload: (id: string) => Promise<void>;
  resumeDownload: (id: string) => Promise<void>;
  cancelDownload: (id: string) => Promise<void>;
  showDownloadInFolder: (id: string) => Promise<void>;
  chooseDownloadDirectory: () => Promise<string>;
  getDownloadDirectory: () => Promise<string>;
  onDownloadsUpdated: (callback: (downloads: DownloadEntry[]) => void) => Unsubscribe;
  onDownloadDirectoryChanged: (callback: (directory: string) => void) => Unsubscribe;
  respondPermission: (payload: { id: string; decision: PermissionPromptDecision }) => Promise<void>;
  onPermissionRequest: (callback: (request: PermissionRequest) => void) => Unsubscribe;
  onFindInPageResult: (callback: (result: FindInPageResult) => void) => Unsubscribe;
  onSettingsChanged: (callback: (settings: BrowserSettings) => void) => Unsubscribe;
  onNavigationState: (callback: (state: NavigationState) => void) => Unsubscribe;
  onUrlChanged: (callback: (url: string) => void) => Unsubscribe;
  onTabsState: (callback: (state: TabsSnapshot) => void) => Unsubscribe;
  checkForUpdates: () => Promise<UpdateStatus>;
  getUpdateStatus: () => Promise<UpdateStatus>;
  restartToUpdate: () => Promise<void>;
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => Unsubscribe;
  getActiveBlockedRequests: () => Promise<BlockedRequestRecord[]>;
  importBlockList: () => Promise<{ imported: number; rejected: number }>;
  toggleBlockerExceptionForActiveSite: () => Promise<BrowserSettings>;
  listPasswords: () => Promise<PasswordCredentialMeta[]>;
  savePassword: (payload: { tabId: string; origin: string; username: string; password: string }) => Promise<PasswordCredentialMeta[]>;
  dismissPasswordSave: (tabId: string) => Promise<void>;
  deletePassword: (id: string) => Promise<PasswordCredentialMeta[]>;
  revealPassword: (id: string) => Promise<string | null>;
  copyPassword: (id: string) => Promise<boolean>;
  fillPasswordInActiveTab: (id: string) => Promise<boolean>;
  onPasswordSavePrompt: (callback: (payload: PasswordSavePrompt) => void) => Unsubscribe;
  listProfiles: () => Promise<ProfileMeta[]>;
  getActiveProfile: () => Promise<ProfileMeta | null>;
  createProfile: (payload: { name: string; color: string }) => Promise<ProfileMeta[]>;
  deleteProfile: (profileId: string) => Promise<ProfileMeta[]>;
  setActiveProfile: (profileId: string) => Promise<void>;
  listExtensions: () => Promise<ExtensionsState>;
  setExtensionsDeveloperMode: (enabled: boolean) => Promise<ExtensionsState>;
  loadUnpackedExtension: () => Promise<ExtensionsState>;
  toggleExtensionEnabled: (id: string) => Promise<ExtensionsState>;
  removeExtension: (id: string) => Promise<ExtensionsState>;
  exportSyncBackup: (payload: { includeHistory: boolean; password: string }) => Promise<{ ok: boolean; message: string }>;
  importSyncBackup: (payload: { strategy: 'merge' | 'replace'; password: string }) => Promise<{ ok: boolean; message: string }>;
  getPerformanceSnapshot: () => Promise<PerformanceSnapshot>;
  exportLogs: () => Promise<{ ok: boolean; message: string }>;
  allowParentalControlForActiveSite: () => Promise<BrowserSettings>;
  runCommand: (command: string) => Promise<CommandResult>;
  onToast: (callback: (message: string) => void) => Unsubscribe;
  getDiagnostics: () => Promise<DiagnosticsSnapshot>;
  exportDiagnostics: () => Promise<{ ok: boolean; message: string }>;
};

const electronApi: ElectronApi = {
  navigateTo: async (input) => ipcRenderer.invoke('browser:navigate-to', input) as Promise<void>,
  goBack: async () => ipcRenderer.invoke('browser:go-back') as Promise<void>,
  goForward: async () => ipcRenderer.invoke('browser:go-forward') as Promise<void>,
  reload: async () => ipcRenderer.invoke('browser:reload') as Promise<void>,
  findInPage: async (payload) => ipcRenderer.invoke('browser:find-in-page', payload) as Promise<void>,
  stopFindInPage: async (action) => ipcRenderer.invoke('browser:stop-find-in-page', action) as Promise<void>,
  zoomIn: async () => ipcRenderer.invoke('browser:zoom', 'in') as Promise<number | null>,
  zoomOut: async () => ipcRenderer.invoke('browser:zoom', 'out') as Promise<number | null>,
  zoomReset: async () => ipcRenderer.invoke('browser:zoom', 'reset') as Promise<number | null>,
  printPage: async () => ipcRenderer.invoke('browser:print') as Promise<{ ok: boolean; message: string }>,
  exportPdf: async () => ipcRenderer.invoke('browser:export-pdf') as Promise<{ ok: boolean; message: string }>,
  extractReaderArticle: async () => ipcRenderer.invoke('browser:reader-extract') as Promise<ReaderArticle | null>,
  translateCurrentPage: async () => ipcRenderer.invoke('browser:translate-current') as Promise<{ ok: boolean; message: string }>,
  createTab: async () => ipcRenderer.invoke('tabs:create-tab') as Promise<TabState | null>,
  createIncognitoTab: async () => ipcRenderer.invoke('tabs:create-incognito-tab') as Promise<TabState | null>,
  closeTab: async (id) => ipcRenderer.invoke('tabs:close-tab', id) as Promise<void>,
  restoreLastClosedTab: async () => ipcRenderer.invoke('tabs:restore-last-closed') as Promise<TabState | null>,
  setActiveTab: async (id) => ipcRenderer.invoke('tabs:set-active-tab', id) as Promise<void>,
  listTabs: async () => ipcRenderer.invoke('tabs:list-tabs') as Promise<TabsSnapshot>,
  addBookmark: async (entry) => ipcRenderer.invoke('bookmarks:add-bookmark', entry) as Promise<BookmarkEntry[]>,
  removeBookmark: async (url) => ipcRenderer.invoke('bookmarks:remove-bookmark', url) as Promise<BookmarkEntry[]>,
  listBookmarks: async () => ipcRenderer.invoke('bookmarks:list-bookmarks') as Promise<BookmarkEntry[]>,
  addHistoryEntry: async (entry) => ipcRenderer.invoke('history:add-history-entry', entry) as Promise<HistoryEntry[]>,
  listHistory: async () => ipcRenderer.invoke('history:list-history') as Promise<HistoryEntry[]>,
  clearHistory: async () => ipcRenderer.invoke('history:clear-history') as Promise<HistoryEntry[]>,
  getSettings: async () => ipcRenderer.invoke('settings:get') as Promise<BrowserSettings>,
  updateSettings: async (patch) => ipcRenderer.invoke('settings:update', patch) as Promise<BrowserSettings>,
  listDownloads: async () => ipcRenderer.invoke('downloads:list') as Promise<DownloadEntry[]>,
  pauseDownload: async (id) => ipcRenderer.invoke('downloads:pause', id) as Promise<void>,
  resumeDownload: async (id) => ipcRenderer.invoke('downloads:resume', id) as Promise<void>,
  cancelDownload: async (id) => ipcRenderer.invoke('downloads:cancel', id) as Promise<void>,
  showDownloadInFolder: async (id) => ipcRenderer.invoke('downloads:show-in-folder', id) as Promise<void>,
  chooseDownloadDirectory: async () => ipcRenderer.invoke('downloads:choose-directory') as Promise<string>,
  getDownloadDirectory: async () => ipcRenderer.invoke('downloads:get-directory') as Promise<string>,
  respondPermission: async (payload) => ipcRenderer.invoke('permissions:respond', payload) as Promise<void>,
  onDownloadsUpdated: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, downloads: DownloadEntry[]): void => callback(downloads);
    ipcRenderer.on('downloads:updated', listener);
    return (): void => ipcRenderer.removeListener('downloads:updated', listener);
  },
  onDownloadDirectoryChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, directory: string): void => callback(directory);
    ipcRenderer.on('downloads:directory-changed', listener);
    return (): void => ipcRenderer.removeListener('downloads:directory-changed', listener);
  },
  onPermissionRequest: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, request: PermissionRequest): void => callback(request);
    ipcRenderer.on('permissions:request', listener);
    return (): void => ipcRenderer.removeListener('permissions:request', listener);
  },
  onFindInPageResult: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, result: FindInPageResult): void => callback(result);
    ipcRenderer.on('browser:find-result', listener);
    return (): void => ipcRenderer.removeListener('browser:find-result', listener);
  },
  onSettingsChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, settings: BrowserSettings): void => callback(settings);
    ipcRenderer.on('settings:changed', listener);
    return (): void => ipcRenderer.removeListener('settings:changed', listener);
  },
  onNavigationState: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: NavigationState): void => callback(state);
    ipcRenderer.on('browser:navigation-state', listener);
    return (): void => ipcRenderer.removeListener('browser:navigation-state', listener);
  },
  onUrlChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, url: string): void => callback(url);
    ipcRenderer.on('browser:url-changed', listener);
    return (): void => ipcRenderer.removeListener('browser:url-changed', listener);
  },
  onTabsState: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: TabsSnapshot): void => callback(state);
    ipcRenderer.on('tabs:state', listener);
    return (): void => ipcRenderer.removeListener('tabs:state', listener);
  },
  checkForUpdates: async () => ipcRenderer.invoke('updates:check') as Promise<UpdateStatus>,
  getUpdateStatus: async () => ipcRenderer.invoke('updates:get-status') as Promise<UpdateStatus>,
  restartToUpdate: async () => ipcRenderer.invoke('updates:quit-and-install') as Promise<void>,
  onUpdateStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: UpdateStatus): void => callback(status);
    ipcRenderer.on('updates:status', listener);
    return (): void => ipcRenderer.removeListener('updates:status', listener);
  },
  getActiveBlockedRequests: async () => ipcRenderer.invoke('blocker:get-active-tab-records') as Promise<BlockedRequestRecord[]>,
  importBlockList: async () => ipcRenderer.invoke('blocker:import-list') as Promise<{ imported: number; rejected: number }>,
  toggleBlockerExceptionForActiveSite: async () => ipcRenderer.invoke('blocker:toggle-site-exception') as Promise<BrowserSettings>,
  listPasswords: async () => ipcRenderer.invoke('passwords:list') as Promise<PasswordCredentialMeta[]>,
  savePassword: async (payload) => ipcRenderer.invoke('passwords:save', payload) as Promise<PasswordCredentialMeta[]>,
  dismissPasswordSave: async (tabId) => ipcRenderer.invoke('passwords:dismiss-save', tabId) as Promise<void>,
  deletePassword: async (id) => ipcRenderer.invoke('passwords:delete', id) as Promise<PasswordCredentialMeta[]>,
  revealPassword: async (id) => ipcRenderer.invoke('passwords:reveal', id) as Promise<string | null>,
  copyPassword: async (id) => ipcRenderer.invoke('passwords:copy', id) as Promise<boolean>,
  fillPasswordInActiveTab: async (id) => ipcRenderer.invoke('passwords:fill-active', id) as Promise<boolean>,
  onPasswordSavePrompt: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: PasswordSavePrompt): void => callback(payload);
    ipcRenderer.on('passwords:save-prompt', listener);
    return (): void => ipcRenderer.removeListener('passwords:save-prompt', listener);
  },
  listProfiles: async () => ipcRenderer.invoke('profiles:list') as Promise<ProfileMeta[]>,
  getActiveProfile: async () => ipcRenderer.invoke('profiles:get-active') as Promise<ProfileMeta | null>,
  createProfile: async (payload) => ipcRenderer.invoke('profiles:create', payload) as Promise<ProfileMeta[]>,
  deleteProfile: async (profileId) => ipcRenderer.invoke('profiles:delete', profileId) as Promise<ProfileMeta[]>,
  setActiveProfile: async (profileId) => ipcRenderer.invoke('profiles:set-active', profileId) as Promise<void>,
  listExtensions: async () => ipcRenderer.invoke('extensions:list') as Promise<ExtensionsState>,
  setExtensionsDeveloperMode: async (enabled) => ipcRenderer.invoke('extensions:set-developer-mode', enabled) as Promise<ExtensionsState>,
  loadUnpackedExtension: async () => ipcRenderer.invoke('extensions:load-unpacked') as Promise<ExtensionsState>,
  toggleExtensionEnabled: async (id) => ipcRenderer.invoke('extensions:toggle-enabled', id) as Promise<ExtensionsState>,
  removeExtension: async (id) => ipcRenderer.invoke('extensions:remove', id) as Promise<ExtensionsState>,
  exportSyncBackup: async (payload) => ipcRenderer.invoke('sync:export-backup', payload) as Promise<{ ok: boolean; message: string }>,
  importSyncBackup: async (payload) => ipcRenderer.invoke('sync:import-backup', payload) as Promise<{ ok: boolean; message: string }>,
  getPerformanceSnapshot: async () => ipcRenderer.invoke('performance:get-snapshot') as Promise<PerformanceSnapshot>,
  exportLogs: async () => ipcRenderer.invoke('logs:export') as Promise<{ ok: boolean; message: string }>,
  allowParentalControlForActiveSite: async () => ipcRenderer.invoke('parental:allow-active-site') as Promise<BrowserSettings>,
  runCommand: async (command) => ipcRenderer.invoke('commands:run', command) as Promise<CommandResult>,
  onToast: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, message: string): void => callback(message);
    ipcRenderer.on('app:toast', listener);
    return (): void => ipcRenderer.removeListener('app:toast', listener);
  },
  getDiagnostics: async () => ipcRenderer.invoke('diagnostics:get') as Promise<DiagnosticsSnapshot>,
  exportDiagnostics: async () => ipcRenderer.invoke('diagnostics:export') as Promise<{ ok: boolean; message: string }>
};

contextBridge.exposeInMainWorld('electronAPI', electronApi);
