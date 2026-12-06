/**
 * Quick-entry shorthand, typed into a single line:
 *
 *   Call Alex about budget #calls #work ::Q1 Planning !  @due(fri 3pm) @defer(wed) @est(15m)
 *
 *   #tag          add a tag (use _ for spaces: #waiting_for); created if new
 *   ::project     assign to the project whose name starts with this text
 *                 (runs until the next token marker)
 *   !             flag the task (as a standalone word)
 *   @due(...)     due date in natural language
 *   @defer(...)   defer date in natural language
 *   @est(...)     estimate: 15m, 1h, 1h30m, 90
 */
import { toISO } from './dates';
import * as ops from './ops';
import { parseDate } from './parseDate';
import type { Database, ID } from './types';

export interface QuickEntryResult {
  title: string;
  tagNames: string[];
  projectQuery: string | null;
  flagged: boolean;
  due: Date | null;
  defer: Date | null;
  estimatedMinutes: number | null;
  /** Fragments we recognised as tokens but couldn't parse. */
  errors: string[];
}

export function parseEstimate(s: string): number | null {
  const t = s.trim().toLowerCase();
  if (/^\d+$/.test(t)) return Number(t);
  const m = /^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:utes?|s)?)?)?$/.exec(t);
  if (!m || (!m[1] && !m[2])) return null;
  return Math.round(Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0));
}

export function parseQuickEntry(
  input: string,
  now = new Date(),
  defaults = { dueTime: '17:00', deferTime: '00:00' },
): QuickEntryResult {
  const errors: string[] = [];
  let s = ` ${input} `;
  let due: Date | null = null;
  let defer: Date | null = null;
  let estimatedMinutes: number | null = null;

  s = s.replace(/@(due|defer|est)\(([^)]*)\)/gi, (_m, kind: string, body: string) => {
    const k = kind.toLowerCase();
    if (k === 'due') {
      due = parseDate(body, now, defaults.dueTime);
      if (!due) errors.push(`due: “${body}”`);
    } else if (k === 'defer') {
      defer = parseDate(body, now, defaults.deferTime);
      if (!defer) errors.push(`defer: “${body}”`);
    } else {
      estimatedMinutes = parseEstimate(body);
      if (estimatedMinutes === null) errors.push(`estimate: “${body}”`);
    }
    return ' ';
  });

  let projectQuery: string | null = null;
  s = s.replace(/::\s*([^#!@]+?)(?=\s+[#!@]|\s*$)/, (_m, name: string) => {
    projectQuery = name.trim();
    return ' ';
  });

  const tagNames: string[] = [];
  s = s.replace(/(^|\s)#([^\s#]+)/g, (_m, lead: string, name: string) => {
    tagNames.push(name.replace(/_/g, ' '));
    return lead;
  });

  let flagged = false;
  s = s.replace(/(^|\s)!(?=\s|$)/g, (_m, lead: string) => {
    flagged = true;
    return lead;
  });

  return {
    title: s.replace(/\s+/g, ' ').trim(),
    tagNames,
    projectQuery,
    flagged,
    due,
    defer,
    estimatedMinutes,
    errors,
  };
}

/**
 * The list markers people paste in front of each line: "- ", "* ", "• ", "1. ", "1) ", and the
 * checkbox forms "- [ ] " and "- [x] ".
 */
const LIST_MARKER = /^\s*(?:[-*+•]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|\[[ xX]\]\s+)/;

/**
 * Several actions at once, one per line: paste a list from notes or an email and each line keeps its
 * own shorthand. Blank lines are skipped, list markers are dropped, and a line with no title left
 * after the shorthand (only tags, say) is dropped too.
 */
export function parseQuickEntryList(
  input: string,
  now = new Date(),
  defaults = { dueTime: '17:00', deferTime: '00:00' },
): QuickEntryResult[] {
  return String(input ?? '')
    .split(/\r?\n/)
    .map((line) => line.replace(LIST_MARKER, '').trim())
    .filter(Boolean)
    .map((line) => parseQuickEntry(line, now, defaults))
    .filter((parsed) => parsed.title.length > 0);
}

/** Best project match for a quick-entry `::query`: exact, then prefix, then substring. */
export function matchProject(db: Database, query: string): ID | null {
  const q = query.toLowerCase();
  const candidates = Object.values(db.projects).filter((p) => p.status === 'active' || p.status === 'onHold');
  const exact = candidates.find((p) => p.title.toLowerCase() === q);
  if (exact) return exact.id;
  const prefix = candidates.find((p) => p.title.toLowerCase().startsWith(q));
  if (prefix) return prefix.id;
  const sub = candidates.find((p) => p.title.toLowerCase().includes(q));
  return sub?.id ?? null;
}

/**
 * Adds one already-parsed quick-entry line: its tags are created if new, its `::project` is matched
 * against the database as it stands, and the task is created. Shared by the app's Quick Entry (one
 * line or a pasted list) and the MCP server, so they behave the same way.
 */
export function addQuickEntry(
  cur: Database,
  parsed: QuickEntryResult,
  extra: { projectId?: ID | null; parentId?: ID | null; tagIds?: ID[]; flagged?: boolean } = {},
  now = new Date(),
): [Database, ID] {
  let next = cur;
  const tagIds = [...(extra.tagIds ?? [])];
  for (const name of parsed.tagNames) {
    let tid: ID;
    [next, tid] = ops.ensureTag(next, name, now);
    if (!tagIds.includes(tid)) tagIds.push(tid);
  }
  const projectId = parsed.projectQuery ? matchProject(next, parsed.projectQuery) : extra.projectId ?? null;
  return ops.createTask(
    next,
    {
      title: parsed.title,
      projectId,
      // Inside an action group (its project comes from the group).
      parentId: extra.parentId ?? null,
      tagIds,
      flagged: parsed.flagged || !!extra.flagged,
      dueDate: parsed.due ? toISO(parsed.due) : null,
      deferDate: parsed.defer ? toISO(parsed.defer) : null,
      estimatedMinutes: parsed.estimatedMinutes,
    },
    now,
  );
}
