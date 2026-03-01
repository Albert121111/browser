export type SearchEngine = 'google';
export type StartupMode = 'newtab' | 'restore_session';
export type PermissionPolicy = 'prompt' | 'deny';
export type PermissionKey = 'camera' | 'microphone' | 'geolocation';

export type SitePermissionRule = {
  camera: PermissionPolicy;
  microphone: PermissionPolicy;
  geolocation: PermissionPolicy;
};

export type BrowserSettings = {
  version: 8;
  defaultSearchEngine: SearchEngine;
  startupMode: StartupMode;
  privacy: {
    blockThirdPartyCookies: boolean;
    doNotTrack: boolean;
    crashReportingEnabled: boolean;
    contentBlockingEnabled: boolean;
    blockThirdPartyResources: boolean;
    contentBlockerUserRules: string[];
    contentBlockerSiteExceptions: string[];
    sitePermissions: Record<string, SitePermissionRule>;
    showTopSites: boolean;
    pinnedTopSiteOrigins: string[];
  };
  appearance: {
    defaultZoomPercent: number;
  };
  passwords: {
    autoFillOnPageLoad: boolean;
  };
  translate: {
    defaultTargetLanguage: string;
    openInNewTab: boolean;
  };
  developerMode: boolean;
  spellcheck: {
    languages: string[];
  };
  parentalControl: {
    mode: 'off' | 'blocklist' | 'allowlist';
    rules: string[];
    exceptions: string[];
  };
  locale: 'en' | 'ru';
};

const DEFAULT_SITE_PERMISSION_RULE: SitePermissionRule = {
  camera: 'prompt',
  microphone: 'prompt',
  geolocation: 'prompt'
};

export const DEFAULT_SETTINGS: BrowserSettings = {
  version: 8,
  defaultSearchEngine: 'google',
  startupMode: 'newtab',
  privacy: {
    blockThirdPartyCookies: false,
    doNotTrack: false,
    crashReportingEnabled: false,
    contentBlockingEnabled: true,
    blockThirdPartyResources: false,
    contentBlockerUserRules: [],
    contentBlockerSiteExceptions: [],
    sitePermissions: {},
    showTopSites: true,
    pinnedTopSiteOrigins: []
  },
  appearance: {
    defaultZoomPercent: 100
  },
  passwords: {
    autoFillOnPageLoad: false
  },
  translate: {
    defaultTargetLanguage: 'ru',
    openInNewTab: true
  },
  developerMode: false,
  spellcheck: {
    languages: ['ru-RU', 'en-US']
  },
  parentalControl: {
    mode: 'off',
    rules: [],
    exceptions: []
  },
  locale: 'en'
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

export const sanitizeZoomPercent = (value: number): number => {
  if (!Number.isFinite(value)) {
    return DEFAULT_SETTINGS.appearance.defaultZoomPercent;
  }

  return Math.min(300, Math.max(25, Math.round(value)));
};

const isPermissionPolicy = (value: unknown): value is PermissionPolicy => value === 'prompt' || value === 'deny';

const isSitePermissionRule = (value: unknown): value is SitePermissionRule => {
  if (!isObject(value)) {
    return false;
  }

  return (
    isPermissionPolicy(value.camera) &&
    isPermissionPolicy(value.microphone) &&
    isPermissionPolicy(value.geolocation)
  );
};

const sanitizeSitePermissions = (value: unknown): Record<string, SitePermissionRule> => {
  if (!isObject(value)) {
    return {};
  }

  const next: Record<string, SitePermissionRule> = {};
  for (const [domain, candidate] of Object.entries(value)) {
    if (typeof domain !== 'string' || domain.trim().length === 0) {
      continue;
    }

    if (isSitePermissionRule(candidate)) {
      next[domain.toLowerCase()] = candidate;
      continue;
    }

    if (isObject(candidate)) {
      next[domain.toLowerCase()] = {
        camera: isPermissionPolicy(candidate.camera) ? candidate.camera : DEFAULT_SITE_PERMISSION_RULE.camera,
        microphone: isPermissionPolicy(candidate.microphone) ? candidate.microphone : DEFAULT_SITE_PERMISSION_RULE.microphone,
        geolocation: isPermissionPolicy(candidate.geolocation) ? candidate.geolocation : DEFAULT_SITE_PERMISSION_RULE.geolocation
      };
    }
  }

  return next;
};

export const isBrowserSettings = (value: unknown): value is BrowserSettings => {
  if (!isObject(value)) {
    return false;
  }

  if (value.version !== 8) {
    return false;
  }

  if (value.defaultSearchEngine !== 'google') {
    return false;
  }

  if (value.startupMode !== 'newtab' && value.startupMode !== 'restore_session') {
    return false;
  }

  if (!isObject(value.privacy) || !isObject(value.appearance) || !isObject(value.passwords) || !isObject(value.translate) || !isObject(value.spellcheck) || !isObject(value.parentalControl)) {
    return false;
  }

  return (
    typeof value.privacy.blockThirdPartyCookies === 'boolean' &&
    typeof value.privacy.doNotTrack === 'boolean' &&
    typeof value.privacy.crashReportingEnabled === 'boolean' &&
    typeof value.privacy.contentBlockingEnabled === 'boolean' &&
    typeof value.privacy.blockThirdPartyResources === 'boolean' &&
    typeof value.privacy.showTopSites === 'boolean' &&
    Array.isArray(value.privacy.contentBlockerUserRules) &&
    Array.isArray(value.privacy.contentBlockerSiteExceptions) &&
    isObject(value.privacy.sitePermissions) &&
    typeof value.appearance.defaultZoomPercent === 'number' &&
    typeof value.passwords.autoFillOnPageLoad === 'boolean' &&
    typeof value.translate.defaultTargetLanguage === 'string' &&
    typeof value.translate.openInNewTab === 'boolean' &&
    typeof value.developerMode === 'boolean' &&
    Array.isArray(value.spellcheck.languages) &&
    (value.parentalControl.mode === 'off' || value.parentalControl.mode === 'blocklist' || value.parentalControl.mode === 'allowlist') &&
    Array.isArray(value.parentalControl.rules) &&
    Array.isArray(value.parentalControl.exceptions) &&
    (value.locale === 'en' || value.locale === 'ru')
  );
};

export const mergeSettings = (incoming: Partial<BrowserSettings>): BrowserSettings => {
  const merged: BrowserSettings = {
    ...DEFAULT_SETTINGS,
    ...incoming,
    privacy: {
      ...DEFAULT_SETTINGS.privacy,
      ...(incoming.privacy ?? {}),
      contentBlockerUserRules: Array.isArray(incoming.privacy?.contentBlockerUserRules)
        ? incoming.privacy.contentBlockerUserRules.filter((line): line is string => typeof line === 'string').slice(0, 5000)
        : DEFAULT_SETTINGS.privacy.contentBlockerUserRules,
      contentBlockerSiteExceptions: Array.isArray(incoming.privacy?.contentBlockerSiteExceptions)
        ? incoming.privacy.contentBlockerSiteExceptions.filter((line): line is string => typeof line === 'string').slice(0, 500)
        : DEFAULT_SETTINGS.privacy.contentBlockerSiteExceptions,
      pinnedTopSiteOrigins: Array.isArray(incoming.privacy?.pinnedTopSiteOrigins)
        ? incoming.privacy.pinnedTopSiteOrigins.filter((line): line is string => typeof line === 'string').slice(0, 200)
        : DEFAULT_SETTINGS.privacy.pinnedTopSiteOrigins,
      showTopSites: typeof incoming.privacy?.showTopSites === 'boolean' ? incoming.privacy.showTopSites : DEFAULT_SETTINGS.privacy.showTopSites,
      sitePermissions: sanitizeSitePermissions(incoming.privacy?.sitePermissions)
    },
    appearance: {
      ...DEFAULT_SETTINGS.appearance,
      ...(incoming.appearance ?? {})
    },
    passwords: {
      ...DEFAULT_SETTINGS.passwords,
      ...(incoming.passwords ?? {})
    },
    translate: {
      ...DEFAULT_SETTINGS.translate,
      ...(incoming.translate ?? {})
    },
    developerMode: typeof incoming.developerMode === 'boolean' ? incoming.developerMode : DEFAULT_SETTINGS.developerMode,
    spellcheck: {
      ...DEFAULT_SETTINGS.spellcheck,
      ...(incoming.spellcheck ?? {}),
      languages: Array.isArray(incoming.spellcheck?.languages)
        ? incoming.spellcheck.languages.filter((line): line is string => typeof line === 'string').map((line) => line.trim()).filter((line) => line.length > 0).slice(0, 8)
        : DEFAULT_SETTINGS.spellcheck.languages
    },
    parentalControl: {
      ...DEFAULT_SETTINGS.parentalControl,
      ...(incoming.parentalControl ?? {}),
      mode: incoming.parentalControl?.mode === 'blocklist' || incoming.parentalControl?.mode === 'allowlist' ? incoming.parentalControl.mode : DEFAULT_SETTINGS.parentalControl.mode,
      rules: Array.isArray(incoming.parentalControl?.rules)
        ? incoming.parentalControl.rules.filter((line): line is string => typeof line === 'string').map((line) => line.trim()).filter((line) => line.length > 0).slice(0, 2000)
        : DEFAULT_SETTINGS.parentalControl.rules,
      exceptions: Array.isArray(incoming.parentalControl?.exceptions)
        ? incoming.parentalControl.exceptions.filter((line): line is string => typeof line === 'string').map((line) => line.trim()).filter((line) => line.length > 0).slice(0, 2000)
        : DEFAULT_SETTINGS.parentalControl.exceptions
    },
    version: 8,
    defaultSearchEngine: 'google'
  };

  merged.appearance.defaultZoomPercent = sanitizeZoomPercent(merged.appearance.defaultZoomPercent);

  if (merged.startupMode !== 'newtab' && merged.startupMode !== 'restore_session') {
    merged.startupMode = DEFAULT_SETTINGS.startupMode;
  }

  if (typeof merged.passwords.autoFillOnPageLoad !== 'boolean') {
    merged.passwords.autoFillOnPageLoad = DEFAULT_SETTINGS.passwords.autoFillOnPageLoad;
  }

  if (typeof merged.translate.defaultTargetLanguage !== 'string' || merged.translate.defaultTargetLanguage.trim().length === 0) {
    merged.translate.defaultTargetLanguage = DEFAULT_SETTINGS.translate.defaultTargetLanguage;
  } else {
    merged.translate.defaultTargetLanguage = merged.translate.defaultTargetLanguage.trim().slice(0, 16).toLowerCase();
  }

  if (typeof merged.translate.openInNewTab !== 'boolean') {
    merged.translate.openInNewTab = DEFAULT_SETTINGS.translate.openInNewTab;
  }


  if (merged.locale !== 'en' && merged.locale !== 'ru') {
    merged.locale = DEFAULT_SETTINGS.locale;
  }

  if (merged.parentalControl.mode !== 'off' && merged.parentalControl.mode !== 'blocklist' && merged.parentalControl.mode !== 'allowlist') {
    merged.parentalControl.mode = DEFAULT_SETTINGS.parentalControl.mode;
  }

  if (!Array.isArray(merged.parentalControl.rules)) {
    merged.parentalControl.rules = [...DEFAULT_SETTINGS.parentalControl.rules];
  }

  if (!Array.isArray(merged.parentalControl.exceptions)) {
    merged.parentalControl.exceptions = [...DEFAULT_SETTINGS.parentalControl.exceptions];
  }

  if (!Array.isArray(merged.spellcheck.languages) || merged.spellcheck.languages.length === 0) {
    merged.spellcheck.languages = [...DEFAULT_SETTINGS.spellcheck.languages];
  } else {
    merged.spellcheck.languages = merged.spellcheck.languages
      .filter((line): line is string => typeof line === 'string')
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .slice(0, 8);
    if (merged.spellcheck.languages.length === 0) {
      merged.spellcheck.languages = [...DEFAULT_SETTINGS.spellcheck.languages];
    }
  }

  return merged;
};
