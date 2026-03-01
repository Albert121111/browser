import { describe, expect, it } from 'vitest';
import { normalizeReaderArticle } from '../shared/reader-utils';

describe('reader-utils', () => {
  it('normalizes reader payload', () => {
    const article = normalizeReaderArticle({
      title: '  Hello   world ',
      paragraphs: [' first   paragraph ', '', 'second']
    });

    expect(article).toEqual({
      title: 'Hello world',
      paragraphs: ['first paragraph', 'second']
    });
  });

  it('returns null for invalid payload', () => {
    expect(normalizeReaderArticle(null)).toBeNull();
    expect(normalizeReaderArticle({ title: ' ', paragraphs: [] })).toBeNull();
  });
});
