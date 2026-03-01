import { validateAllowedNavigationTarget } from './url-utils.js';

export type TranslateConfig = {
  sourceLang: 'auto';
  targetLang: string;
};

const GOOGLE_TRANSLATE_BASE = 'https://translate.google.com/';
const MAX_TRANSLATE_URL_LENGTH = 2000;

export const isValidTranslateTargetUrl = (rawUrl: string): boolean => {
  const target = validateAllowedNavigationTarget(rawUrl);
  return target?.type === 'web';
};

export const buildGoogleTranslateUrl = (rawUrl: string, config: TranslateConfig): string | null => {
  if (!isValidTranslateTargetUrl(rawUrl)) {
    return null;
  }

  const url = new URL(GOOGLE_TRANSLATE_BASE);
  url.searchParams.set('sl', config.sourceLang);
  url.searchParams.set('tl', config.targetLang || 'ru');
  url.searchParams.set('u', rawUrl);

  const asString = url.toString();
  if (asString.length > MAX_TRANSLATE_URL_LENGTH) {
    return null;
  }

  return asString;
};
