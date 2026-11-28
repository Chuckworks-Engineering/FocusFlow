/**
 * The small Markdown dialect used by Notes: editing helpers for the toolbar
 * (all pure: text + selection in, text + selection out) and a parser for the
 * read-only preview. Supported:
 *   # / ## / ### headings, paragraphs, - bullets, 1. numbered, - [ ] / - [x]
 *   checklists, > quotes, ``` code blocks, --- rules;
 *   **bold**, _italic_ (or *italic*), ~~strike~~, `code`, [text](url), bare URLs.
 */

export interface Edit {
  text: string;
  /** Selection start and end (end ≥ start); equal for a plain cursor. */
  start: number;
  end: number;
}

// ------------------------------------------------------------------ inline formatting

export type WrapStyle = 'bold' | 'italic' | 'strike' | 'code';
const MARKERS: Record<WrapStyle, string> = { bold: '**', italic: '_', strike: '~~', code: '`' };

/** Wraps the selection in a style's markers, or removes them if it's already wrapped. */
export function toggleWrap(e: Edit, style: WrapStyle): Edit {
  const m = MARKERS[style];
  const { text, start, end } = e;
  const before = text.slice(0, start);
  const sel = text.slice(start, end);
  const after = text.slice(end);
  // Already wrapped just outside the selection: unwrap.
  if (before.endsWith(m) && after.startsWith(m)) {
    return { text: before.slice(0, -m.length) + sel + after.slice(m.length), start: start - m.length, end: end - m.length };
  }
  // Selection includes the markers: unwrap.
  if (sel.length >= 2 * m.length && sel.startsWith(m) && sel.endsWith(m)) {
    const inner = sel.slice(m.length, -m.length);
    return { text: before + inner + after, start, end: start + inner.length };
  }
  return { text: before + m + sel + m + after, start: start + m.length, end: end + m.length };
}

/** Inserts a link: the selection becomes the link text, and the URL placeholder is selected for typing. */
export function insertLink(e: Edit): Edit {
  const { text, start, end } = e;
  const label = text.slice(start, end) || 'link';
  const url = 'https://';
  const inserted = `[${label}](${url})`;
  const urlStart = start + label.length + 3;
  return { text: text.slice(0, start) + inserted + text.slice(end), start: urlStart, end: urlStart + url.length };
}

// ------------------------------------------------------------------ line formatting

export type LineStyle = 'h1' | 'h2' | 'h3' | 'bullet' | 'numbered' | 'check' | 'quote';

const BLOCK_PREFIX = /^(\s*)(#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s?)?/;

function prefixFor(style: LineStyle, n: number): string {
  switch (style) {
    case 'h1':
      return '# ';
    case 'h2':
      return '## ';
    case 'h3':
      return '### ';
    case 'bullet':
      return '- ';
    case 'numbered':
      return `${n}. `;
    case 'check':
      return '- [ ] ';
    case 'quote':
      return '> ';
  }
}

function hasStyle(line: string, style: LineStyle): boolean {
  const p = BLOCK_PREFIX.exec(line)?.[2] ?? '';
  switch (style) {
    case 'h1':
      return /^#\s/.test(p);
    case 'h2':
      return /^##\s/.test(p);
    case 'h3':
      return /^###\s/.test(p);
    case 'bullet':
      return /^[-*+]\s/.test(p) && !/\[[ xX]\]/.test(p);
    case 'numbered':
      return /^\d+[.)]\s/.test(p);
    case 'check':
      return /\[[ xX]\]/.test(p);
    case 'quote':
      return p.startsWith('>');
  }
}

/**
 * Applies a line style to every line the selection touches (replacing any
 * other heading/list/quote prefix), or removes it if all of them already
 * have it. Numbered lists are numbered 1, 2, 3… The selection follows the text.
 */
export function toggleLineStyle(e: Edit, style: LineStyle): Edit {
  const { text, start, end } = e;
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const endNl = text.indexOf('\n', end);
  const lineEnd = endNl === -1 ? text.length : endNl;
  const lines = text.slice(lineStart, lineEnd).split('\n');
  const remove = lines.every((l) => hasStyle(l, style));
  let delta0 = 0;
  let total = 0;
  const out = lines.map((line, i) => {
    const m = BLOCK_PREFIX.exec(line)!;
    const indent = m[1];
    const old = m[2] ?? '';
    const rest = line.slice(indent.length + old.length);
    const next = remove ? indent + rest : indent + prefixFor(style, i + 1) + rest;
    const d = next.length - line.length;
    if (i === 0) delta0 = d;
    total += d;
    return next;
  });
  const replaced = out.join('\n');
  return {
    text: text.slice(0, lineStart) + replaced + text.slice(lineEnd),
    start: Math.max(lineStart, start + delta0),
    end: Math.max(lineStart, end + total),
  };
}

/** Ticks or unticks the checklist item on a given line (0-based). Other lines are unchanged. */
export function toggleChecklistLine(text: string, line: number): string {
  const lines = text.split('\n');
  const l = lines[line];
  if (l === undefined) return text;
  const m = /^(\s*[-*+]\s+\[)([ xX])(\].*)$/.exec(l);
  if (!m) return text;
  lines[line] = m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3];
  return lines.join('\n');
}

// ------------------------------------------------------------------ parsing (preview)

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'bold' | 'italic' | 'strike'; children: Inline[] }
  | { kind: 'link'; href: string; children: Inline[] };

export type Block =
  | { kind: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; inline: Inline[]; line: number }
  | { kind: 'paragraph'; inline: Inline[]; line: number }
  | { kind: 'bullet'; inline: Inline[]; depth: number; line: number }
  | { kind: 'numbered'; n: number; inline: Inline[]; depth: number; line: number }
  | { kind: 'check'; checked: boolean; inline: Inline[]; depth: number; line: number }
  | { kind: 'quote'; inline: Inline[]; line: number }
  | { kind: 'code'; text: string; line: number }
  | { kind: 'rule'; line: number };

// No lookbehind (not every JavaScript engine the app runs on is guaranteed to support it): the
// character before an italic marker is captured instead and given back as text.
const INLINE_RE =
  /`([^`\n]+)`|\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|~~(.+?)~~|(^|[^\w*])\*(?![\s*])([^*\n]+?)\*(?!\w)|(^|[^\w_])_(?![\s_])([^_\n]+?)_(?![\w_])|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/;

/** Inline formatting inside one block. Nested bold/italic/strike are supported. */
export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let rest = src;
  let guard = 0;
  while (rest && guard++ < 10_000) {
    const m = INLINE_RE.exec(rest);
    if (!m) {
      out.push({ kind: 'text', text: rest });
      break;
    }
    // The character captured before an italic marker belongs to the preceding text.
    const lead = m[6] ?? m[8] ?? '';
    if (m.index > 0 || lead) out.push({ kind: 'text', text: rest.slice(0, m.index) + lead });
    if (m[1] !== undefined) out.push({ kind: 'code', text: m[1] });
    else if (m[2] !== undefined) out.push({ kind: 'link', href: m[3], children: parseInline(m[2]) });
    else if (m[4] !== undefined) out.push({ kind: 'bold', children: parseInline(m[4]) });
    else if (m[5] !== undefined) out.push({ kind: 'strike', children: parseInline(m[5]) });
    else if (m[7] !== undefined) out.push({ kind: 'italic', children: parseInline(m[7]) });
    else if (m[9] !== undefined) out.push({ kind: 'italic', children: parseInline(m[9]) });
    else if (m[10] !== undefined) out.push({ kind: 'link', href: m[10], children: [{ kind: 'text', text: m[10] }] });
    rest = rest.slice(m.index + m[0].length);
  }
  // Merge neighbouring text runs.
  return out.filter((x) => x.kind !== 'text' || x.text).reduce<Inline[]>((acc, x) => {
    const last = acc[acc.length - 1];
    if (x.kind === 'text' && last?.kind === 'text') last.text += x.text;
    else acc.push(x);
    return acc;
  }, []);
}

/** Splits a note body into blocks. Each block records its first line, so the preview can edit it (checklists). */
export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let para: { text: string[]; line: number } | null = null;
  const flush = () => {
    if (para) blocks.push({ kind: 'paragraph', inline: parseInline(para.text.join('\n')), line: para.line });
    para = null;
  };
  const depthOf = (indent: string) => Math.min(4, Math.floor(indent.replace(/\t/g, '  ').length / 2));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m: RegExpExecArray | null;
    if (/^\s*```/.test(line)) {
      flush();
      const start = i;
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i++]);
      blocks.push({ kind: 'code', text: body.join('\n'), line: start });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) {
      flush();
      blocks.push({ kind: 'heading', level: m[1].length as 1, inline: parseInline(m[2].trim()), line: i });
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      blocks.push({ kind: 'rule', line: i });
    } else if ((m = /^(\s*)[-*+]\s+\[([ xX])\]\s?(.*)$/.exec(line))) {
      flush();
      blocks.push({ kind: 'check', checked: m[2] !== ' ', inline: parseInline(m[3]), depth: depthOf(m[1]), line: i });
    } else if ((m = /^(\s*)[-*+]\s+(.*)$/.exec(line))) {
      flush();
      blocks.push({ kind: 'bullet', inline: parseInline(m[2]), depth: depthOf(m[1]), line: i });
    } else if ((m = /^(\s*)(\d+)[.)]\s+(.*)$/.exec(line))) {
      flush();
      blocks.push({ kind: 'numbered', n: Number(m[2]), inline: parseInline(m[3]), depth: depthOf(m[1]), line: i });
    } else if ((m = /^>\s?(.*)$/.exec(line))) {
      flush();
      blocks.push({ kind: 'quote', inline: parseInline(m[1]), line: i });
    } else if (para) para.text.push(line);
    else para = { text: [line], line: i };
  }
  flush();
  return blocks;
}

/** Plain text of some inline content (for accessibility labels and previews). */
export function inlineText(xs: Inline[]): string {
  return xs.map((x) => (x.kind === 'text' || x.kind === 'code' ? x.text : inlineText(x.children))).join('');
}
