import { router } from 'expo-router';
import type { ID } from '../domain/types';
import { useStore } from '../store/useStore';

/** Opens a task: inspector on wide screens, a detail screen on phones. */
export function openTask(id: ID, wide: boolean) {
  useStore.getState().select(id);
  if (!wide) router.push({ pathname: '/task/[id]', params: { id } });
}

export function openProject(id: ID) {
  useStore.getState().selectProject(id);
  router.push({ pathname: '/project/[id]', params: { id } });
}

export function openProjectInfo(id: ID, wide: boolean) {
  useStore.getState().selectProject(id);
  if (!wide) router.push({ pathname: '/project-info/[id]', params: { id } });
}

export function openTag(id: ID | 'none') {
  router.push({ pathname: '/tag/[id]', params: { id } });
}

/**
 * Goes to a top-level screen (tab, drawer or sidebar entry) without piling up
 * history: clears the stack, then replaces the current screen.
 */
export function goToRoot(href: string) {
  if (router.canDismiss()) router.dismissAll();
  router.replace(href as never);
}
