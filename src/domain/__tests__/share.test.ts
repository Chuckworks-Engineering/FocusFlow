import { describe, expect, it } from 'vitest';
import { linkLabel, MAX_TITLE, sharedTextToAction } from '../share';

describe('shared text → Inbox action', () => {
  it('text with a link: the text is the title, the link goes in the note', () => {
    expect(sharedTextToAction(['Great article on GTD https://example.com/gtd?ref=x'])).toEqual({
      title: 'Great article on GTD',
      note: 'https://example.com/gtd?ref=x',
    });
  });

  it('a bare link: a readable title, the full link in the note', () => {
    expect(sharedTextToAction(['https://www.example.com/news/2026/big-story/'])).toEqual({
      title: 'example.com/news/2026/big-story',
      note: 'https://www.example.com/news/2026/big-story/',
    });
  });

  it('several lines: first line is the title, the rest is the note; links last and deduplicated', () => {
    expect(sharedTextToAction(['Call Sam\nabout the venue\r\nhttps://a.example/x https://a.example/x', ''])).toEqual({
      title: 'Call Sam',
      note: 'about the venue\nhttps://a.example/x',
    });
  });

  it('keeps hashtags and other text as written (no Quick Entry parsing)', () => {
    expect(sharedTextToAction(['Try this #recipe @home !'])).toEqual({ title: 'Try this #recipe @home !', note: '' });
  });

  it('long text: the title is clipped and the full line is kept in the note', () => {
    const long = 'word '.repeat(60).trim();
    const r = sharedTextToAction([long]);
    expect(r.title.length).toBe(MAX_TITLE);
    expect(r.title.endsWith('…')).toBe(true);
    expect(r.note).toBe(long);
  });

  it('trailing punctuation is not part of a link; empty input gives nothing', () => {
    expect(sharedTextToAction(['See (https://x.example/a).'])).toEqual({ title: 'See.', note: 'https://x.example/a' });
    expect(sharedTextToAction(['  ', ''])).toEqual({ title: '', note: '' });
    expect(linkLabel('not a url')).toBe('not a url');
  });
});
