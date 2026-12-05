/**
 * Application store: the Database plus transient UI state.
 *
 * All data changes go through `commit`, which records undo history and
 * schedules a save. Domain logic lives in `src/domain`; this file only wires
 * it to React.
 */
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import * as ops from '../domain/ops';
import { parseQuickEntry, parseQuickEntryList, matchProject } from '../domain/quickEntry';
import type { ListSort, PerspectiveId, ViewFilter } from '../domain/perspectives';
import { PERSPECTIVES } from '../domain/perspectives';
import { type Focus, focusDatabase, pruneFocus } from '../domain/focus';
import { adoptKnownRecords, applyRemoteChanges, coverUnstamped, type FieldChange, initSyncMeta, newDeviceId, recordLocalChanges, type SyncMeta, trimTombstones } from '../domain/sync/replica';
import { buildIndex, type Index } from '../domain/status';
import { toISO } from '../domain/dates';
import { type Database, DEFAULT_SETTINGS, emptyDatabase, type ID, SCHEMA_VERSION } from '../domain/types';
import { sampleDatabase } from './sample';
import { loadRaw, saveRaw } from './storage';
import { PREFS_KEY, SYNC_KEY } from './storageKeys';
import { getVisibleOrder } from './visibleOrder';
import { DEFAULT_SWIPE, normalizeSwipe, type SwipeSettings } from '../domain/swipe';
import { persistenceApplies, requestPersistentStorage } from './persistence';
import { type CalendarSettings, DEFAULT_CALENDAR, normalizeCalendarSettings } from '../domain/calendarEvents';
import { Platform } from 'react-native';
import { defaultDeviceName } from '../ui/deviceName';

const UNDO_LIMIT = 100;

export interface UIState {
  /** Selected task (inspector target). */
  selectedTaskId: ID | null;
  /** Selected project when no task is selected (project inspector). */
  selectedProjectId: ID | null;
  /** Task whose title field should grab focus (after creation). */
  focusTaskId: ID | null;
  collapsed: Record<ID, true>;
  filters: Partial<Record<PerspectiveId, ViewFilter>>;
  /** Sort order per list (Inbox, projects, tags, Flagged). Persisted as a preference. */
  sorts: Partial<Record<PerspectiveId, ListSort>>;
  /** What swiping an action row does (Android); per device. */
  swipe: SwipeSettings;
  /** Calendar events in Forecast (per device). */
  calendar: CalendarSettings;
  /** All Actions as one nested tree instead of a section per project (per device). */
  allTree: boolean;
  /** Forecast as a month calendar instead of the list (per device). */
  forecastCalendar: boolean;
  /** Icons next to the side menu's entries (per device; off gives a text-only menu). */
  menuIcons: boolean;
  quickEntryOpen: boolean;
  inspectorOpen: boolean;
  shortcutsOpen: boolean;
  /** Transient message with an Undo action (Material "snackbar"). */
  toast: { id: number; message: string } | null;
  /** Limits every view to some projects/folders. Persisted as a preference, not data. */
  focus: Focus | null;
  focusPickerOpen: boolean;
  /** Multi-selection, in selection order. Batch actions apply to these. */
  selectedIds: ID[];
  /** Touch selection mode (entered by long-press): taps toggle selection. */
  selecting: boolean;
  /** Phone navigation drawer. */
  drawerOpen: boolean;
  /** Actions whose "⋯" menu is open. */
  menuTaskIds: ID[] | null;
  /** Inbox size when its "sort through" banner was dismissed (shown again when it grows). */
  inboxBannerDismissedAt: number | null;
  /** Text in the search field (shared by the sidebar and the Search screen). */
  searchQuery: string;
}

interface Store extends UIState {
  db: Database;
  /** Sync metadata: every local change is stamped here (see src/domain/sync). Not part of undo. */
  sync: SyncMeta | null;
  hydrated: boolean;
  past: Database[];
  future: Database[];

  hydrate(): Promise<void>;
  /** Applies a pure Database transform and records undo history. */
  commit(fn: (db: Database) => Database): void;
  undo(): void;
  redo(): void;
  replaceDatabase(db: Database): void;
  /**
   * Merges changes from other devices (sync). They aren't undoable, and the
   * undo history is cleared when anything changed, because undoing past a
   * merge would silently revert another device's edits.
   */
  applyRemote(changes: FieldChange[]): number;
  /** Throws away this device's data and starts empty, as a fresh device (used when joining an existing sync folder). */
  resetForJoin(): void;

  setUI(patch: Partial<UIState>): void;
  /** Shows a snackbar offering Undo for the last change. */
  notify(message: string): void;
  select(taskId: ID | null): void;
  selectProject(projectId: ID | null): void;
  toggleCollapsed(id: ID): void;
  /** Folds (or unfolds) several items at once. */
  setCollapsedMany(ids: string[], collapsed: boolean): void;
  setFilter(p: PerspectiveId, f: ViewFilter): void;
  setSort(p: PerspectiveId, sort: ListSort): void;
  setSwipe(swipe: SwipeSettings): void;
  setCalendar(calendar: CalendarSettings): void;
  setAllTree(on: boolean): void;
  setForecastCalendar(on: boolean): void;
  setMenuIcons(on: boolean): void;
  setFocus(focus: Focus | null): void;
  dismissInboxBanner(count: number): void;

  /** Ctrl/⌘-click or tap in selection mode: add/remove one action. */
  toggleSelected(id: ID): void;
  /** Shift-click / Shift+arrow: select the visible range from the anchor to `id`. */
  selectRange(id: ID): void;
  /** Long-press: enter selection mode with this action selected. */
  startSelecting(id: ID): void;
  selectAllVisible(): void;
  clearSelection(): void;

  addTask(input: ops.NewTaskInput, focus?: boolean): ID;
  quickAdd(text: string, extra?: { projectId?: ID | null; tagIds?: ID[]; flagged?: boolean }): ID | null;
  /** One action per line, added in a single commit, so a pasted list is one undo step. */
  quickAddMany(text: string, extra?: { projectId?: ID | null; tagIds?: ID[]; flagged?: boolean }): ID[];
  addProject(input: Parameters<typeof ops.createProject>[1]): ID;
}

/**
 * Adds one already-parsed quick-entry line: its tags are created if new, its `::project` is matched
 * against the database as it stands, and the task is created. Shared by `quickAdd` and
 * `quickAddMany` so a pasted list and a single line behave the same way.
 */
function addParsedQuickEntry(
  cur: Database,
  parsed: ReturnType<typeof parseQuickEntry>,
  extra: { projectId?: ID | null; tagIds?: ID[]; flagged?: boolean },
): [Database, ID] {
  let next = cur;
  const tagIds = [...(extra.tagIds ?? [])];
  for (const name of parsed.tagNames) {
    let tid: ID;
    [next, tid] = ops.ensureTag(next, name);
    if (!tagIds.includes(tid)) tagIds.push(tid);
  }
  const projectId = parsed.projectQuery ? matchProject(next, parsed.projectQuery) : extra.projectId ?? null;
  return ops.createTask(next, {
    title: parsed.title,
    projectId,
    tagIds,
    flagged: parsed.flagged || !!extra.flagged,
    dueDate: parsed.due ? toISO(parsed.due) : null,
    deferDate: parsed.defer ? toISO(parsed.defer) : null,
    estimatedMinutes: parsed.estimatedMinutes,
  });
}

/** Normalises persisted data from older or partial saves. */
export function migrate(raw: unknown): Database {
  const base = emptyDatabase();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<Database>;
  return {
    schemaVersion: SCHEMA_VERSION,
    tasks: r.tasks ?? {},
    projects: r.projects ?? {},
    folders: r.folders ?? {},
    tags: r.tags ?? {},
    perspectives: r.perspectives ?? {},
    notes: r.notes ?? {},
    devices: r.devices ?? {},
    attachments: r.attachments ?? {},
    settings: { ...DEFAULT_SETTINGS, ...(r.settings ?? {}) },
  };
}

interface Prefs {
  focus?: Focus | null;
  filters?: UIState['filters'];
  sorts?: UIState['sorts'];
  swipe?: unknown;
  calendar?: unknown;
  allTree?: boolean;
  forecastCalendar?: boolean;
  menuIcons?: boolean;
  inboxBannerDismissedAt?: number | null;
  /** Collapsed sidebar sections and library folders (ids with a "section:" or "folder:" prefix). */
  navCollapsed?: string[];
}

/** Collapsed ids that are remembered across launches: sidebar sections and folders, not actions. */
const isNavCollapseId = (id: string) => id.startsWith('section:') || id.startsWith('folder:') || id.startsWith('tree:');

/** The action (non-nav) collapse ids, kept as they are when preferences load. */
function navOnly(collapsed: Record<string, true>, nav: boolean): Record<string, true> {
  return Object.fromEntries(Object.entries(collapsed).filter(([id]) => isNavCollapseId(id) === nav)) as Record<string, true>;
}

async function loadPrefs(): Promise<Prefs> {
  try {
    const raw = await loadRaw(PREFS_KEY);
    const p = raw ? (JSON.parse(raw) as Prefs) : {};
    const f = p.focus;
    const validFocus =
      f && Array.isArray(f.projectIds) && Array.isArray(f.folderIds) ? { projectIds: f.projectIds, folderIds: f.folderIds, includeInbox: f.includeInbox !== false } : null;
    return {
      focus: validFocus,
      filters: p.filters && typeof p.filters === 'object' ? p.filters : {},
      sorts: p.sorts && typeof p.sorts === 'object' ? p.sorts : {},
      swipe: normalizeSwipe(p.swipe),
      calendar: normalizeCalendarSettings(p.calendar),
      allTree: p.allTree === true,
      forecastCalendar: p.forecastCalendar === true,
      menuIcons: p.menuIcons !== false,
      inboxBannerDismissedAt: typeof p.inboxBannerDismissedAt === 'number' ? p.inboxBannerDismissedAt : null,
      navCollapsed: Array.isArray(p.navCollapsed) ? p.navCollapsed.filter((x): x is string => typeof x === 'string' && isNavCollapseId(x)) : [],
    };
  } catch {
    return {};
  }
}

function savePrefs() {
  const { focus, filters, sorts, swipe, calendar, allTree, forecastCalendar, menuIcons, inboxBannerDismissedAt, collapsed } = useStore.getState();
  const navCollapsed = Object.keys(collapsed).filter(isNavCollapseId);
  saveRaw(JSON.stringify({ focus, filters, sorts, swipe, calendar, allTree, forecastCalendar, menuIcons, inboxBannerDismissedAt, navCollapsed }), PREFS_KEY).catch((e) => console.warn('FocusFlow: could not save preferences', e));
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSave(db: Database) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveRaw(JSON.stringify(db)).catch((e) => console.warn('FocusFlow: save failed', e));
    const meta = useStore.getState().sync;
    if (meta) saveRaw(JSON.stringify(meta), SYNC_KEY).catch((e) => console.warn('FocusFlow: sync metadata save failed', e));
  }, 300);
}

/** Writes the current data and sync metadata now (sync calls this before recording what it has merged). */
export async function persistNow(): Promise<void> {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  const { db, sync } = useStore.getState();
  await saveRaw(JSON.stringify(db));
  if (sync) await saveRaw(JSON.stringify(sync), SYNC_KEY);
}

/** Stamps the difference between two databases as this device's changes (for sync). */
function stamp(sync: SyncMeta | null, prev: Database, next: Database): SyncMeta | null {
  return sync ? recordLocalChanges(sync, prev, next, Date.now()) : sync;
}

async function loadSyncMeta(db: Database): Promise<SyncMeta> {
  try {
    const raw = await loadRaw(SYNC_KEY);
    const meta = raw ? (JSON.parse(raw) as SyncMeta) : null;
    if (meta && meta.version === 1 && meta.deviceId && meta.clocks) return trimTombstones(coverUnstamped(meta, db, Date.now()), Date.now());
  } catch (e) {
    console.warn('FocusFlow: could not load sync metadata; starting fresh', e);
  }
  return initSyncMeta(db, newDeviceId());
}

/**
 * Gives this device a record in `devices` (synced, so other devices can say where a change was
 * made) if it has none. Not an undo step.
 */
function withOwnDevice(db: Database, sync: SyncMeta | null): { db: Database; sync: SyncMeta | null } {
  if (!sync || db.devices?.[sync.deviceId]) return { db, sync };
  const next = ops.setDevice(db, sync.deviceId, { name: defaultDeviceName(), platform: Platform.OS });
  return { db: next, sync: stamp(sync, db, next) };
}

export const useStore = create<Store>((set, get) => ({
  db: emptyDatabase(),
  sync: null,
  hydrated: false,
  past: [],
  future: [],

  selectedTaskId: null,
  selectedProjectId: null,
  focusTaskId: null,
  collapsed: {},
  filters: {},
  sorts: {},
  swipe: DEFAULT_SWIPE,
  calendar: DEFAULT_CALENDAR,
  allTree: false,
  forecastCalendar: false,
  menuIcons: true,
  quickEntryOpen: false,
  inspectorOpen: true,
  shortcutsOpen: false,
  toast: null,
  focus: null,
  focusPickerOpen: false,
  selectedIds: [],
  selecting: false,
  drawerOpen: false,
  menuTaskIds: null,
  inboxBannerDismissedAt: null,
  searchQuery: '',

  async hydrate() {
    if (get().hydrated) return;
    let db: Database;
    try {
      const raw = await loadRaw();
      db = raw ? migrate(JSON.parse(raw)) : sampleDatabase();
      if (!raw) scheduleSave(db);
    } catch (e) {
      console.warn('FocusFlow: could not load data, starting fresh', e);
      db = sampleDatabase();
    }
    const prefs = await loadPrefs();
    let sync = await loadSyncMeta(db);
    // Records of collections this version added (kept aside by an older version) become visible.
    ({ db, meta: sync } = adoptKnownRecords(db, sync));
    const own = withOwnDevice(db, sync);
    db = own.db;
    sync = own.sync!;
    set({ db, sync, hydrated: true, focus: prefs.focus ?? null, filters: prefs.filters ?? {}, sorts: prefs.sorts ?? {}, swipe: normalizeSwipe(prefs.swipe), calendar: normalizeCalendarSettings(prefs.calendar), allTree: prefs.allTree === true, forecastCalendar: prefs.forecastCalendar === true, menuIcons: prefs.menuIcons !== false, inboxBannerDismissedAt: prefs.inboxBannerDismissedAt ?? null, collapsed: { ...Object.fromEntries((prefs.navCollapsed ?? []).map((id) => [id, true] as const)), ...navOnly(get().collapsed, false) } });
    scheduleSave(db);
    // Web: ask the browser not to evict FocusFlow's storage (no-op elsewhere).
    if (persistenceApplies) void requestPersistentStorage();
  },

  commit(fn) {
    const prev = get().db;
    const next = fn(prev);
    if (next === prev) return;
    set((s) => ({ db: next, sync: stamp(s.sync, prev, next), past: [...s.past.slice(-UNDO_LIMIT + 1), prev], future: [] }));
    scheduleSave(next);
  },

  undo() {
    const { past, db, future } = get();
    if (!past.length) return;
    const prev = past[past.length - 1];
    set({ db: prev, sync: stamp(get().sync, db, prev), past: past.slice(0, -1), future: [db, ...future] });
    scheduleSave(prev);
  },

  redo() {
    const { past, db, future } = get();
    if (!future.length) return;
    const [next, ...rest] = future;
    set({ db: next, sync: stamp(get().sync, db, next), past: [...past, db], future: rest });
    scheduleSave(next);
  },

  replaceDatabase(replacement) {
    // Imports and "erase" replace everything; this device keeps its own record.
    const prevSync = get().sync;
    const stamped = stamp(prevSync, get().db, replacement);
    const own = withOwnDevice(replacement, stamped);
    set((s) => ({ db: own.db, sync: own.sync, past: [...s.past, s.db], future: [], selectedTaskId: null, selectedProjectId: null }));
    scheduleSave(own.db);
  },

  applyRemote(changes) {
    const { db, sync } = get();
    if (!sync || !changes.length) return 0;
    const r = applyRemoteChanges(db, sync, changes, Date.now());
    if (r.db !== db) set({ db: r.db, sync: r.meta, past: [], future: [] });
    else set({ sync: r.meta });
    scheduleSave(r.db);
    return r.applied;
  },

  resetForJoin() {
    const empty = emptyDatabase();
    const { db, sync } = withOwnDevice(empty, initSyncMeta(empty, newDeviceId()));
    set({ db, sync, past: [], future: [], selectedTaskId: null, selectedProjectId: null, selectedIds: [], selecting: false });
    scheduleSave(db);
  },

  setUI(patch) {
    set(patch);
  },

  notify(message) {
    set({ toast: { id: Date.now(), message } });
  },

  select(taskId) {
    set({ selectedTaskId: taskId, selectedProjectId: null, selectedIds: [], selecting: false });
  },

  toggleSelected(id) {
    const { selectedIds, selectedTaskId, selecting } = get();
    let ids = selectedIds.length ? [...selectedIds] : selectedTaskId && selectedTaskId !== id ? [selectedTaskId] : [];
    ids = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    if (ids.length === 0) return set({ selectedIds: [], selecting: false, selectedTaskId: null });
    // With a mouse, a selection of one is just the ordinary single selection.
    if (ids.length === 1 && !selecting) return set({ selectedIds: [], selectedTaskId: ids[0], selectedProjectId: null });
    set({ selectedIds: ids, selectedTaskId: ids.includes(id) ? id : ids[ids.length - 1], selectedProjectId: null });
  },

  selectRange(id) {
    const { selectedIds, selectedTaskId } = get();
    const order = getVisibleOrder();
    const anchor = selectedTaskId ?? selectedIds[selectedIds.length - 1];
    const i = anchor ? order.indexOf(anchor) : -1;
    const j = order.indexOf(id);
    if (i < 0 || j < 0) return get().toggleSelected(id);
    const range = order.slice(Math.min(i, j), Math.max(i, j) + 1);
    // Keep the anchor as selectedTaskId so further shift-clicks extend from it.
    set({ selectedIds: range.length > 1 ? range : [], selectedTaskId: anchor, selectedProjectId: null });
  },

  startSelecting(id) {
    set({ selecting: true, selectedIds: [id], selectedTaskId: null, selectedProjectId: null, focusTaskId: null });
  },

  selectAllVisible() {
    const order = getVisibleOrder();
    if (order.length) set({ selectedIds: [...order], selectedTaskId: order[0], selectedProjectId: null });
  },

  clearSelection() {
    set({ selectedIds: [], selecting: false });
  },

  selectProject(projectId) {
    set({ selectedProjectId: projectId, selectedTaskId: null });
  },

  toggleCollapsed(id) {
    set((s) => {
      const collapsed = { ...s.collapsed };
      if (collapsed[id]) delete collapsed[id];
      else collapsed[id] = true;
      return { collapsed };
    });
    if (isNavCollapseId(id)) savePrefs();
  },

  setCollapsedMany(ids, on) {
    set((s) => {
      const collapsed = { ...s.collapsed };
      for (const id of ids) {
        if (on) collapsed[id] = true;
        else delete collapsed[id];
      }
      return { collapsed };
    });
    if (ids.some(isNavCollapseId)) savePrefs();
  },

  setFilter(p, f) {
    set((s) => ({ filters: { ...s.filters, [p]: f } }));
    savePrefs();
  },

  setSort(p, sort) {
    set((s) => ({ sorts: { ...s.sorts, [p]: sort } }));
    savePrefs();
  },

  setSwipe(swipe) {
    set({ swipe: normalizeSwipe(swipe) });
    savePrefs();
  },

  setCalendar(calendar) {
    set({ calendar: normalizeCalendarSettings(calendar) });
    savePrefs();
  },

  setAllTree(on) {
    set({ allTree: on });
    savePrefs();
  },

  setForecastCalendar(on) {
    set({ forecastCalendar: on });
    savePrefs();
  },

  setMenuIcons(on) {
    set({ menuIcons: on });
    savePrefs();
  },

  setFocus(focus) {
    set({ focus, selectedTaskId: null, selectedProjectId: null });
    savePrefs();
  },

  dismissInboxBanner(count) {
    set({ inboxBannerDismissedAt: count });
    savePrefs();
  },

  addTask(input, focus = true) {
    let id = '';
    get().commit((db) => {
      const [next, newId] = ops.createTask(db, input);
      id = newId;
      return next;
    });
    set({ selectedTaskId: id, selectedProjectId: null, focusTaskId: focus ? id : null });
    return id;
  },

  quickAdd(text, extra = {}) {
    const { db } = get();
    const parsed = parseQuickEntry(text, new Date(), {
      dueTime: db.settings.defaultDueTime,
      deferTime: db.settings.defaultDeferTime,
    });
    if (!parsed.title) return null;
    let id: ID | null = null;
    get().commit((cur) => {
      const [next, newId] = addParsedQuickEntry(cur, parsed, extra);
      id = newId;
      return next;
    });
    return id;
  },

  quickAddMany(text, extra = {}) {
    const { db } = get();
    const parsed = parseQuickEntryList(text, new Date(), {
      dueTime: db.settings.defaultDueTime,
      deferTime: db.settings.defaultDeferTime,
    });
    if (!parsed.length) return [];
    const ids: ID[] = [];
    // One commit for the whole list: undo takes back the paste, not one line at a time.
    get().commit((cur) => {
      let next = cur;
      for (const line of parsed) {
        const [after, id] = addParsedQuickEntry(next, line, extra);
        next = after;
        ids.push(id);
      }
      return next;
    });
    return ids;
  },

  addProject(input) {
    let id = '';
    get().commit((db) => {
      const [next, newId] = ops.createProject(db, input);
      id = newId;
      return next;
    });
    set({ selectedProjectId: id, selectedTaskId: null });
    return id;
  },
}));

/**
 * One index per (data, Focus, minute), shared by every component and bridge
 * that asks for it: the index caches each task's status as it's computed, so
 * the sidebar, the open view, the inspector and the widget don't each redo
 * that work after every change. The first caller in a minute sets `now`.
 */
const indexCache: { full: { db: Database; minute: number; index: Index } | null; focused: { db: Database; focus: Focus | null; minute: number; index: Index } | null } = {
  full: null,
  focused: null,
};

export function sharedIndex(db: Database, nowMs: number, focus: Focus | null = null): Index {
  const minute = Math.floor(nowMs / 60000);
  if (!focus) {
    const c = indexCache.full;
    if (c && c.db === db && c.minute === minute) return c.index;
    const index = buildIndex(db, new Date(nowMs));
    indexCache.full = { db, minute, index };
    return index;
  }
  const c = indexCache.focused;
  if (c && c.db === db && c.focus === focus && c.minute === minute) return c.index;
  const index = buildIndex(focusDatabase(db, focus), new Date(nowMs));
  indexCache.focused = { db, focus, minute, index };
  return index;
}

/**
 * Availability index for display: respects Focus. Rebuilt on every data or
 * focus change and once a minute, so overdue/deferred states refresh.
 */
export function useIndex(): Index {
  const db = useStore((s) => s.db);
  const focus = useStore((s) => s.focus);
  const now = useMinuteTick();
  return useMemo(() => sharedIndex(db, now, focus), [db, focus, now]);
}

/** Index over all data, ignoring Focus (inspectors, pickers). */
export function useFullIndex(): Index {
  const db = useStore((s) => s.db);
  const now = useMinuteTick();
  return useMemo(() => sharedIndex(db, now), [db, now]);
}

/** The active focus, ignoring references to deleted items; null when not focused. */
export function useActiveFocus(): Focus | null {
  const db = useStore((s) => s.db);
  const focus = useStore((s) => s.focus);
  return useMemo(() => pruneFocus(db, focus), [db, focus]);
}

/** Current time (ms), updated whenever the clock enters a new minute. */
export function useMinuteTick(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const h = setInterval(() => {
      const t = Date.now();
      setNow((prev) => (Math.floor(t / 60000) !== Math.floor(prev / 60000) ? t : prev));
    }, 5000);
    return () => clearInterval(h);
  }, []);
  return now;
}

export function useFilter(p: PerspectiveId): ViewFilter {
  const f = useStore((s) => s.filters[p]);
  return f ?? PERSPECTIVES.find((x) => x.id === p)?.defaultFilter ?? 'remaining';
}

/** The sort chosen for a list, or its default (manual for outlines, due date for flat lists). */
export function useSort(p: PerspectiveId, fallback: ListSort): ListSort {
  return useStore((s) => s.sorts[p]) ?? fallback;
}
