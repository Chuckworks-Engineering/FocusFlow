/**
 * Core data model for FocusFlow.
 *
 * Everything here is plain, serialisable data (ISO date strings, id
 * references) so it can be persisted locally today and synced later.
 */

export type ID = string;

/** ISO-8601 timestamp string, e.g. "2026-11-27T17:00:00.000Z". */
export type ISODate = string;

/** How the children of a project or action group become available. */
export type ChildOrdering = 'parallel' | 'sequential';

/** A project's kind. Single-action lists hold loosely related tasks. */
export type ProjectType = ChildOrdering | 'singleActions';

export type ProjectStatus = 'active' | 'onHold' | 'completed' | 'dropped';
export type TagStatus = 'active' | 'onHold' | 'dropped';
export type FolderStatus = 'active' | 'dropped';

export type RepeatUnit = 'day' | 'week' | 'month' | 'year';

/**
 * Repeat method:
 *  - `fixed`      Repeat every N units, counted from the item's assigned dates.
 *  - `deferAgain` Start again N units after completion (new defer date).
 *  - `dueAgain`   Due again N units after completion (new due date).
 */
export type RepeatMethod = 'fixed' | 'deferAgain' | 'dueAgain';

export interface RepeatRule {
  method: RepeatMethod;
  unit: RepeatUnit;
  interval: number;
  /**
   * With unit `week`: the days of the week it repeats on (0 = Sunday … 6 = Saturday), e.g. every
   * week on Sunday, Tuesday and Friday. Absent (or empty) means every N weeks from the date itself.
   */
  weekdays?: number[];
}

interface Base {
  id: ID;
  createdAt: ISODate;
  modifiedAt: ISODate;
}

/** Fields shared by tasks and projects ("actionable items"). */
/**
 * A place an action can be done at (issue #86). On a tag, it applies to every action with
 * that tag; on an action, it takes precedence over its tags' places. Coordinates are optional
 * (a typed address on the web has none).
 */
export interface Place {
  name: string;
  /** Free text; empty when unknown. */
  address: string;
  lat: number | null;
  lng: number | null;
  /** Arrival reminder (Android): notify when the device arrives here. Absent when off. */
  remind?: boolean;
}

interface Actionable extends Base {
  title: string;
  note: string;
  tagIds: ID[];
  flagged: boolean;
  deferDate: ISODate | null;
  dueDate: ISODate | null;
  estimatedMinutes: number | null;
  repeat: RepeatRule | null;
  completedAt: ISODate | null;
  droppedAt: ISODate | null;
  /** Complete automatically once all children are complete. */
  completeWithLastAction: boolean;
}

export interface Task extends Actionable {
  /** Owning project; `null` means the task lives in the Inbox. */
  projectId: ID | null;
  /** Parent task when this task is nested inside an action group. */
  parentId: ID | null;
  /** Sort position among siblings (ascending). */
  order: number;
  /** Ordering of this task's own children, if it has any. */
  childOrdering: ChildOrdering;
  /** Where this action can be done (absent on actions made before places existed). */
  place?: Place | null;
  /**
   * Prerequisites: actions that must be completed (or dropped) before this one is available.
   * Only the waiting action stores the link; "needed for" is derived (`dependentsOf`).
   * Absent on actions without prerequisites.
   */
  waitsFor?: ID[];
}

export interface Project extends Actionable {
  folderId: ID | null;
  order: number;
  status: ProjectStatus;
  type: ProjectType;
  reviewIntervalDays: number;
  lastReviewedAt: ISODate | null;
  nextReviewAt: ISODate | null;
}

export interface Folder extends Base {
  title: string;
  parentId: ID | null;
  order: number;
  status: FolderStatus;
}

export interface Tag extends Base {
  title: string;
  parentId: ID | null;
  order: number;
  status: TagStatus;
  /** Where actions with this tag can be done (absent on tags made before places existed). */
  place?: Place | null;
}

export interface Settings {
  /** Items due within this many days count as "due soon". */
  dueSoonDays: number;
  /** Default time-of-day (HH:MM, 24h) applied to typed due dates. */
  defaultDueTime: string;
  /** Default time-of-day (HH:MM, 24h) applied to typed defer dates. */
  defaultDeferTime: string;
  defaultReviewIntervalDays: number;
  theme: 'system' | 'light' | 'dark';
  /** Local reminders (Android/iOS). Off until the user enables them and grants permission. */
  remindersEnabled: boolean;
  /** Remind at the moment an action is due. */
  remindAtDue: boolean;
  /** Extra reminder this many minutes before the due time (0 = none). */
  remindMinutesBefore: number;
  /** Remind when a deferred action becomes available. */
  remindWhenAvailable: boolean;
}

// ---------------------------------------------------------------- custom perspectives

/** Which actions a custom perspective considers before its rules apply. */
export type PerspectiveAvailability = 'available' | 'firstAvailable' | 'remaining' | 'completed' | 'dropped' | 'all';

export type RuleStatus =
  | 'flagged'
  | 'inInbox'
  | 'hasNote'
  | 'untagged'
  | 'repeating'
  | 'hasEstimate'
  | 'dueSoon'
  | 'overdue'
  | 'deferred'
  | 'blocked';

export type RuleDateField = 'due' | 'defer' | 'completed' | 'added' | 'modified';

/**
 * past: before now · today: today · next: from today through N days ahead ·
 * last: the past N days through now · any: has a date · none: no date
 */
export type RuleDateRange = 'past' | 'today' | 'next' | 'last' | 'any' | 'none';

export type RuleMatch = 'all' | 'any' | 'none';

export type PerspectiveRule =
  | { kind: 'group'; match: RuleMatch; rules: PerspectiveRule[] }
  | { kind: 'status'; status: RuleStatus }
  | { kind: 'tags'; tagIds: ID[]; match: 'any' | 'all' }
  | { kind: 'containers'; projectIds: ID[]; folderIds: ID[] }
  | { kind: 'date'; field: RuleDateField; range: RuleDateRange; days: number }
  | { kind: 'estimate'; op: 'atMost' | 'atLeast'; minutes: number }
  | { kind: 'text'; text: string };

export type RuleGroup = Extract<PerspectiveRule, { kind: 'group' }>;

export type PerspectiveGroupBy = 'none' | 'project' | 'folder' | 'tag' | 'due' | 'defer' | 'completed' | 'flagged';
export type PerspectiveSortBy = 'due' | 'defer' | 'added' | 'modified' | 'completed' | 'title' | 'estimate' | 'project';

export interface Perspective extends Base {
  title: string;
  /** Ionicons glyph name. */
  icon: string;
  color: string;
  order: number;
  availability: PerspectiveAvailability;
  filter: RuleGroup;
  groupBy: PerspectiveGroupBy;
  sortBy: PerspectiveSortBy;
}

/** A reference note (Tools → Notes). The body is Markdown. */
export interface Note extends Base {
  title: string;
  body: string;
  pinned: boolean;
}

/** A device that edits this data (phone, browser): named so changes can say where they were made. Each device writes only its own record. */
export interface Device extends Base {
  name: string;
  /** 'android', 'web', … */
  platform: string;
}

/** What an attachment belongs to. */
export type AttachmentOwner = 'task' | 'project' | 'note';

/**
 * A file attached to an action, project or note. The record syncs like any
 * other; the file's bytes live in a separate store on each device and, with
 * sync on, as an encrypted file in the sync folder (see src/attachments).
 */
export interface Attachment extends Base {
  ownerKind: AttachmentOwner;
  ownerId: ID;
  /** File name shown to the user (and used when opening it). */
  name: string;
  /** MIME type, e.g. "image/jpeg" ("application/octet-stream" if unknown). */
  mime: string;
  /** Size in bytes. */
  size: number;
}

export interface Database {
  schemaVersion: number;
  tasks: Record<ID, Task>;
  projects: Record<ID, Project>;
  folders: Record<ID, Folder>;
  tags: Record<ID, Tag>;
  perspectives: Record<ID, Perspective>;
  notes: Record<ID, Note>;
  devices: Record<ID, Device>;
  attachments: Record<ID, Attachment>;
  settings: Settings;
}

export const SCHEMA_VERSION = 1;

export const DEFAULT_SETTINGS: Settings = {
  dueSoonDays: 2,
  defaultDueTime: '17:00',
  defaultDeferTime: '00:00',
  defaultReviewIntervalDays: 7,
  theme: 'system',
  remindersEnabled: false,
  remindAtDue: true,
  remindMinutesBefore: 0,
  remindWhenAvailable: false,
};

export function emptyDatabase(): Database {
  return {
    schemaVersion: SCHEMA_VERSION,
    tasks: {},
    projects: {},
    folders: {},
    tags: {},
    perspectives: {},
    notes: {},
    devices: {},
    attachments: {},
    settings: { ...DEFAULT_SETTINGS },
  };
}
