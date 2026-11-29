/**
 * Drag-and-drop reordering for a vertical list of outline rows (actions,
 * library). Rows get a drag handle (DragHandle); dragging it moves a floating
 * copy of the row, shows where it will land (a line, indented by the depth
 * the sideways offset asks for), scrolls the list near its edges, and calls
 * onDrop with the gap and depth on release. Which drops are possible and what
 * they mean is decided by src/domain/dragDrop.ts.
 *
 * Positions come from measuring the mounted rows when a drag starts (plus how
 * far the list has scrolled since), so drag state never re-renders the list.
 */
import { createContext, type ReactNode, type RefObject, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { Icon } from '../primitives';
import { dropTargets, type DropTargetInfo } from './dropTargets';
import { font, radius, useTheme } from '../theme';

export interface DragItem {
  key: string;
  depth: number;
  label: string;
}

/** Anything that can scroll programmatically (FlatList, SectionList). */
export interface Scrollable {
  getScrollResponder(): { scrollTo(o: { x?: number; y?: number; animated?: boolean }): void } | null | undefined;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Preview {
  label: string;
  ghostY: number;
  ghostH: number;
  lineY: number | null;
  lineDepth: number;
}

const EDGE = 56;
const SCROLL_STEP = 9;

function createPreviewStore() {
  let value: Preview | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(v: Preview | null) {
      value = v;
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}

/** The overlap of two boxes, or null if they don't overlap. */
function intersect(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

type Measurable = { measureInWindow(cb: (x: number, y: number, w: number, h: number) => void): void };

const measure = (node: Measurable | null | undefined) =>
  new Promise<Box | undefined>((resolve) => {
    if (!node?.measureInWindow) return resolve(undefined);
    node.measureInWindow((x, y, w, h) => resolve(h > 0 ? { x, y, w, h } : undefined));
  });

interface DragContextValue {
  enabled: boolean;
  dragging: ReadonlySet<string> | null;
  register(key: string, node: Measurable | null): void;
  setWrapper(node: Measurable | null): void;
  start(key: string): void;
  /** Translation since the drag started, and the pointer's position on screen. */
  move(tx: number, ty: number, x: number, y: number): void;
  end(commit: boolean): void;
}

function newEngine() {
  return {
    nodes: new Map<string, Measurable>(),
    wrapperNode: null as Measurable | null,
    active: false,
    dragIndex: -1,
    block: 1,
    startDepth: 0,
    label: '',
    boxes: [] as (Box | undefined)[],
    wrapper: undefined as Box | undefined,
    anchor: 0,
    scroll: 0,
    startScroll: 0,
    tx: 0,
    ty: 0,
    /** Pointer position on screen (for drop targets outside the list). */
    px: NaN,
    py: NaN,
    targets: [] as { id: string; box: Box }[],
    target: null as string | null,
    gap: -1,
    depth: 0,
    frame: null as ReturnType<typeof requestAnimationFrame> | null,
  };
}

const DragContext = createContext<DragContextValue | null>(null);

export interface DragReorderOptions {
  items: DragItem[];
  /** Indent per depth level, in points. */
  indent: number;
  /** Left inset of a depth-0 row's content, for the drop line. */
  inset: number;
  enabled: boolean;
  listRef: RefObject<Scrollable | null>;
  /** Number of rows (from `index`) that move with the row: it and its deeper followers. */
  blockSize(index: number): number;
  /** The depth a drop at `gap` (among the rows without the dragged block) would get. */
  depthAt(dragIndex: number, gap: number, wantDepth: number): number;
  onDrop(dragIndex: number, gap: number, depth: number): void;
  /**
   * Dropping on a target outside the list (a project in the sidebar, see dropTargets.tsx).
   * Without it, those targets are ignored.
   */
  onDropOnTarget?(dragIndex: number, target: DropTargetInfo): void;
  /** The floating row's text, if not the item's label (e.g. "3 actions" for a selection). */
  dragLabel?(dragIndex: number): string;
}

export function useDragReorder(options: DragReorderOptions) {
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const [store] = useState(createPreviewStore);
  const [dragging, setDragging] = useState<ReadonlySet<string> | null>(null);
  const engineRef = useRef(newEngine());

  const ctx = useMemo<DragContextValue>(() => {
    const update = () => {
      if (!engineRef.current.active || !engineRef.current.wrapper || !engineRef.current.boxes.length) return;
      const o = latest.current;
      const fingerY = engineRef.current.anchor + engineRef.current.ty;
      const delta = engineRef.current.scroll - engineRef.current.startScroll;
      const rest: (Box | undefined)[] = [...engineRef.current.boxes.slice(0, engineRef.current.dragIndex), ...engineRef.current.boxes.slice(engineRef.current.dragIndex + engineRef.current.block)];
      let gap = 0;
      rest.forEach((b, j) => {
        if (b && b.y - delta + b.h / 2 < fingerY) gap = j + 1;
      });
      // Over a drop target outside the list (sidebar project)? Then that's where it goes.
      const e = engineRef.current;
      const hit = o.onDropOnTarget ? e.targets.find((tg) => e.px >= tg.box.x && e.px <= tg.box.x + tg.box.w && e.py >= tg.box.y && e.py <= tg.box.y + tg.box.h) : undefined;
      e.target = hit?.id ?? null;
      dropTargets.setHovered(e.target);
      const depth = o.depthAt(engineRef.current.dragIndex, gap, engineRef.current.startDepth + engineRef.current.tx / o.indent);
      engineRef.current.gap = gap;
      engineRef.current.depth = depth;
      const below = rest[gap];
      const above = rest[gap - 1];
      const lineWindowY = below ? below.y - delta : above ? above.y + above.h - delta : null;
      const ghostH = engineRef.current.boxes[engineRef.current.dragIndex]?.h ?? 44;
      const targetInfo = e.target ? dropTargets.info(e.target) : undefined;
      store.set({
        label: targetInfo ? `${engineRef.current.label}  →  ${targetInfo.label}` : engineRef.current.label,
        ghostY: fingerY - engineRef.current.wrapper.y - ghostH / 2,
        ghostH,
        lineY: lineWindowY === null || targetInfo ? null : lineWindowY - engineRef.current.wrapper.y,
        lineDepth: depth,
      });
      // Near the top or bottom edge of the list: keep scrolling while the pointer stays there
      // (not while it's over the sidebar).
      const w0 = engineRef.current.wrapper;
      const insideX = Number.isNaN(e.px) || (e.px >= w0.x && e.px <= w0.x + w0.w);
      const zone = !insideX || targetInfo ? 0 : fingerY < w0.y + EDGE ? -1 : fingerY > w0.y + w0.h - EDGE ? 1 : 0;
      if (zone && engineRef.current.frame === null) {
        const tick = () => {
          engineRef.current.frame = null;
          if (!engineRef.current.active) return;
          const y = engineRef.current.anchor + engineRef.current.ty;
          const w = engineRef.current.wrapper!;
          const inside = Number.isNaN(engineRef.current.px) || (engineRef.current.px >= w.x && engineRef.current.px <= w.x + w.w);
          const dir = !inside || engineRef.current.target ? 0 : y < w.y + EDGE ? -1 : y > w.y + w.h - EDGE ? 1 : 0;
          if (!dir) return;
          const next = Math.max(0, engineRef.current.scroll + dir * SCROLL_STEP);
          if (next !== engineRef.current.scroll) latest.current.listRef.current?.getScrollResponder()?.scrollTo({ y: next, animated: false });
          engineRef.current.frame = requestAnimationFrame(tick);
        };
        engineRef.current.frame = requestAnimationFrame(tick);
      }
    };

    const finish = () => {
      engineRef.current.active = false;
      if (engineRef.current.frame !== null) cancelAnimationFrame(engineRef.current.frame);
      engineRef.current.frame = null;
      engineRef.current.boxes = [];
      engineRef.current.targets = [];
      engineRef.current.target = null;
      dropTargets.setHovered(null);
      store.set(null);
      setDragging(null);
    };

    return {
      enabled: options.enabled,
      dragging,
      setWrapper(node) {
        engineRef.current.wrapperNode = node;
      },
      register(key, node) {
        if (node) engineRef.current.nodes.set(key, node);
        else engineRef.current.nodes.delete(key);
      },
      start(key) {
        const o = latest.current;
        const i = o.items.findIndex((it) => it.key === key);
        if (i < 0 || engineRef.current.active) return;
        engineRef.current.active = true;
        engineRef.current.dragIndex = i;
        engineRef.current.block = o.blockSize(i);
        engineRef.current.startDepth = o.items[i].depth;
        engineRef.current.label = o.dragLabel?.(i) ?? o.items[i].label;
        engineRef.current.tx = 0;
        engineRef.current.ty = 0;
        engineRef.current.px = NaN;
        engineRef.current.py = NaN;
        engineRef.current.targets = [];
        engineRef.current.target = null;
        engineRef.current.gap = -1;
        engineRef.current.startScroll = engineRef.current.scroll;
        setDragging(new Set(o.items.slice(i, i + engineRef.current.block).map((it) => it.key)));
        Promise.all([measure(engineRef.current.wrapperNode), ...o.items.map((it) => measure(engineRef.current.nodes.get(it.key)))]).then(([wrapper, ...boxes]) => {
          if (!engineRef.current.active || !wrapper || !boxes[i]) return;
          // Measured now, but the drag may have scrolled the list meanwhile: rebase on this moment.
          engineRef.current.startScroll = engineRef.current.scroll;
          engineRef.current.wrapper = wrapper;
          engineRef.current.boxes = boxes;
          engineRef.current.anchor = boxes[i]!.y + boxes[i]!.h / 2;
          update();
        });
        if (o.onDropOnTarget) {
          const candidates = dropTargets.list();
          Promise.all([measure(dropTargets.clip()), ...candidates.map((c) => measure(c.node))]).then(([clip, ...tboxes]) => {
            if (!engineRef.current.active) return;
            // Only the visible part of a target counts (the sidebar scrolls; rows can be out of sight).
            engineRef.current.targets = candidates.flatMap((c, k) => {
              const b = tboxes[k];
              if (!b) return [];
              const box = clip ? intersect(b, clip) : b;
              return box ? [{ id: c.id, box }] : [];
            });
            update();
          });
        }
      },
      move(tx, ty, x, y) {
        if (!engineRef.current.active) return;
        engineRef.current.tx = tx;
        engineRef.current.ty = ty;
        engineRef.current.px = x;
        engineRef.current.py = y;
        update();
      },
      end(commit) {
        if (!engineRef.current.active) return;
        const { dragIndex, gap, depth, target } = engineRef.current;
        const targetInfo = target ? dropTargets.info(target) : undefined;
        finish();
        if (!commit) return;
        if (targetInfo) latest.current.onDropOnTarget?.(dragIndex, targetInfo);
        else if (gap >= 0) latest.current.onDrop(dragIndex, gap, depth);
      },
    };
  }, [store, dragging, options.enabled]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    engineRef.current.scroll = e.nativeEvent.contentOffset.y;
    if (engineRef.current.active) ctx.move(engineRef.current.tx, engineRef.current.ty, engineRef.current.px, engineRef.current.py);
  };

  return { ctx, store, onScroll, indent: options.indent, inset: options.inset };
}

export type DragReorder = ReturnType<typeof useDragReorder>;

/** Wraps the list: provides the drag context and draws the floating row and the drop line. */
export function DragArea({ dnd, children }: { dnd: DragReorder; children: ReactNode }) {
  return (
    <DragContext.Provider value={dnd.ctx}>
      <View ref={(node) => dnd.ctx.setWrapper(node as unknown as Measurable | null)} style={styles.area} collapsable={false}>
        {children}
        <DragOverlay dnd={dnd} />
      </View>
    </DragContext.Provider>
  );
}

function DragOverlay({ dnd }: { dnd: DragReorder }) {
  const t = useTheme();
  const p = useSyncExternalStore(dnd.store.subscribe, dnd.store.get, dnd.store.get);
  if (!p) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {p.lineY !== null && (
        <View style={[styles.line, { top: p.lineY - 1, left: dnd.inset + p.lineDepth * dnd.indent, backgroundColor: t.accent }]}>
          <View style={[styles.lineDot, { borderColor: t.accent, backgroundColor: t.surface }]} />
        </View>
      )}
      <View style={[styles.ghost, { top: p.ghostY, minHeight: p.ghostH, backgroundColor: t.surface, borderColor: t.accent }]}>
        <Icon name="reorder-three" size={18} color={t.accent} />
        <Text numberOfLines={1} style={[styles.ghostText, { color: t.text }]}>
          {p.label}
        </Text>
      </View>
    </View>
  );
}

/** A row's measurable container; dims the rows being dragged. */
export function DragRow({ itemKey, children }: { itemKey: string; children: ReactNode }) {
  const ctx = useContext(DragContext);
  const dim = !!ctx?.dragging?.has(itemKey);
  return (
    <View
      ref={(node) => ctx?.register(itemKey, node as unknown as Measurable | null)}
      collapsable={false}
      // Dim the row as one layer, or what's beneath it (swipe buttons) shows through on Android.
      needsOffscreenAlphaCompositing={dim}
      style={dim && styles.dim}
    >
      {children}
    </View>
  );
}

/** The ≡ handle that starts a drag. Renders nothing outside a reorderable list. */
export function DragHandle({ itemKey, label }: { itemKey: string; label: string }) {
  const ctx = useContext(DragContext);
  if (!ctx?.enabled) return null;
  return <ActiveDragHandle ctx={ctx} itemKey={itemKey} label={label} />;
}

function ActiveDragHandle({ ctx, itemKey, label }: { ctx: DragContextValue; itemKey: string; label: string }) {
  const t = useTheme();
  const pan = usePanGesture({
    // Plain JS callbacks: the drag only moves an overlay and never re-renders the list.
    runOnJS: true,
    disableReanimated: true,
    minDistance: 2,
    testID: `drag-${itemKey}`,
    onActivate: () => ctx.start(itemKey),
    onUpdate: (e) => ctx.move(e.translationX, e.translationY, e.absoluteX, e.absoluteY),
    onDeactivate: (e) => ctx.end(!e.canceled),
    onFinalize: () => ctx.end(false),
  });
  return (
    <GestureDetector gesture={pan}>
      {/* A Pressable so that tapping the handle doesn't also press the row. */}
      <Pressable
        onPress={() => {}}
        accessibilityLabel={`Reorder ${label}`}
        accessibilityHint="Drag up or down to move it, or sideways to indent or outdent"
        hitSlop={8}
        style={[styles.handle, Platform.OS === 'web' && styles.webHandle]}
      >
        <Icon name="reorder-three" size={20} color={t.textTertiary} />
      </Pressable>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1 },
  dim: { opacity: 0.35 },
  handle: { paddingHorizontal: 4, paddingTop: 1, alignSelf: 'flex-start' },
  webHandle: { cursor: 'grab', userSelect: 'none' } as object,
  line: { position: 'absolute', right: 12, height: 2, borderRadius: 1 },
  lineDot: { position: 'absolute', left: -5, top: -4, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  ghost: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1.5,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    opacity: 0.96,
  },
  ghostText: { flex: 1, fontSize: font.body, fontWeight: '500' },
});
