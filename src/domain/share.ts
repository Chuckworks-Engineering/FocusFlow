/**
 * Turns text shared from another app (Android share sheet) into an Inbox
 * action: a short title and a note that keeps everything else.
 *
 *   "Great article https://example.com/x"  → title "Great article", note the URL
 *   "https://example.com/news/2026/big-story" → title "example.com/news/2026/big-story", note the URL
 *   "Line one\nLine two"                   → title "Line one", note "Line two"
 */
const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;
export const MAX_TITLE = 120;

export interface SharedAction {
  title: string;
  note: string;
}

/** A readable label for a link: host and path, without "www." or a trailing slash. */
export function linkLabel(url: string): string {
  const m = /^https?:\/\/(?:www\.)?([^/?#]+)([^?#]*)/i.exec(url);
  if (!m) return url;
  const path = m[2].replace(/\/+$/, '');
  return `${m[1]}${path}`;
}

function clip(s: string): string {
  return s.length > MAX_TITLE ? `${s.slice(0, MAX_TITLE - 1).trimEnd()}…` : s;
}

export function sharedTextToAction(values: string[]): SharedAction {
  const text = values
    .map((v) => v.replace(/\r\n?/g, '\n').trim())
    .filter(Boolean)
    .join('\n');
  if (!text) return { title: '', note: '' };
  const trimUrl = (u: string) => u.replace(/[).,;:!?\]]+$/, '');
  const urls = [...new Set((text.match(URL_RE) ?? []).map(trimUrl))];
  // Replace each link by a marker (keeping punctuation that followed it), then tidy only around the
  // markers: empty brackets and the space before punctuation ("See (link)." → "See.").
  const MARK = '\u0000';
  const withoutUrls = text
    .replace(URL_RE, (m) => MARK + m.slice(trimUrl(m).length))
    .replace(/[([{][ \t]*\u0000[ \t]*[)\]}]/g, MARK)
    .replace(/[ \t]*\u0000[ \t]*(?=[.,;:!?])/g, '')
    .replace(/\u0000/g, ' ');
  const lines = withoutUrls
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (lines.length === 0) {
    // Only links.
    return { title: clip(linkLabel(urls[0] ?? text)), note: urls.join('\n') };
  }
  const [first, ...rest] = lines;
  const title = clip(first);
  // Keep anything the title doesn't show: the rest of the text (or the whole first line if clipped) and the links.
  const noteLines = [...(title !== first ? [first] : []), ...rest, ...urls];
  return { title, note: noteLines.join('\n') };
}
