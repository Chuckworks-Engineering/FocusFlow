/**
 * Someday/Maybe: a tag whose name starts with "Someday" (Someday, Someday/Maybe, some-day…)
 * parks its actions for later. Such tags count as On Hold (their actions aren't available), and
 * an Inbox action with one has been decided ("not now"), so it leaves the Inbox for Someday.
 */
import type { ID, Tag, Task } from './types';

export function isSomedayTagTitle(title: string): boolean {
  return /^\s*some\s*-?\s*day\b/i.test(title);
}

/** Whether a tag, or a tag above it, is a Someday tag. */
export function isSomedayTag(tags: Record<ID, Tag>, tagId: ID): boolean {
  let t: Tag | undefined = tags[tagId];
  let guard = 0;
  while (t && guard++ < 64) {
    if (isSomedayTagTitle(t.title)) return true;
    t = t.parentId ? tags[t.parentId] : undefined;
  }
  return false;
}

/** Whether an action has a Someday tag (or one under it). */
export function hasSomedayTag(tags: Record<ID, Tag>, task: Task): boolean {
  return task.tagIds.some((id) => isSomedayTag(tags, id));
}
