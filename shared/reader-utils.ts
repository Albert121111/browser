export type ReaderArticle = {
  title: string;
  paragraphs: string[];
};

export const cleanText = (input: string): string => input.replace(/\s+/g, ' ').trim();

export const normalizeReaderArticle = (value: unknown): ReaderArticle | null => {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const c = value as Partial<ReaderArticle>;
  const title = typeof c.title === 'string' ? cleanText(c.title).slice(0, 500) : '';
  const paragraphs = Array.isArray(c.paragraphs)
    ? c.paragraphs.filter((entry): entry is string => typeof entry === 'string').map((entry) => cleanText(entry)).filter(Boolean).slice(0, 200)
    : [];

  if (!title && paragraphs.length === 0) {
    return null;
  }

  return {
    title: title || 'Reader Mode',
    paragraphs
  };
};
