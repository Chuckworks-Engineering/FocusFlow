/**
 * Places outside a list that a dragged action can be dropped on (issue #17): the Inbox and the
 * projects in the sidebar. They register here while visible; a drag (DragReorder.tsx) measures
 * them when it starts, hit-tests the pointer against them, and marks the one under it, which
 * then highlights itself.
 */
import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ID } from '../../domain/types';
import { radius, useTheme } from '../theme';

type Measurable = { measureInWindow(cb: (x: number, y: number, w: number, h: number) => void): void };

export interface DropTargetInfo {
  /** Where actions go: a project, or null for the Inbox. */
  projectId: ID | null;
  label: string;
}

const targets = new Map<string, { node: Measurable; info: DropTargetInfo }>();
/** The scrolling area the targets live in: only the part of a target inside it can take a drop. */
let clipNode: Measurable | null = null;
let hovered: string | null = null;
const listeners = new Set<() => void>();

export const dropTargets = {
  register(id: string, node: Measurable, info: DropTargetInfo) {
    targets.set(id, { node, info });
  },
  unregister(id: string) {
    targets.delete(id);
    if (hovered === id) dropTargets.setHovered(null);
  },
  setClip(node: Measurable | null) {
    clipNode = node;
  },
  clip: () => clipNode,
  /** A snapshot of the registered targets, to measure when a drag starts. */
  list(): { id: string; node: Measurable; info: DropTargetInfo }[] {
    return [...targets].map(([id, t]) => ({ id, ...t }));
  },
  info(id: string): DropTargetInfo | undefined {
    return targets.get(id)?.info;
  },
  setHovered(id: string | null) {
    if (hovered === id) return;
    hovered = id;
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  hovered: () => hovered,
};

/** Marks the scrolling area that holds the drop targets (the sidebar's list). */
export function DropTargetClip({ children, style }: { children: ReactNode; style?: object }) {
  return (
    <View ref={(n) => dropTargets.setClip(n as unknown as Measurable | null)} collapsable={false} style={style}>
      {children}
    </View>
  );
}

/** Wraps a sidebar row so actions can be dropped on it; highlights while one is over it. */
export function DropTarget({ id, projectId, label, enabled, children }: { id: string; enabled: boolean; children: ReactNode } & DropTargetInfo) {
  const t = useTheme();
  const [node, setNode] = useState<Measurable | null>(null);
  const over = useSyncExternalStore(dropTargets.subscribe, () => dropTargets.hovered() === id, () => false);
  useEffect(() => {
    if (!enabled || !node) return;
    dropTargets.register(id, node, { projectId, label });
    return () => dropTargets.unregister(id);
  }, [enabled, node, id, projectId, label]);
  return (
    <View
      ref={(n) => setNode(n as unknown as Measurable | null)}
      collapsable={false}
      style={[styles.target, over && { backgroundColor: `${t.accent}26`, borderColor: t.accent }]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  target: { borderRadius: radius.md, borderWidth: 1.5, borderColor: 'transparent' },
});
