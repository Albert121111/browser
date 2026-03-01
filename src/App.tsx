import { FormEvent, KeyboardEvent as ReactKeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { toInternalPageUrl } from '../shared/internal-pages';
import { buildTopSites } from '../shared/top-sites-utils';
import { logError } from './logger';
import { t, type SupportedLocale } from './i18n';
import './styles.css';

const App = (): JSX.Element => {
  const [tabs, setTabs] = useState<TabState[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [address, setAddress] = useState<string>('');
  const [navigationState, setNavigationState] = useState<NavigationState>({ canGoBack: false, canGoForward: false });
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [settings, setSettings] = useState<BrowserSettings | null>(null);
  const [downloads, setDownloads] = useState<DownloadEntry[]>([]);
  const [downloadDirectory, setDownloadDirectory] = useState<string>('');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [pendingPermission, setPendingPermission] = useState<PermissionRequest | null>(null);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({ state: 'idle', message: '' });
  const [blockedRequests, setBlockedRequests] = useState<BlockedRequestRecord[]>([]);
  const [blockerPanelOpen, setBlockerPanelOpen] = useState<boolean>(false);
  const [findPanelOpen, setFindPanelOpen] = useState<boolean>(false);
  const [findQuery, setFindQuery] = useState<string>('');
  const [findResult, setFindResult] = useState<FindInPageResult>({ requestId: 0, activeMatchOrdinal: 0, matches: 0, finalUpdate: false });
  const [passwords, setPasswords] = useState<PasswordCredentialMeta[]>([]);
  const [passwordPrompt, setPasswordPrompt] = useState<PasswordSavePrompt | null>(null);
  const [profiles, setProfiles] = useState<ProfileMeta[]>([]);
  const [activeProfile, setActiveProfile] = useState<ProfileMeta | null>(null);
  const [extensionsState, setExtensionsState] = useState<ExtensionsState>({ developerModeEnabled: false, items: [] });
  const [readerArticle, setReaderArticle] = useState<ReaderArticle | null>(null);
  const [readerSourceUrl, setReaderSourceUrl] = useState<string>('');
  const [pdfBusy, setPdfBusy] = useState<boolean>(false);
  const [syncIncludeHistory, setSyncIncludeHistory] = useState<boolean>(false);
  const [syncStrategy, setSyncStrategy] = useState<'merge' | 'replace'>('merge');
  const [performanceSnapshot, setPerformanceSnapshot] = useState<PerformanceSnapshot>({ tabsCount: 0, activeTabId: null, processes: [], activePageLoadMs: null });
  const [toastMessage, setToastMessage] = useState<string>('');
  const [diagnostics, setDiagnostics] = useState<DiagnosticsSnapshot | null>(null);

  const addressInputRef = useRef<HTMLInputElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  const activeTab = useMemo(() => tabs.find((tab) => tab.id === activeTabId) ?? null, [tabs, activeTabId]);
  const locale: SupportedLocale = settings?.locale === 'ru' ? 'ru' : 'en';
  const localeTag = locale === 'ru' ? 'ru-RU' : 'en-US';
  const isSettingsPage = activeTab?.url === toInternalPageUrl('settings');
  const isDownloadsPage = activeTab?.url === toInternalPageUrl('downloads');
  const isPasswordsPage = activeTab?.url === toInternalPageUrl('passwords');
  const isExtensionsPage = activeTab?.url === toInternalPageUrl('extensions');
  const isNewTabPage = activeTab?.url === toInternalPageUrl('newtab');
  const isSyncPage = activeTab?.url === toInternalPageUrl('sync');
  const isPerformancePage = activeTab?.url === toInternalPageUrl('performance');
  const isDiagnosticsPage = activeTab?.url === toInternalPageUrl('diagnostics');
  const now = new Date();
  const heroTime = now.toLocaleTimeString(localeTag, { hour: '2-digit', minute: '2-digit' });
  const heroDate = now.toLocaleDateString(localeTag, { weekday: 'long', day: 'numeric', month: 'long' });

  const spellcheckLanguageOptions = ['ru-RU', 'en-US', 'de-DE', 'fr-FR', 'es-ES'];

  const topSites = useMemo(() => {
    if (!settings?.privacy.showTopSites) {
      return [];
    }

    return buildTopSites(history, settings.privacy.pinnedTopSiteOrigins, 8);
  }, [history, settings]);

  useEffect(() => {
    const unsubscribeNav = window.electronAPI.onNavigationState((state) => {
      setNavigationState(state);
    });

    const unsubscribeUrl = window.electronAPI.onUrlChanged((url) => {
      setAddress(url);
    });

    const unsubscribeTabs = window.electronAPI.onTabsState((snapshot) => {
      setTabs(snapshot.tabs);
      setActiveTabId(snapshot.activeTabId);
    });

    const unsubscribeSettings = window.electronAPI.onSettingsChanged((nextSettings) => {
      setSettings(nextSettings);
    });

    const unsubscribeDownloads = window.electronAPI.onDownloadsUpdated((nextDownloads) => {
      setDownloads(nextDownloads);
    });

    const unsubscribeDownloadDir = window.electronAPI.onDownloadDirectoryChanged((directory) => {
      setDownloadDirectory(directory);
    });

    const unsubscribePermission = window.electronAPI.onPermissionRequest((request) => {
      setPendingPermission(request);
    });

    const unsubscribeFind = window.electronAPI.onFindInPageResult((result) => {
      setFindResult(result);
    });

    const unsubscribeUpdateStatus = window.electronAPI.onUpdateStatus((status) => {
      setUpdateStatus(status);
    });

    const unsubscribeToast = window.electronAPI.onToast((message) => {
      setToastMessage(message);
      window.setTimeout(() => setToastMessage(''), 3000);
    });

    const unsubscribePasswordPrompt = window.electronAPI.onPasswordSavePrompt((payload) => {
      setPasswordPrompt(payload);
    });

    const init = async (): Promise<void> => {
      try {
        const [tabsSnapshot, bookmarksData, historyData, initialSettings, initialDownloads, initialDownloadDir, initialUpdateStatus, initialBlocked, initialPasswords, initialProfiles, currentProfile, initialExtensions, initialPerf] = await Promise.all([
          window.electronAPI.listTabs(),
          window.electronAPI.listBookmarks(),
          window.electronAPI.listHistory(),
          window.electronAPI.getSettings(),
          window.electronAPI.listDownloads(),
          window.electronAPI.getDownloadDirectory(),
          window.electronAPI.getUpdateStatus(),
          window.electronAPI.getActiveBlockedRequests(),
          window.electronAPI.listPasswords(),
          window.electronAPI.listProfiles(),
          window.electronAPI.getActiveProfile(),
          window.electronAPI.listExtensions(),
          window.electronAPI.getPerformanceSnapshot()
        ]);

        setTabs(tabsSnapshot.tabs);
        setActiveTabId(tabsSnapshot.activeTabId);
        setBookmarks(bookmarksData);
        setHistory(historyData.slice().reverse());
        setSettings(initialSettings);
        setDownloads(initialDownloads);
        setDownloadDirectory(initialDownloadDir);
        setUpdateStatus(initialUpdateStatus);
        setBlockedRequests(initialBlocked);
        setPasswords(initialPasswords);
        setProfiles(initialProfiles);
        setActiveProfile(currentProfile);
        setExtensionsState(initialExtensions);
        setPerformanceSnapshot(initialPerf);
      } catch (error) {
        logError('renderer', 'Failed to initialize state', error);
      }
    };

    void init();

    return () => {
      unsubscribeNav();
      unsubscribeUrl();
      unsubscribeTabs();
      unsubscribeSettings();
      unsubscribeDownloads();
      unsubscribeDownloadDir();
      unsubscribePermission();
      unsubscribeFind();
      unsubscribeUpdateStatus();
      unsubscribeToast();
      unsubscribePasswordPrompt();
    };
  }, []);

  useEffect(() => {
    if (!isPerformancePage) {
      return;
    }

    let disposed = false;
    const tick = (): void => {
      void window.electronAPI.getPerformanceSnapshot().then((snapshot) => {
        if (!disposed) {
          setPerformanceSnapshot(snapshot);
        }
      }).catch((error: unknown) => {
        logError('renderer', 'Failed to refresh performance snapshot', error);
      });
    };

    tick();
    const timer = window.setInterval(tick, 2000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [isPerformancePage]);

  useEffect(() => {
    if (!isDiagnosticsPage) {
      return;
    }

    let disposed = false;
    void window.electronAPI.getDiagnostics().then((snapshot) => {
      if (!disposed) {
        setDiagnostics(snapshot);
      }
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to load diagnostics', error);
    });

    return () => {
      disposed = true;
    };
  }, [isDiagnosticsPage]);

  useEffect(() => {
    void window.electronAPI.getActiveBlockedRequests().then(setBlockedRequests).catch((error: unknown) => {
      logError('renderer', 'Failed to refresh blocked requests', error);
    });
  }, [activeTabId, address]);

  useEffect(() => {
    if (findPanelOpen) {
      findInputRef.current?.focus();
      findInputRef.current?.select();
    }
  }, [findPanelOpen]);

  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) {
        return false;
      }

      const tag = target.tagName.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        return true;
      }

      return target.isContentEditable;
    };

    const handler = (event: KeyboardEvent): void => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) {
        if (event.key === 'Escape' && findPanelOpen) {
          event.preventDefault();
          closeFindPanel();
        }
        return;
      }

      const key = event.key.toLowerCase();
      const editable = isEditableTarget(event.target);

      if (key === 'f') {
        event.preventDefault();
        openFindPanel();
        return;
      }

      if (key === 'l') {
        event.preventDefault();
        addressInputRef.current?.focus();
        addressInputRef.current?.select();
        return;
      }

      if (editable) {
        return;
      }

      if (key === 't' && event.shiftKey) {
        event.preventDefault();
        restoreLastClosedTab();
        return;
      }

      if (key === 'n' && event.shiftKey) {
        event.preventDefault();
        createIncognitoTab();
        return;
      }

      if (key === 't') {
        event.preventDefault();
        createTab();
        return;
      }

      if (key === 'w') {
        event.preventDefault();
        if (activeTabId) {
          closeTab(activeTabId);
        }
        return;
      }

      if (key === 'p') {
        event.preventDefault();
        printPage();
        return;
      }

      if (key === 's' && event.shiftKey) {
        event.preventDefault();
        exportPdf();
        return;
      }

      if (key === '0') {
        event.preventDefault();
        void window.electronAPI.zoomReset();
        return;
      }

      if (key === '-' || key === '_') {
        event.preventDefault();
        void window.electronAPI.zoomOut();
        return;
      }

      if (key === '=' || key === '+') {
        event.preventDefault();
        void window.electronAPI.zoomIn();
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeTabId, findPanelOpen]);

  const submitNavigation = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    void window.electronAPI
      .navigateTo(address)
      .then(async () => {
        const historyData = await window.electronAPI.listHistory();
        setHistory(historyData.slice().reverse());
      })
      .catch((error: unknown) => {
        logError('renderer', 'Failed to navigate', error);
      });
  };

  const updateSettings = (patch: Partial<BrowserSettings>): void => {
    void window.electronAPI
      .updateSettings(patch)
      .then((next) => setSettings(next))
      .catch((error: unknown) => {
        logError('renderer', 'Failed to update settings', error);
      });
  };

  const createTab = (): void => {
    void window.electronAPI.runCommand('file.newTab').catch((error: unknown) => {
      logError('renderer', 'Failed to create tab', error);
    });
  };

  const createIncognitoTab = (): void => {
    void window.electronAPI.runCommand('file.newIncognitoWindow').catch((error: unknown) => {
      logError('renderer', 'Failed to create incognito tab', error);
    });
  };

  const closeTab = (id: string): void => {
    void window.electronAPI.closeTab(id).catch((error: unknown) => {
      logError('renderer', 'Failed to close tab', error);
    });
  };

  const activateTab = (id: string): void => {
    void window.electronAPI.setActiveTab(id).catch((error: unknown) => {
      logError('renderer', 'Failed to set active tab', error);
    });
  };

  const addBookmark = (): void => {
    if (!activeTab || activeTab.isNewTab || !activeTab.url) {
      return;
    }

    void window.electronAPI
      .addBookmark({ url: activeTab.url, title: activeTab.title || activeTab.url })
      .then((items) => setBookmarks(items))
      .catch((error: unknown) => {
        logError('renderer', 'Failed to add bookmark', error);
      });
  };

  const removeBookmark = (url: string): void => {
    void window.electronAPI
      .removeBookmark(url)
      .then((items) => setBookmarks(items))
      .catch((error: unknown) => {
        logError('renderer', 'Failed to remove bookmark', error);
      });
  };

  const clearHistory = (): void => {
    void window.electronAPI
      .clearHistory()
      .then((items) => setHistory(items))
      .catch((error: unknown) => {
        logError('renderer', 'Failed to clear history', error);
      });
  };

  const openFromEntry = (url: string): void => {
    setAddress(url);
    void window.electronAPI.navigateTo(url).catch((error: unknown) => {
      logError('renderer', 'Failed to open URL from list', error);
    });
  };

  const toggleTopSitePin = (origin: string): void => {
    if (!settings) {
      return;
    }

    const pinned = new Set(settings.privacy.pinnedTopSiteOrigins);
    if (pinned.has(origin)) {
      pinned.delete(origin);
    } else {
      pinned.add(origin);
    }

    updateSettings({
      privacy: {
        ...settings.privacy,
        pinnedTopSiteOrigins: Array.from(pinned)
      }
    });
  };

  const goBack = (): void => {
    void window.electronAPI.runCommand('history.back').catch((error: unknown) => {
      logError('renderer', 'Failed to go back', error);
    });
  };

  const goForward = (): void => {
    void window.electronAPI.runCommand('history.forward').catch((error: unknown) => {
      logError('renderer', 'Failed to go forward', error);
    });
  };

  const reload = (): void => {
    void window.electronAPI.runCommand('view.reload').catch((error: unknown) => {
      logError('renderer', 'Failed to reload', error);
    });
  };

  const chooseDownloadDirectory = (): void => {
    void window.electronAPI.chooseDownloadDirectory().then((dir) => {
      setDownloadDirectory(dir);
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to choose download directory', error);
    });
  };

  const pauseDownload = (id: string): void => {
    void window.electronAPI.pauseDownload(id).catch((error: unknown) => {
      logError('renderer', 'Failed to pause download', error);
    });
  };

  const resumeDownload = (id: string): void => {
    void window.electronAPI.resumeDownload(id).catch((error: unknown) => {
      logError('renderer', 'Failed to resume download', error);
    });
  };

  const cancelDownload = (id: string): void => {
    void window.electronAPI.cancelDownload(id).catch((error: unknown) => {
      logError('renderer', 'Failed to cancel download', error);
    });
  };

  const showDownloadInFolder = (id: string): void => {
    void window.electronAPI.showDownloadInFolder(id).catch((error: unknown) => {
      logError('renderer', 'Failed to show download in folder', error);
    });
  };

  const openFindPanel = (): void => {
    setFindPanelOpen(true);
    if (findQuery.trim()) {
      void window.electronAPI.findInPage({ query: findQuery, findNext: false, forward: true });
    }
  };

  const closeFindPanel = (): void => {
    setFindPanelOpen(false);
    setFindResult({ requestId: 0, activeMatchOrdinal: 0, matches: 0, finalUpdate: true });
    void window.electronAPI.stopFindInPage('clearSelection').catch((error: unknown) => {
      logError('renderer', 'Failed to stop find in page', error);
    });
  };

  const onFindSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void window.electronAPI.findInPage({ query: findQuery, findNext: true, forward: true }).catch((error: unknown) => {
      logError('renderer', 'Failed to find next match', error);
    });
  };

  const onFindKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeFindPanel();
    }
  };

  const findNext = (): void => {
    void window.electronAPI.findInPage({ query: findQuery, findNext: true, forward: true }).catch((error: unknown) => {
      logError('renderer', 'Failed to find next match', error);
    });
  };

  const findPrev = (): void => {
    void window.electronAPI.findInPage({ query: findQuery, findNext: true, forward: false }).catch((error: unknown) => {
      logError('renderer', 'Failed to find previous match', error);
    });
  };

  const restoreLastClosedTab = (): void => {
    void window.electronAPI.restoreLastClosedTab().catch((error: unknown) => {
      logError('renderer', 'Failed to restore last closed tab', error);
    });
  };

  const printPage = (): void => {
    void window.electronAPI.printPage().then((result) => {
      if (!result.ok) {
        window.alert(result.message || 'Печать недоступна');
      }
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to print page', error);
      window.alert('Печать недоступна');
    });
  };

  const translateCurrentPage = (): void => {
    void window.electronAPI.translateCurrentPage().then((result) => {
      if (!result.ok) {
        window.alert(result.message);
      }
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to translate current page', error);
      window.alert('Translate failed');
    });
  };

  const openReaderMode = (): void => {
    void window.electronAPI.extractReaderArticle().then((article) => {
      if (!article) {
        window.alert('Reader mode недоступен для этой страницы');
        return;
      }
      setReaderSourceUrl(activeTab?.url ?? '');
      setReaderArticle(article);
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to extract reader article', error);
      window.alert('Reader mode недоступен');
    });
  };

  const closeReaderMode = (): void => {
    setReaderArticle(null);
    setReaderSourceUrl('');
  };

  const exportPdf = (): void => {
    setPdfBusy(true);
    void window.electronAPI.exportPdf().then((result) => {
      window.alert(result.message);
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to export pdf', error);
      window.alert('Failed to export PDF');
    }).finally(() => {
      setPdfBusy(false);
    });
  };

  const checkForUpdates = (): void => {
    void window.electronAPI.runCommand('help.checkUpdates').catch((error: unknown) => {
      logError('renderer', 'Failed to check updates', error);
    });
  };

  const restartForUpdate = (): void => {
    void window.electronAPI.restartToUpdate().catch((error: unknown) => {
      logError('renderer', 'Failed to restart to install update', error);
    });
  };

  const importBlockList = (): void => {
    void window.electronAPI.importBlockList().then((result) => {
      window.alert(`Импортировано правил: ${result.imported}. Отклонено: ${result.rejected}.`);
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to import block list', error);
    });
  };

  const savePromptedPassword = (): void => {
    if (!passwordPrompt || !passwordInputRef.current) {
      return;
    }

    const password = passwordInputRef.current.value;
    if (!password) {
      return;
    }

    void window.electronAPI.savePassword({
      tabId: passwordPrompt.tabId,
      origin: passwordPrompt.origin,
      username: passwordPrompt.username,
      password
    }).then((next) => {
      if (passwordInputRef.current) {
        passwordInputRef.current.value = '';
      }
      setPasswords(next);
      setPasswordPrompt(null);
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to save password', error);
    });
  };

  const dismissPasswordPrompt = (): void => {
    if (!passwordPrompt) {
      return;
    }

    void window.electronAPI.dismissPasswordSave(passwordPrompt.tabId).catch((error: unknown) => {
      logError('renderer', 'Failed to dismiss password prompt', error);
    });
    setPasswordPrompt(null);
    if (passwordInputRef.current) {
      passwordInputRef.current.value = '';
    }
  };

  const deletePassword = (id: string): void => {
    void window.electronAPI.deletePassword(id).then(setPasswords).catch((error: unknown) => {
      logError('renderer', 'Failed to delete password', error);
    });
  };

  const revealPassword = (id: string): void => {
    if (!window.confirm('Показать пароль? Убедитесь, что экран не видят другие.')) {
      return;
    }

    void window.electronAPI.revealPassword(id).then((secret) => {
      window.alert(secret ?? 'Пароль не найден');
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to reveal password', error);
    });
  };

  const copyPassword = (id: string): void => {
    void window.electronAPI.copyPassword(id).then((ok) => {
      if (ok) {
        window.alert('Пароль скопирован в буфер обмена');
      }
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to copy password', error);
    });
  };

  const fillPassword = (id: string): void => {
    void window.electronAPI.fillPasswordInActiveTab(id).then((ok) => {
      if (!ok) {
        window.alert('Подстановка недоступна для текущего сайта');
      }
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to fill password', error);
    });
  };

  const exportDiagnostics = (): void => {
    void window.electronAPI.exportDiagnostics().then((result) => {
      window.alert(result.message);
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to export diagnostics', error);
      window.alert('Failed to export diagnostics');
    });
  };

  const exportLogs = (): void => {
    void window.electronAPI.exportLogs().then((result) => {
      window.alert(result.message);
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to export logs', error);
      window.alert('Failed to export logs');
    });
  };

  const exportSyncBackup = (): void => {
    const password = window.prompt('Master password для экспорта (мин 8 символов):', '');
    if (!password) {
      return;
    }

    void window.electronAPI.exportSyncBackup({ includeHistory: syncIncludeHistory, password }).then((result) => {
      window.alert(result.message);
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to export sync backup', error);
      window.alert('Export failed');
    });
  };

  const importSyncBackup = (): void => {
    const password = window.prompt('Master password для импорта:', '');
    if (!password) {
      return;
    }

    void window.electronAPI.importSyncBackup({ strategy: syncStrategy, password }).then((result) => {
      window.alert(result.message);
      void window.electronAPI.listBookmarks().then(setBookmarks);
      void window.electronAPI.listHistory().then((items) => setHistory(items.slice().reverse()));
      void window.electronAPI.getSettings().then(setSettings);
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to import sync backup', error);
      window.alert('Import failed');
    });
  };

  const createProfile = (): void => {
    const name = window.prompt('Имя профиля', 'New Profile');
    if (!name) {
      return;
    }

    void window.electronAPI.createProfile({ name, color: '#64748b' }).then((next) => {
      setProfiles(next);
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to create profile', error);
    });
  };

  const deleteProfile = (profileId: string): void => {
    if (!window.confirm('Удалить профиль? Активный профиль удалить нельзя.')) {
      return;
    }

    void window.electronAPI.deleteProfile(profileId).then((next) => {
      setProfiles(next);
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to delete profile', error);
    });
  };

  const switchProfile = (profileId: string): void => {
    if (!window.confirm('Переключение профиля перезапустит приложение. Продолжить?')) {
      return;
    }

    void window.electronAPI.setActiveProfile(profileId).catch((error: unknown) => {
      logError('renderer', 'Failed to switch profile', error);
    });
  };

  const setExtensionsDeveloperMode = (enabled: boolean): void => {
    if (enabled) {
      window.alert('Внимание: расширения в developer mode могут иметь доступ к данным страниц.');
    }

    void window.electronAPI.setExtensionsDeveloperMode(enabled).then(setExtensionsState).catch((error: unknown) => {
      logError('renderer', 'Failed to toggle extensions developer mode', error);
    });
  };

  const loadUnpackedExtension = (): void => {
    void window.electronAPI.loadUnpackedExtension().then(setExtensionsState).catch((error: unknown) => {
      logError('renderer', 'Failed to load unpacked extension', error);
    });
  };

  const toggleExtensionEnabled = (id: string): void => {
    void window.electronAPI.toggleExtensionEnabled(id).then(setExtensionsState).catch((error: unknown) => {
      logError('renderer', 'Failed to toggle extension', error);
    });
  };

  const removeExtension = (id: string): void => {
    void window.electronAPI.removeExtension(id).then(setExtensionsState).catch((error: unknown) => {
      logError('renderer', 'Failed to remove extension', error);
    });
  };

  const toggleSiteBlockerException = (): void => {
    void window.electronAPI.toggleBlockerExceptionForActiveSite().then((nextSettings) => {
      setSettings(nextSettings);
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to toggle blocker site exception', error);
    });
  };

  const allowParentalControlForActiveSite = (): void => {
    void window.electronAPI.allowParentalControlForActiveSite().then((nextSettings) => {
      setSettings(nextSettings);
    }).catch((error: unknown) => {
      logError('renderer', 'Failed to add parental control site exception', error);
    });
  };

  const respondPermission = (decision: PermissionPromptDecision): void => {
    if (!pendingPermission) {
      return;
    }

    const request = pendingPermission;
    setPendingPermission(null);
    void window.electronAPI.respondPermission({ id: request.id, decision }).catch((error: unknown) => {
      logError('renderer', 'Failed to respond permission prompt', error);
    });
  };

  return (
    <div className="app-shell">
      <header className="tabs-bar">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`tab-item ${tab.id === activeTabId ? 'active' : ''}`}
            onClick={() => activateTab(tab.id)}
          >
            <span className="tab-title">
              {tab.isPrivate ? '🕶 Incognito · ' : ''}
              {tab.title || (tab.isNewTab ? 'New Tab' : tab.url || 'Untitled')}
            </span>
            <span
              className="tab-close"
              role="button"
              tabIndex={0}
              onClick={(event) => {
                event.stopPropagation();
                closeTab(tab.id);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  closeTab(tab.id);
                }
              }}
            >
              ×
            </span>
          </button>
        ))}
        <button type="button" className="tab-plus" onClick={createTab}>
          +
        </button>
      </header>

      <header className="toolbar">
        <button type="button" onClick={goBack} disabled={!navigationState.canGoBack}>
          Back
        </button>
        <button type="button" onClick={goForward} disabled={!navigationState.canGoForward}>
          Forward
        </button>
        <button type="button" onClick={reload}>
          Reload
        </button>
        <button type="button" onClick={addBookmark} title="Добавить в закладки" aria-label="Add bookmark">
          ★
        </button>
        <form className="address-form" onSubmit={submitNavigation}>
          <input
            ref={addressInputRef}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="Поиск в Google или ввод URL"
            autoComplete="off"
            aria-label="Address bar"
          />
        </form>
        <button type="button" onClick={openReaderMode} disabled={!activeTab || activeTab.url.startsWith('app://')}>Reader</button>
        <button type="button" onClick={translateCurrentPage} disabled={!activeTab || activeTab.url.startsWith('app://')}>Translate</button>
        <button type="button" onClick={exportPdf} disabled={pdfBusy}>{pdfBusy ? 'Exporting…' : 'Export PDF'}</button>
        <button type="button" className="new-tab-button" onClick={createTab}>
          Новая вкладка
        </button>
        <button type="button" className="new-tab-button" onClick={createIncognitoTab}>
          Incognito
        </button>
        <select
          value={activeProfile?.id ?? ''}
          onChange={(event) => switchProfile(event.target.value)}
          aria-label="Profile selector"
        >
          {profiles.map((profile) => (
            <option key={profile.id} value={profile.id}>
              {profile.name}
            </option>
          ))}
        </select>
        <button type="button" onClick={createProfile}>+ Profile</button>
        {activeProfile && activeProfile.id !== 'default' && (
          <button type="button" onClick={() => deleteProfile(activeProfile.id)}>Delete Profile</button>
        )}
        <button type="button" onClick={() => setSidebarOpen((open) => !open)}>
          {sidebarOpen ? 'Скрыть панель' : 'Показать панель'}
        </button>
        <button type="button" onClick={() => setBlockerPanelOpen((open) => !open)} title="Content blocker">
          🛡 {blockedRequests.length}
        </button>
      </header>

      <div className="meta" style={{ padding: '4px 12px' }}>Профиль: {activeProfile?.name ?? 'default'}</div>

      {blockerPanelOpen && (
        <div className="find-panel" role="dialog" aria-label="Blocked requests">
          <div className="find-panel-form">
            <strong>Blocked</strong>
            <button type="button" className="remove-btn" onClick={toggleSiteBlockerException}>Выключить на сайте</button>
            <button type="button" className="remove-btn" onClick={() => setBlockerPanelOpen(false)}>Close</button>
          </div>
          <ul className="list">
            {blockedRequests.slice(0, 15).map((entry) => (
              <li key={`${entry.timestamp}-${entry.url}`}>
                <div className="meta">{entry.reason}</div>
                <div className="meta">{entry.url}</div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {findPanelOpen && (
        <div className="find-panel" role="dialog" aria-label="Find in page">
          <form onSubmit={onFindSubmit} className="find-panel-form">
            <input
              ref={findInputRef}
              value={findQuery}
              onChange={(event) => {
                const next = event.target.value;
                setFindQuery(next);
                void window.electronAPI.findInPage({ query: next, findNext: false, forward: true }).catch((error: unknown) => {
                  logError('renderer', 'Failed to update find query', error);
                });
              }}
              onKeyDown={onFindKeyDown}
              placeholder="Find in page"
              aria-label="Find in page input"
            />
            <span className="find-counter">{findResult.matches === 0 ? '0/0' : `${findResult.activeMatchOrdinal}/${findResult.matches}`}</span>
            <button type="button" className="remove-btn" onClick={findPrev}>Prev</button>
            <button type="button" className="remove-btn" onClick={findNext}>Next</button>
            <button type="button" className="remove-btn" onClick={closeFindPanel}>Close</button>
          </form>
        </div>
      )}

      {readerArticle && (
        <div className="permission-overlay" role="dialog" aria-modal="true">
          <div className="permission-modal" style={{ maxWidth: '800px', maxHeight: '80vh', overflow: 'auto' }}>
            <div className="section-head">
              <h3>{readerArticle.title}</h3>
              <button type="button" className="remove-btn" onClick={closeReaderMode}>Вернуться</button>
            </div>
            <div className="meta">Источник: {readerSourceUrl}</div>
            <article>
              {readerArticle.paragraphs.map((paragraph, index) => (
                <p key={`${index}-${paragraph.slice(0, 12)}`} style={{ lineHeight: 1.7, margin: '0 0 12px 0' }}>{paragraph}</p>
              ))}
            </article>
          </div>
        </div>
      )}

      <div className="content-layout">
        <aside className="internal-links">
          <button type="button" title={t(locale, 'nav.newTab')} onClick={() => openFromEntry(toInternalPageUrl('newtab'))}>
            ⌂
          </button>
          <button type="button" title={t(locale, 'nav.settings')} onClick={() => openFromEntry(toInternalPageUrl('settings'))}>
            ⚙
          </button>
          <button type="button" title={t(locale, 'nav.history')} onClick={() => openFromEntry(toInternalPageUrl('history'))}>
            ⟳
          </button>
          <button type="button" title={t(locale, 'nav.bookmarks')} onClick={() => openFromEntry(toInternalPageUrl('bookmarks'))}>
            ★
          </button>
          <button type="button" title={t(locale, 'nav.downloads')} onClick={() => openFromEntry(toInternalPageUrl('downloads'))}>
            ↓
          </button>
          <button type="button" title="Passwords" onClick={() => openFromEntry(toInternalPageUrl('passwords'))}>
            🔐
          </button>
          <button type="button" title="Extensions" onClick={() => openFromEntry(toInternalPageUrl('extensions'))}>
            ⧉
          </button>
          <button type="button" title="Sync" onClick={() => openFromEntry(toInternalPageUrl('sync'))}>
            ⇅
          </button>
          <button type="button" title="Performance" onClick={() => openFromEntry(toInternalPageUrl('performance'))}>
            ◔
          </button>
          <button type="button" title="Diagnostics" onClick={() => openFromEntry(toInternalPageUrl('diagnostics'))}>
            🧪
          </button>
        </aside>

        {isNewTabPage && (
          <section className="newtab-hero" aria-label="new tab dashboard">
            <div className="newtab-time">{heroTime}</div>
            <div className="newtab-date">{heroDate}</div>
            <form className="newtab-search-capsule" onSubmit={submitNavigation}>
              <span>🔎</span>
              <input
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder={locale === 'ru' ? 'Поиск в интернете…' : 'Search the web…'}
              />
              <span>🎙</span>
            </form>
            <div className="newtab-tiles">
              {topSites.slice(0, 7).map((site) => (
                <button type="button" key={site.origin} className="newtab-tile" onClick={() => openFromEntry(site.origin)}>
                  <span className="newtab-tile-icon">🌐</span>
                  <span>{site.title}</span>
                </button>
              ))}
              <button type="button" className="newtab-tile" onClick={() => openFromEntry(toInternalPageUrl('bookmarks'))}>
                <span className="newtab-tile-icon">＋</span>
                <span>Add</span>
              </button>
            </div>
            <div className="newtab-widgets">
              <div className="newtab-widget weather">☁ 17°C</div>
              <div className="newtab-widget">📚 {bookmarks.length} bookmarks</div>
              <div className="newtab-widget">🕘 {history.length} history</div>
              <div className="newtab-widget">⬇ {downloads.length} downloads</div>
            </div>
          </section>
        )}

        {sidebarOpen && (
          <aside className="sidebar">
            <section>
              <h3>{t(locale, 'pages.bookmarks')}</h3>
              <ul className="list">
                {bookmarks.map((bookmark) => (
                  <li key={bookmark.url}>
                    <button type="button" className="list-link" onClick={() => openFromEntry(bookmark.url)}>
                      {bookmark.title || bookmark.url}
                    </button>
                    <button type="button" className="remove-btn" onClick={() => removeBookmark(bookmark.url)}>
                      удалить
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <div className="section-head">
                <h3>{t(locale, 'pages.history')}</h3>
                <button type="button" className="remove-btn" onClick={clearHistory}>
                  {t(locale, 'actions.clear')}
                </button>
              </div>
              <ul className="list">
                {history.map((entry) => (
                  <li key={`${entry.timestamp}-${entry.url}`}>
                    <button type="button" className="list-link" onClick={() => openFromEntry(entry.url)}>
                      {entry.title || entry.url}
                    </button>
                    <div className="meta">{new Date(entry.timestamp).toLocaleString(localeTag)}</div>
                  </li>
                ))}
              </ul>
            </section>

            {isNewTabPage && settings?.privacy.showTopSites && (
              <section>
                <div className="section-head">
                  <h3>{t(locale, 'pages.newTabTopSites')}</h3>
                </div>
                <ul className="list">
                  {topSites.map((site) => (
                    <li key={site.origin}>
                      <button type="button" className="list-link" onClick={() => openFromEntry(site.origin)}>
                        {site.title}
                      </button>
                      <div className="meta">{site.origin} · visits: {site.score}</div>
                      <button type="button" className="remove-btn" onClick={() => toggleTopSitePin(site.origin)}>
                        {site.pinned ? t(locale, 'actions.unpin') : t(locale, 'actions.pin')}
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="download-actions">
                  <button type="button" className="remove-btn" onClick={() => openFromEntry(toInternalPageUrl('downloads'))}>Downloads</button>
                  <button type="button" className="remove-btn" onClick={() => openFromEntry(toInternalPageUrl('history'))}>History</button>
                  <button type="button" className="remove-btn" onClick={() => openFromEntry(toInternalPageUrl('bookmarks'))}>Bookmarks</button>
                  <button type="button" className="remove-btn" onClick={() => openFromEntry(toInternalPageUrl('settings'))}>Settings</button>
                </div>
              </section>
            )}

            {isDownloadsPage && (
              <section>
                <div className="section-head">
                  <h3>{t(locale, 'pages.downloads')}</h3>
                  <button type="button" className="remove-btn" onClick={chooseDownloadDirectory}>
                    {t(locale, 'actions.folder')}
                  </button>
                </div>
                <div className="meta">Папка: {downloadDirectory || 'не выбрана'}</div>
                <ul className="list">
                  {downloads.map((entry) => (
                    <li key={entry.id}>
                      <div>{entry.fileName}</div>
                      <div className="meta">
                        {entry.receivedBytes} / {entry.totalBytes > 0 ? entry.totalBytes : 'unknown'} bytes · {entry.status}
                      </div>
                      <div className="meta">Speed: {entry.speedBytesPerSec} B/s</div>
                      <div className="download-actions">
                        <button type="button" className="remove-btn" onClick={() => pauseDownload(entry.id)}>{t(locale, 'actions.pause')}</button>
                        <button type="button" className="remove-btn" onClick={() => resumeDownload(entry.id)}>{t(locale, 'actions.resume')}</button>
                        <button type="button" className="remove-btn" onClick={() => cancelDownload(entry.id)}>{t(locale, 'actions.cancel')}</button>
                        <button type="button" className="remove-btn" onClick={() => showDownloadInFolder(entry.id)}>{t(locale, 'actions.show')}</button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {isPerformancePage && (
              <section>
                <h3>Performance panel</h3>
                <div className="meta">Tabs: {performanceSnapshot.tabsCount}</div>
                <div className="meta">Active load time: {performanceSnapshot.activePageLoadMs ?? 'n/a'} ms</div>
                <ul className="list">
                  {performanceSnapshot.processes.map((proc) => (
                    <li key={`${proc.type}-${proc.pid}`}>
                      <div>{proc.type} (pid {proc.pid})</div>
                      <div className="meta">Memory: {proc.memoryMb ?? 'n/a'} MB</div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {isDiagnosticsPage && settings?.developerMode && (
              <section>
                <h3>Diagnostics</h3>
                <div className="meta">Electron: {diagnostics?.versions.electron ?? 'n/a'}</div>
                <div className="meta">Chromium: {diagnostics?.versions.chromium ?? 'n/a'}</div>
                <div className="meta">Node: {diagnostics?.versions.node ?? 'n/a'}</div>
                <div className="meta">Active profile: {diagnostics?.activeProfileId ?? 'n/a'}</div>
                <div className="meta">Partitions: {(diagnostics?.partitions ?? []).join(', ') || 'n/a'}</div>
                <h4>Recent errors</h4>
                <ul className="list">
                  {(diagnostics?.recentErrors ?? []).map((entry, index) => (
                    <li key={`${entry.timestamp}-${index}`}>
                      <div>{entry.scope}: {entry.message}</div>
                      <div className="meta">{entry.timestamp}</div>
                    </li>
                  ))}
                </ul>
                <button type="button" className="remove-btn" onClick={exportDiagnostics}>Export diagnostics</button>
              </section>
            )}

            {isSyncPage && (
              <section>
                <h3>Sync backup (offline encrypted)</h3>
                <label className="setting-row checkbox">
                  <input
                    type="checkbox"
                    checked={syncIncludeHistory}
                    onChange={(event) => setSyncIncludeHistory(event.target.checked)}
                  />
                  Include history (optional)
                </label>
                <label className="setting-row">
                  Conflict strategy
                  <select value={syncStrategy} onChange={(event) => setSyncStrategy(event.target.value as 'merge' | 'replace')}>
                    <option value="merge">Merge (safe default)</option>
                    <option value="replace">Replace</option>
                  </select>
                </label>
                <div className="download-actions">
                  <button type="button" className="remove-btn" onClick={exportSyncBackup}>Export backup</button>
                  <button type="button" className="remove-btn" onClick={importSyncBackup}>Import backup</button>
                </div>
                <div className="meta">Пароли не экспортируются. Cookies/cache/session не включаются.</div>
              </section>
            )}

            {isExtensionsPage && (
              <section>
                <h3>Extensions (Developer mode)</h3>
                <label className="setting-row checkbox">
                  <input
                    type="checkbox"
                    checked={extensionsState.developerModeEnabled}
                    onChange={(event) => setExtensionsDeveloperMode(event.target.checked)}
                  />
                  Developer mode
                </label>
                <div className="meta">Расширения выключены по умолчанию. Устанавливайте только локальные unpacked папки.</div>
                <button
                  type="button"
                  className="remove-btn"
                  onClick={loadUnpackedExtension}
                  disabled={!extensionsState.developerModeEnabled}
                >
                  Load unpacked
                </button>
                <ul className="list">
                  {extensionsState.items.map((entry) => (
                    <li key={entry.id}>
                      <div>{entry.name} v{entry.version}</div>
                      <div className="meta">{entry.path}</div>
                      <div className="download-actions">
                        <button type="button" className="remove-btn" onClick={() => toggleExtensionEnabled(entry.id)}>
                          {entry.enabled ? 'Disable' : 'Enable'}
                        </button>
                        <button type="button" className="remove-btn" onClick={() => removeExtension(entry.id)}>Remove</button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {isPasswordsPage && (
              <section>
                <h3>Сохранённые пароли</h3>
                <ul className="list">
                  {passwords.map((entry) => (
                    <li key={entry.id}>
                      <div>{entry.origin}</div>
                      <div className="meta">{entry.username || '—'}</div>
                      <div className="download-actions">
                        <button type="button" className="remove-btn" onClick={() => fillPassword(entry.id)}>Fill</button>
                        <button type="button" className="remove-btn" onClick={() => revealPassword(entry.id)}>Reveal</button>
                        <button type="button" className="remove-btn" onClick={() => copyPassword(entry.id)}>Copy</button>
                        <button type="button" className="remove-btn" onClick={() => deletePassword(entry.id)}>Delete</button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {isSettingsPage && settings && (
              <section>
                <h3>Настройки</h3>
                <label className="setting-row">
                  Search engine
                  <select value={settings.defaultSearchEngine} disabled>
                    <option value="google">Google</option>
                  </select>
                </label>

                <label className="setting-row">
                  Startup
                  <select
                    value={settings.startupMode}
                    onChange={(event) =>
                      updateSettings({
                        startupMode: event.target.value as BrowserSettings['startupMode']
                      })
                    }
                  >
                    <option value="newtab">Open app://newtab · {t(locale, 'nav.newTab')}</option>
                    <option value="restore_session">Restore session</option>
                  </select>
                </label>

                <label className="setting-row checkbox">
                  <input
                    type="checkbox"
                    checked={settings.privacy.blockThirdPartyCookies}
                    onChange={(event) =>
                      updateSettings({
                        privacy: {
                          ...settings.privacy,
                          blockThirdPartyCookies: event.target.checked
                        }
                      })
                    }
                  />
                  Block third-party cookies
                </label>

                <label className="setting-row checkbox">
                  <input
                    type="checkbox"
                    checked={settings.privacy.crashReportingEnabled}
                    onChange={(event) =>
                      updateSettings({
                        privacy: {
                          ...settings.privacy,
                          crashReportingEnabled: event.target.checked
                        }
                      })
                    }
                  />
                  Отправлять отчёты о сбоях (opt-in)
                </label>

                <label className="setting-row checkbox">
                  <input
                    type="checkbox"
                    checked={settings.privacy.doNotTrack}
                    onChange={(event) =>
                      updateSettings({
                        privacy: {
                          ...settings.privacy,
                          doNotTrack: event.target.checked
                        }
                      })
                    }
                  />
                  Send Do Not Track
                </label>

                <label className="setting-row checkbox">
                  <input
                    type="checkbox"
                    checked={settings.privacy.showTopSites}
                    onChange={(event) =>
                      updateSettings({
                        privacy: {
                          ...settings.privacy,
                          showTopSites: event.target.checked
                        }
                      })
                    }
                  />
                  {t(locale, 'actions.show')} top sites on New Tab
                </label>

                <label className="setting-row checkbox">
                  <input
                    type="checkbox"
                    checked={settings.privacy.contentBlockingEnabled}
                    onChange={(event) =>
                      updateSettings({
                        privacy: {
                          ...settings.privacy,
                          contentBlockingEnabled: event.target.checked
                        }
                      })
                    }
                  />
                  Ad / Tracker blocking
                </label>

                <label className="setting-row checkbox">
                  <input
                    type="checkbox"
                    checked={settings.privacy.blockThirdPartyResources}
                    onChange={(event) =>
                      updateSettings({
                        privacy: {
                          ...settings.privacy,
                          blockThirdPartyResources: event.target.checked
                        }
                      })
                    }
                  />
                  Block third-party scripts/images
                </label>

                <div className="setting-row">
                  <div>Пользовательские правила: {settings.privacy.contentBlockerUserRules.length}</div>
                  <button type="button" className="remove-btn" onClick={importBlockList}>
                    Импорт списка
                  </button>
                </div>

                <label className="setting-row checkbox">
                  <input
                    type="checkbox"
                    checked={settings.passwords.autoFillOnPageLoad}
                    onChange={(event) =>
                      updateSettings({
                        passwords: {
                          autoFillOnPageLoad: event.target.checked
                        }
                      })
                    }
                  />
                  Autofill passwords on load
                </label>

                <label className="setting-row">
                  Translate target language
                  <input
                    type="text"
                    value={settings.translate.defaultTargetLanguage}
                    onChange={(event) =>
                      updateSettings({
                        translate: {
                          ...settings.translate,
                          defaultTargetLanguage: event.target.value
                        }
                      })
                    }
                  />
                </label>

                <label className="setting-row">
                  Interface language
                  <select
                    value={settings.locale}
                    onChange={(event) =>
                      updateSettings({
                        locale: event.target.value === 'ru' ? 'ru' : 'en'
                      })
                    }
                  >
                    <option value="en">English</option>
                    <option value="ru">Русский</option>
                  </select>
                </label>

                <label className="setting-row checkbox">
                  <input
                    type="checkbox"
                    checked={settings.translate.openInNewTab}
                    onChange={(event) =>
                      updateSettings({
                        translate: {
                          ...settings.translate,
                          openInNewTab: event.target.checked
                        }
                      })
                    }
                  />
                  Open translation in new tab
                </label>

                <label className="setting-row checkbox">
                  <input
                    type="checkbox"
                    checked={settings.developerMode}
                    onChange={(event) =>
                      updateSettings({
                        developerMode: event.target.checked
                      })
                    }
                  />
                  Developer mode (show Inspect element in context menu)
                </label>

                <label className="setting-row">
                  Spellchecker languages
                  <select
                    multiple
                    value={settings.spellcheck.languages}
                    onChange={(event) => {
                      const selected = Array.from(event.target.selectedOptions).map((option) => option.value);
                      updateSettings({
                        spellcheck: {
                          languages: selected
                        }
                      });
                    }}
                  >
                    {spellcheckLanguageOptions.map((language) => (
                      <option key={language} value={language}>
                        {language}
                      </option>
                    ))}
                  </select>
                </label>

                <section className="settings-panel">
                  <h3>Parental control</h3>
                  <label className="setting-row">
                    Mode
                    <select
                      value={settings.parentalControl.mode}
                      onChange={(event) =>
                        updateSettings({
                          parentalControl: {
                            ...settings.parentalControl,
                            mode: event.target.value as 'off' | 'blocklist' | 'allowlist'
                          }
                        })
                      }
                    >
                      <option value="off">OFF</option>
                      <option value="blocklist">Blocklist</option>
                      <option value="allowlist">Allowlist</option>
                    </select>
                  </label>

                  <label className="setting-row">
                    Domains / patterns (one per line)
                    <textarea
                      value={settings.parentalControl.rules.join('\n')}
                      onChange={(event) =>
                        updateSettings({
                          parentalControl: {
                            ...settings.parentalControl,
                            rules: event.target.value.split('\n')
                          }
                        })
                      }
                      rows={6}
                    />
                  </label>

                  <label className="setting-row">
                    Site exceptions (allow)
                    <textarea
                      value={settings.parentalControl.exceptions.join('\n')}
                      onChange={(event) =>
                        updateSettings({
                          parentalControl: {
                            ...settings.parentalControl,
                            exceptions: event.target.value.split('\n')
                          }
                        })
                      }
                      rows={4}
                    />
                  </label>

                  <div className="setting-row">
                    <button type="button" className="remove-btn" onClick={allowParentalControlForActiveSite}>
                      Разрешить на текущем сайте
                    </button>
                  </div>
                </section>

                <label className="setting-row">
                  Default zoom (%)
                  <input
                    type="number"
                    min={25}
                    max={300}
                    value={settings.appearance.defaultZoomPercent}
                    onChange={(event) =>
                      updateSettings({
                        appearance: {
                          defaultZoomPercent: Number(event.target.value)
                        }
                      })
                    }
                  />
                </label>

                <div className="setting-row">
                  <button type="button" className="remove-btn" onClick={exportLogs}>Export logs</button>
                </div>

                <div className="setting-row">
                  <div>Обновления: {updateStatus.message || updateStatus.state}</div>
                  <div className="download-actions">
                    <button type="button" className="remove-btn" onClick={checkForUpdates}>
                      Проверить обновления
                    </button>
                    <button
                      type="button"
                      className="remove-btn"
                      onClick={restartForUpdate}
                      disabled={updateStatus.state !== 'downloaded'}
                    >
                      Перезапустить для установки
                    </button>
                  </div>
                </div>
              </section>
            )}
          </aside>
        )}
      </div>
      {passwordPrompt && (
        <div className="permission-overlay" role="dialog" aria-modal="true">
          <div className="permission-modal">
            <h3>Сохранить пароль?</h3>
            <p>
              Сайт <strong>{passwordPrompt.origin}</strong> предлагает сохранить логин <strong>{passwordPrompt.username || 'без имени'}</strong>.
            </p>
            <input ref={passwordInputRef} type="password" placeholder="Введите пароль для сохранения" autoComplete="new-password" />
            <div className="download-actions">
              <button type="button" className="remove-btn" onClick={savePromptedPassword}>Сохранить</button>
              <button type="button" className="remove-btn" onClick={dismissPasswordPrompt}>Не сейчас</button>
            </div>
          </div>
        </div>
      )}
      {pendingPermission && (
        <div className="permission-overlay" role="dialog" aria-modal="true">
          <div className="permission-modal">
            <h3>Запрос разрешения</h3>
            <p>
              Сайт <strong>{pendingPermission.domain}</strong> запрашивает доступ к: <strong>{pendingPermission.permission}</strong>.
            </p>
            <div className="download-actions">
              <button type="button" className="remove-btn" onClick={() => respondPermission('allow_once')}>
                Разрешить один раз
              </button>
              <button type="button" className="remove-btn" onClick={() => respondPermission('deny_always')}>
                Всегда запрещать
              </button>
            </div>
          </div>
        </div>
      )}
      {toastMessage && <div className="app-toast">{toastMessage}</div>}
    </div>
  );
};

export default App;
