export const messages = {
  en: {
    nav: {
      newTab: 'New Tab',
      settings: 'Settings',
      history: 'History',
      bookmarks: 'Bookmarks',
      downloads: 'Downloads'
    },
    pages: {
      bookmarks: 'Bookmarks',
      history: 'History',
      downloads: 'Downloads',
      newTabTopSites: 'Top sites',
      settings: 'Settings'
    },
    actions: {
      clear: 'Clear',
      folder: 'Folder',
      pause: 'Pause',
      resume: 'Resume',
      cancel: 'Cancel',
      show: 'Show',
      pin: 'Pin',
      unpin: 'Unpin'
    }
  },
  ru: {
    nav: {
      newTab: 'Новая вкладка',
      settings: 'Настройки',
      history: 'История',
      bookmarks: 'Закладки',
      downloads: 'Загрузки'
    },
    pages: {
      bookmarks: 'Закладки',
      history: 'История',
      downloads: 'Загрузки',
      newTabTopSites: 'Часто посещаемые',
      settings: 'Настройки'
    },
    actions: {
      clear: 'Очистить',
      folder: 'Папка',
      pause: 'Пауза',
      resume: 'Продолжить',
      cancel: 'Отмена',
      show: 'Показать',
      pin: 'Закрепить',
      unpin: 'Открепить'
    }
  }
} as const;

type MessagesSchema = typeof messages.en;

type DotPrefix<T extends string> = T extends '' ? '' : `.${T}`;
type DotNestedKeys<T> = (T extends object
  ? {
      [K in Extract<keyof T, string>]: `${K}${DotPrefix<DotNestedKeys<T[K]>>}`;
    }[Extract<keyof T, string>]
  : '') extends infer D
  ? Extract<D, string>
  : never;

export type I18nKey = DotNestedKeys<MessagesSchema>;
export type SupportedLocale = keyof typeof messages;

const lookup = (obj: unknown, key: string): string | undefined => {
  if (!obj || typeof obj !== 'object') {
    return undefined;
  }

  const parts = key.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (!current || typeof current !== 'object' || !(part in current)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }

  return typeof current === 'string' ? current : undefined;
};

export const t = (locale: SupportedLocale, key: I18nKey): string => {
  return lookup(messages[locale], key) ?? lookup(messages.en, key) ?? key;
};

export const listMissingKeys = (): string[] => {
  const flatten = (obj: unknown, prefix = ''): string[] => {
    if (!obj || typeof obj !== 'object') {
      return [];
    }

    const entries = Object.entries(obj as Record<string, unknown>);
    const out: string[] = [];
    for (const [k, v] of entries) {
      const next = prefix ? `${prefix}.${k}` : k;
      if (typeof v === 'string') {
        out.push(next);
      } else {
        out.push(...flatten(v, next));
      }
    }
    return out;
  };

  const enKeys = new Set(flatten(messages.en));
  const ruKeys = new Set(flatten(messages.ru));
  return Array.from(enKeys).filter((key) => !ruKeys.has(key));
};
