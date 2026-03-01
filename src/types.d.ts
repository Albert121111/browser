/// <reference types="vite/client" />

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

interface ElectronApi {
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
}

declare global {
  interface Window {
    electronAPI: ElectronApi;
  }
}

export {};
