import { describe, expect, it } from 'vitest';
import { type Block, type Edit, inlineText, insertLink, parseInline, parseMarkdown, toggleChecklistLine, toggleLineStyle, toggleWrap } from '../markdown';

/** Writes an Edit as text with [ and ] marking the selection (| for a cursor). */
const show = (e: Edit) => (e.start === e.end ? `${e.text.slice(0, e.start)}|${e.text.slice(e.end)}` : `${e.text.slice(0, e.start)}[${e.text.slice(e.start, e.end)}]${e.text.slice(e.end)}`);
/** Parses that notation back. */
const edit = (s: string): Edit => {
  if (s.includes('|')) return { text: s.replace('|', ''), start: s.indexOf('|'), end: s.indexOf('|') };
  const a = s.indexOf('[');
  const b = s.indexOf(']') - 1;
  return { text: s.replace('[', '').replace(']', ''), start: a, end: b };
};

describe('toolbar: inline styles', () => {
  it('wraps the selection and keeps it selected; toggling again unwraps', () => {
    const once = toggleWrap(edit('say [hello] now'), 'bold');
    expect(show(once)).toBe('say **[hello]** now');
    expect(show(toggleWrap(once, 'bold'))).toBe('say [hello] now');
    // Selecting the markers too also unwraps.
    expect(show(toggleWrap(edit('say [**hello**] now'), 'bold'))).toBe('say [hello] now');
  });
  it('with no selection, inserts a pair and puts the cursor inside', () => {
    expect(show(toggleWrap(edit('a |b'), 'italic'))).toBe('a _|_b');
    expect(show(toggleWrap(edit('|'), 'code'))).toBe('`|`');
    expect(show(toggleWrap(edit('x [y]'), 'strike'))).toBe('x ~~[y]~~');
  });
  it('links: selection becomes the text and the URL is selected for typing', () => {
    expect(show(insertLink(edit('see [docs] here')))).toBe('see [docs]([https://]) here');
    expect(show(insertLink(edit('|')))).toBe('[link]([https://])');
  });
});

describe('toolbar: line styles', () => {
  it('applies to every selected line, replacing other prefixes; toggling removes', () => {
    const e = edit('# Ti[tle\n- one\ntw]o\nkeep');
    const numbered = toggleLineStyle(e, 'numbered');
    expect(numbered.text).toBe('1. Title\n2. one\n3. two\nkeep');
    expect(toggleLineStyle(numbered, 'numbered').text).toBe('Title\none\ntwo\nkeep');
  });
  it('headings, checklists, quotes on the cursor line; cursor moves with the text', () => {
    expect(show(toggleLineStyle(edit('a\nb|c\nd'), 'h2'))).toBe('a\n## b|c\nd');
    expect(show(toggleLineStyle(edit('## b|c'), 'h2'))).toBe('b|c');
    expect(show(toggleLineStyle(edit('## b|c'), 'h1'))).toBe('# b|c');
    expect(show(toggleLineStyle(edit('- milk|'), 'check'))).toBe('- [ ] milk|');
    expect(show(toggleLineStyle(edit('- [x] milk|'), 'bullet'))).toBe('- milk|');
    expect(show(toggleLineStyle(edit('  quote|'), 'quote'))).toBe('  > quote|');
    expect(show(toggleLineStyle(edit('|'), 'bullet'))).toBe('- |');
  });
  it('ticks and unticks a checklist line by number', () => {
    const t = 'intro\n- [ ] one\n  * [x] two';
    expect(toggleChecklistLine(t, 1)).toBe('intro\n- [x] one\n  * [x] two');
    expect(toggleChecklistLine(t, 2)).toBe('intro\n- [ ] one\n  * [ ] two');
    expect(toggleChecklistLine(t, 0)).toBe(t);
    expect(toggleChecklistLine(t, 9)).toBe(t);
  });
});

describe('preview parsing', () => {
  it('blocks with their line numbers', () => {
    const md = '# Title\n\nSome *text*\nmore\n\n- a\n  - b\n1. first\n- [x] done\n- [ ] todo\n> quoted\n---\n```\ncode **not bold**\n```';
    const blocks = parseMarkdown(md);
    expect(blocks.map((b) => [b.kind, b.line])).toEqual([
      ['heading', 0],
      ['paragraph', 2],
      ['bullet', 5],
      ['bullet', 6],
      ['numbered', 7],
      ['check', 8],
      ['check', 9],
      ['quote', 10],
      ['rule', 11],
      ['code', 12],
    ]);
    expect(blocks[3]).toMatchObject({ depth: 1 });
    expect(blocks[5]).toMatchObject({ checked: true });
    expect(blocks[6]).toMatchObject({ checked: false });
    expect(blocks[9]).toMatchObject({ text: 'code **not bold**' });
    expect(inlineText((blocks[1] as Extract<Block, { kind: 'paragraph' }>).inline)).toBe('Some text\nmore');
  });
  it('inline styles, nesting, links and bare URLs', () => {
    expect(parseInline('a **bold _and italic_** `x*y` ~~gone~~ [site](https://e.com) see https://f.org/p.')).toEqual([
      { kind: 'text', text: 'a ' },
      { kind: 'bold', children: [{ kind: 'text', text: 'bold ' }, { kind: 'italic', children: [{ kind: 'text', text: 'and italic' }] }] },
      { kind: 'text', text: ' ' },
      { kind: 'code', text: 'x*y' },
      { kind: 'text', text: ' ' },
      { kind: 'strike', children: [{ kind: 'text', text: 'gone' }] },
      { kind: 'text', text: ' ' },
      { kind: 'link', href: 'https://e.com', children: [{ kind: 'text', text: 'site' }] },
      { kind: 'text', text: ' see ' },
      { kind: 'link', href: 'https://f.org/p', children: [{ kind: 'text', text: 'https://f.org/p' }] },
      { kind: 'text', text: '.' },
    ]);
  });
  it('leaves ordinary punctuation alone (snake_case, 2*3*4, lone markers)', () => {
    for (const s of ['snake_case_name', '2*3*4 = 24', 'a * b', 'price: $5_000']) {
      expect(parseInline(s)).toEqual([{ kind: 'text', text: s }]);
    }
  });
  it('empty input and unclosed code fences are safe', () => {
    expect(parseMarkdown('')).toEqual([]);
    expect(parseMarkdown('```\nopen')).toEqual([{ kind: 'code', text: 'open', line: 0 }]);
  });
});
