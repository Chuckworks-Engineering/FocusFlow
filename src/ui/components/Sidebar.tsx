import { router, usePathname } from 'expo-router';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ops from '../../domain/ops';
import { perspectiveCount } from '../../domain/customPerspectives';
import { compareByOrder } from '../../domain/order';
import { badgeCounts, collapseLibrary, libraryRows, PERSPECTIVES, type PerspectiveId } from '../../domain/perspectives';
import { useActiveFocus, useIndex, useStore } from '../../store/useStore';
import { useSync } from '../../sync/controller';
import { confirm } from '../confirm';
import { deleteProjectAsk } from '../projectActions';
import { goToRoot, openProjectInfo } from '../nav';
import { NameModal } from './Fields';
import { MenuButton } from './MenuButton';
import { HoverPressable, Icon, IconButton, type IconName, noOutline, useIsWide } from '../primitives';
import { perspectiveIcon } from '../perspectiveStyle';
import { font, radius, space, useTheme } from '../theme';
import { DropTarget, DropTargetClip } from '../dnd/dropTargets';
import { setFolderProjectsHold, toggleOnHoldAction } from '../projectQuickActions';

/** A count next to a view; `onPress` makes it a button of its own (the red overdue count). */
type Badge = { n: number; color?: string; onPress?: () => void };

export function PerspectiveList({ compact, onNavigate }: { compact: boolean; onNavigate?: () => void }) {
  const t = useTheme();
  const index = useIndex();
  const path = usePathname();
  const badges = useMemo(() => badgeCounts(index), [index]);
  const library = useMemo(() => libraryRows(index, 'remaining'), [index]);
  const custom = useMemo(
    () =>
      Object.values(index.db.perspectives)
        .sort(compareByOrder)
        .map((p) => ({ p, count: perspectiveCount(index, p) })),
    [index],
  );

  // A red count (something overdue) opens Forecast's Past: every overdue action.
  const showOverdue = () => {
    useStore.getState().setForecastCalendar(false);
    const href = '/forecast?date=past';
    if (compact) goToRoot(href);
    else router.push(href as never);
    onNavigate?.();
  };

  const badgeFor = (id: PerspectiveId): Badge | null => {
    switch (id) {
      case 'inbox':
        return badges.inbox ? { n: badges.inbox } : null;
      case 'today':
        if (!badges.today) return null;
        return badges.todayOverdue ? { n: badges.today, color: t.overdue, onPress: showOverdue } : { n: badges.today, color: t.perspective.today };
      case 'flagged':
        return badges.flagged ? { n: badges.flagged, color: t.flag } : null;
      case 'forecast':
        if (!badges.forecast) return null;
        return badges.forecastOverdue ? { n: badges.forecast, color: t.overdue, onPress: showOverdue } : { n: badges.forecast, color: t.dueSoon };
      case 'review':
        return badges.review ? { n: badges.review, color: t.perspective.review } : null;
      default:
        return null;
    }
  };

  // Settings → Appearance can turn the menu's icons off (a text-only menu).
  const menuIcons = useStore((s) => s.menuIcons);
  /** `icon` undefined: a perspective without one (a blank space keeps labels aligned). */
  const item = (key: string, href: string, label: string, icon: IconName | undefined, color: string, badge: Badge | null, depth = 0) => {
    const active = path === href || (href !== '/' && path.startsWith(`${href}/`));
    return (
      <HoverPressable
        key={key}
        onPress={() => {
          if (compact) goToRoot(href);
          else router.push(href as never);
          onNavigate?.();
        }}
        style={[
          styles.item,
          compact ? styles.itemCompact : styles.itemLarge,
          { paddingLeft: (compact ? space.sm : space.lg) + depth * 16 },
          active && compact && { backgroundColor: t.selection },
        ]}
        hoverStyle={{ backgroundColor: active && compact ? t.selection : t.hover }}
        accessibilityRole="link"
        accessibilityState={{ selected: active }}
      >
        {menuIcons && (
          <View style={[styles.iconWrap, !compact && !!icon && { backgroundColor: `${color}1F` }]}>
            {icon && <Icon name={icon} size={compact ? 17 : 20} color={color} />}
          </View>
        )}
        <Text numberOfLines={1} style={[compact ? styles.labelCompact : styles.labelLarge, { color: t.text }]}>
          {label}
        </Text>
        {badge?.onPress ? (
          <Pressable onPress={badge.onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${badge.n}, show overdue actions`} testID={`overdue-badge-${key}`}>
            <Text style={[styles.badge, { color: badge.color }]}>{badge.n}</Text>
          </Pressable>
        ) : (
          badge && <Text style={[styles.badge, { color: badge.color ?? t.textSecondary }]}>{badge.n}</Text>
        )}
        {!compact && <Icon name="chevron-forward" size={16} color={t.textTertiary} />}
      </HoverPressable>
    );
  };

  const collapsed = useStore((s) => s.collapsed);
  const perspectivesOpen = !collapsed['section:perspectives'];
  const libraryOpen = !collapsed['section:library'];
  const toolsOpen = !collapsed['section:tools'];
  // Rows inside a collapsed folder are hidden; the folder shows how many projects it holds instead.
  const { visibleLibrary, hiddenCounts } = useMemo(() => {
    const { rows, hiddenProjects } = collapseLibrary(library, (id) => !!collapsed[`folder:${id}`]);
    return { visibleLibrary: rows, hiddenCounts: hiddenProjects };
  }, [library, collapsed]);
  const noteCount = Object.keys(index.db.notes).length;
  // The sidebar's Inbox and projects take actions dragged out of a list; the phone menu doesn't
  // (it's closed while you drag).
  const dropEnabled = !onNavigate;

  return (
    <View>
      {compact && <SearchField inDrawer={!!onNavigate} onNavigate={onNavigate} />}
      {PERSPECTIVES.map((p) =>
        p.id === 'inbox' ? (
          // Actions dragged from a list can be dropped here (wide layout only, not the phone menu).
          <DropTarget key={p.id} id="inbox" projectId={null} label="Inbox" enabled={dropEnabled}>
            {item(p.id, `/${p.id}`, p.title, p.icon as IconName, t.perspective[p.id], badgeFor(p.id))}
          </DropTarget>
        ) : (
          item(p.id, `/${p.id}`, p.title, p.icon as IconName, t.perspective[p.id], badgeFor(p.id))
        ),
      )}
      {!compact && item('search', '/search', 'Search', 'search', t.perspective.search, null)}
      <SectionHeader id="section:perspectives" label="PERSPECTIVES" open={perspectivesOpen} inset={!compact} />
      {perspectivesOpen && (
        <>
          {custom.map(({ p, count }) =>
            item(`cp:${p.id}`, `/perspective/${p.id}`, p.title || 'Untitled', perspectiveIcon(p.icon), p.color, count ? { n: count } : null),
          )}
          {item('cp:new', '/perspective-edit/new', 'New Perspective…', 'add-circle-outline', t.textTertiary, null)}
        </>
      )}
      <SectionHeader id="section:library" label="LIBRARY" open={libraryOpen} inset={!compact} add={<LibraryAddMenu onNavigate={onNavigate} />} />
      {libraryOpen && library.length === 0 && (
        <Text style={[styles.emptyLibrary, { color: t.textTertiary }, !compact && { marginLeft: space.lg }]}>No projects yet. Use + to add one.</Text>
      )}
      {libraryOpen && library.length > 0 && (
        <>
          {visibleLibrary.map((row) => {
            if (row.kind === 'folder') {
              const f = index.db.folders[row.folderId];
              const open = !collapsed[`folder:${f.id}`];
              return (
                <View key={row.key} style={[styles.folder, { paddingLeft: (compact ? space.sm : space.lg) + row.depth * 16 }]}>
                  <Pressable
                    onPress={() => useStore.getState().toggleCollapsed(`folder:${f.id}`)}
                    style={styles.folderToggle}
                    accessibilityRole="button"
                    accessibilityLabel={`${open ? 'Collapse' : 'Expand'} folder ${f.title || 'Untitled Folder'}`}
                    accessibilityState={{ expanded: open }}
                    hitSlop={4}
                  >
                    <Icon name={open ? 'chevron-down' : 'chevron-forward'} size={12} color={t.textTertiary} />
                    {menuIcons && <Icon name={open ? 'folder-open-outline' : 'folder-outline'} size={14} color={t.textTertiary} />}
                    <Text style={[styles.folderLabel, { color: t.textSecondary }]} numberOfLines={1}>
                      {f.title}
                    </Text>
                    {!open && hiddenCounts.get(f.id) ? (
                      <Text style={[styles.folderCount, { color: t.textTertiary }]} accessibilityLabel={`${hiddenCounts.get(f.id)} projects inside`}>
                        {hiddenCounts.get(f.id)}
                      </Text>
                    ) : null}
                  </Pressable>
                  <LibraryMenu kind="folder" id={f.id} title={f.title || 'Untitled Folder'} onNavigate={onNavigate} />
                </View>
              );
            }
            if (row.kind !== 'project') return null;
            const p = index.db.projects[row.projectId];
            const info = index.projectInfo(p.id);
            return (
              <View key={row.key} style={styles.libraryRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <DropTarget id={`project:${p.id}`} projectId={p.id} label={p.title || 'Untitled Project'} enabled={dropEnabled}>
                    {item(
                      row.key,
                      `/project/${p.id}`,
                      p.title || 'Untitled Project',
                      p.status === 'onHold' ? 'pause-circle-outline' : p.type === 'singleActions' ? 'albums-outline' : 'ellipse-outline',
                      info.overdue ? t.overdue : t.perspective.projects,
                      info.availableCount ? { n: info.availableCount } : null,
                      row.depth,
                    )}
                  </DropTarget>
                </View>
                <LibraryMenu kind="project" id={p.id} title={p.title || 'Untitled Project'} onNavigate={onNavigate} />
              </View>
            );
          })}
        </>
      )}
      <SectionHeader id="section:tools" label="TOOLS" open={toolsOpen} inset={!compact} />
      {toolsOpen && item('tool:notes', '/notes', 'Notes', 'document-text-outline', t.accent, noteCount ? { n: noteCount } : null)}
    </View>
  );
}

/** The ⋯ menu on a project or folder in the library. */
function LibraryMenu({ kind, id, title, onNavigate }: { kind: 'project' | 'folder'; id: string; title: string; onNavigate?: () => void }) {
  const wide = useIsWide();
  const path = usePathname();
  const focus = useStore((s) => s.focus);
  const [naming, setNaming] = useState<null | 'rename' | 'newProject'>(null);
  const projectStatus = useStore((st) => (kind === 'project' ? st.db.projects[id]?.status : undefined));
  // For a folder: whether it holds active or on-hold projects (sub-folders included).
  const folderDb = useStore((st) => (kind === 'folder' ? st.db : null));
  const folderCounts = useMemo(() => {
    if (!folderDb) return { active: 0, onHold: 0 };
    const ids = ops.projectsUnderFolder(folderDb, id);
    return { active: ids.filter((x) => folderDb.projects[x].status === 'active').length, onHold: ids.filter((x) => folderDb.projects[x].status === 'onHold').length };
  }, [folderDb, id]);
  const s = useStore.getState;
  const focusedOnThis =
    !!focus &&
    (kind === 'project'
      ? focus.folderIds.length === 0 && focus.projectIds.length === 1 && focus.projectIds[0] === id
      : focus.projectIds.length === 0 && focus.folderIds.length === 1 && focus.folderIds[0] === id);
  const toggleFocus = () =>
    s().setFocus(
      focusedOnThis
        ? null
        : { projectIds: kind === 'project' ? [id] : [], folderIds: kind === 'folder' ? [id] : [], includeInbox: focus?.includeInbox ?? true },
    );

  const items =
    kind === 'project'
      ? [
          {
            label: 'Project info',
            icon: 'information-circle-outline' as const,
            onPress: () => {
              onNavigate?.();
              openProjectInfo(id, wide);
            },
          },
          { label: focusedOnThis ? 'Leave focus' : 'Focus on this project', icon: 'scan-outline' as const, onPress: toggleFocus },
          { label: 'Mark reviewed', icon: 'checkmark-circle-outline' as const, onPress: () => s().commit((db) => ops.markReviewed(db, id)) },
          ...(projectStatus === 'active' || projectStatus === 'onHold'
            ? [
                {
                  label: projectStatus === 'onHold' ? 'Resume project' : 'Put on hold',
                  icon: projectStatus === 'onHold' ? ('play-circle-outline' as const) : ('pause-circle-outline' as const),
                  onPress: () => toggleOnHoldAction(id),
                },
              ]
            : []),
          { label: 'Rename…', icon: 'create-outline' as const, onPress: () => setNaming('rename') },
          {
            label: 'Delete project…',
            icon: 'trash-outline' as const,
            destructive: true,
            onPress: () => void deleteProjectAsk(id, { openPath: path }),
          },
        ]
      : [
          { label: 'New project in folder…', icon: 'add-circle-outline' as const, onPress: () => setNaming('newProject') },
          ...(folderCounts.active
            ? [{ label: 'Put all projects on hold', icon: 'pause-circle-outline' as const, onPress: () => setFolderProjectsHold(id, true) }]
            : []),
          ...(folderCounts.onHold
            ? [{ label: 'Resume all projects', icon: 'play-circle-outline' as const, onPress: () => setFolderProjectsHold(id, false) }]
            : []),
          { label: focusedOnThis ? 'Leave focus' : 'Focus on this folder', icon: 'scan-outline' as const, onPress: toggleFocus },
          { label: 'Rename…', icon: 'create-outline' as const, onPress: () => setNaming('rename') },
          {
            label: 'Delete folder…',
            icon: 'trash-outline' as const,
            destructive: true,
            onPress: async () => {
              if (!(await confirm('Delete folder?', `“${title}” is deleted; its projects and sub-folders move up a level. You can undo it until the app restarts.`, 'Delete', true))) return;
              s().commit((db) => ops.deleteFolder(db, id));
            },
          },
        ];

  return (
    <>
      <MenuButton label={`Actions for ${title}`} items={items} />
      <NameModal
        visible={naming !== null}
        title={naming === 'newProject' ? `New project in ${title}` : kind === 'project' ? 'Rename project' : 'Rename folder'}
        initial={naming === 'rename' ? title : ''}
        confirmLabel={naming === 'newProject' ? 'Create' : 'Save'}
        onClose={() => setNaming(null)}
        onSubmit={(name) => {
          if (naming === 'newProject') {
            const pid = s().addProject({ title: name, folderId: id });
            onNavigate?.();
            router.push({ pathname: '/project/[id]', params: { id: pid } });
          } else if (kind === 'project') s().commit((db) => ops.updateProject(db, id, { title: name }));
          else s().commit((db) => ops.updateFolder(db, id, { title: name }));
        }}
      />
    </>
  );
}

/** A collapsible group label ("PERSPECTIVES", "LIBRARY") with an optional add button. */
function SectionHeader({ id, label, open, inset, add }: { id: string; label: string; open: boolean; inset: boolean; add?: React.ReactNode }) {
  const t = useTheme();
  const name = label.charAt(0) + label.slice(1).toLowerCase();
  return (
    <View style={[styles.groupRow, inset && { marginLeft: space.lg - space.sm }]}>
      <Pressable
        onPress={() => useStore.getState().toggleCollapsed(id)}
        style={styles.groupToggle}
        accessibilityRole="button"
        accessibilityLabel={`${open ? 'Collapse' : 'Expand'} ${name}`}
        accessibilityState={{ expanded: open }}
        hitSlop={4}
      >
        <Icon name={open ? 'chevron-down' : 'chevron-forward'} size={12} color={t.textTertiary} />
        <Text style={[styles.groupLabel, { color: t.textTertiary }]}>{label}</Text>
      </Pressable>
      {add}
    </View>
  );
}

/** "+" next to LIBRARY: new project or folder. */
function LibraryAddMenu({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTheme();
  const [menu, setMenu] = useState(false);
  // The kind is kept after closing, so the dialog's title doesn't change while it fades out.
  const [kind, setKind] = useState<'project' | 'folder'>('project');
  const [naming, setNaming] = useState(false);
  const choose = (k: 'project' | 'folder') => {
    setMenu(false);
    setKind(k);
    setNaming(true);
  };
  return (
    <>
      <IconButton name="add" label="Add to library" size={16} onPress={() => setMenu(true)} />
      <Modal visible={menu} transparent animationType="fade" onRequestClose={() => setMenu(false)} statusBarTranslucent navigationBarTranslucent>
        <Pressable style={styles.menuBackdrop} onPress={() => setMenu(false)}>
          <View style={[styles.menu, { backgroundColor: t.surface, borderColor: t.border }]}>
            {(
              [
                ['project', 'New project', 'add-circle-outline'],
                ['folder', 'New folder', 'folder-open-outline'],
              ] as const
            ).map(([k, label, icon]) => (
              <HoverPressable
                key={k}
                onPress={() => choose(k)}
                style={styles.menuItem}
                hoverStyle={{ backgroundColor: t.hover }}
                accessibilityRole="menuitem"
                accessibilityLabel={label}
              >
                <Icon name={icon} size={18} color={t.textSecondary} />
                <Text style={{ color: t.text, fontSize: font.body }}>{label}</Text>
              </HoverPressable>
            ))}
          </View>
        </Pressable>
      </Modal>
      <NameModal
        visible={naming}
        title={kind === 'folder' ? 'New Folder' : 'New Project'}
        confirmLabel="Create"
        onClose={() => setNaming(false)}
        onSubmit={(name) => {
          const s = useStore.getState();
          if (kind === 'folder') s.commit((db) => ops.createFolder(db, name)[0]);
          else {
            const id = s.addProject({ title: name });
            onNavigate?.();
            router.push({ pathname: '/project/[id]', params: { id } });
          }
        }}
      />
    </>
  );
}

/**
 * Search at the top of the sidebar. On wide screens it's a real field that
 * shows results on the Search screen as you type; in the phone drawer it
 * opens the Search screen.
 */
function SearchField({ inDrawer, onNavigate }: { inDrawer: boolean; onNavigate?: () => void }) {
  const t = useTheme();
  const path = usePathname();
  const q = useStore((s) => s.searchQuery);
  const box = [styles.search, { backgroundColor: t.surface, borderColor: t.border }];
  if (inDrawer) {
    return (
      <Pressable
        onPress={() => {
          onNavigate?.();
          goToRoot('/search');
        }}
        style={box}
        accessibilityRole="search"
        accessibilityLabel="Search"
      >
        <Icon name="search" size={16} color={t.textTertiary} />
        <Text style={{ color: t.textTertiary, fontSize: font.body - 1 }}>Search</Text>
      </Pressable>
    );
  }
  return (
    <View style={box}>
      <Icon name="search" size={16} color={t.textTertiary} />
      <TextInput
        value={q}
        onChangeText={(searchQuery) => {
          useStore.getState().setUI({ searchQuery });
          if (path !== '/search') router.push('/search');
        }}
        placeholder="Search"
        placeholderTextColor={t.textTertiary}
        accessibilityLabel="Search"
        style={[styles.searchInput, { color: t.text }, noOutline]}
      />
      {!!q && (
        <Pressable onPress={() => useStore.getState().setUI({ searchQuery: '' })} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
          <Icon name="close-circle" size={16} color={t.textTertiary} />
        </Pressable>
      )}
    </View>
  );
}

export function Sidebar() {
  const t = useTheme();
  const store = useStore.getState();
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const focused = !!useActiveFocus();
  return (
    <View style={[styles.sidebar, { backgroundColor: t.sidebar, borderRightColor: t.border }]}>
      <View style={styles.brand}>
        <View style={[styles.logo, { backgroundColor: t.accent }]}>
          <Icon name="checkmark" size={14} color={t.accentText} />
        </View>
        <Text style={[styles.brandText, { color: t.text }]}>FocusFlow</Text>
      </View>
      <DropTargetClip style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: space.sm, paddingBottom: space.lg }}>
          <PerspectiveList compact />
        </ScrollView>
      </DropTargetClip>
      <View style={[styles.footer, { borderTopColor: t.border }]}>
        <IconButton name="add-circle-outline" label="Quick entry (Q)" onPress={() => store.setUI({ quickEntryOpen: true })} color={t.accent} />
        <IconButton
          name={focused ? 'scan' : 'scan-outline'}
          label="Focus (Shift+F)"
          color={focused ? t.accent : undefined}
          onPress={() => store.setUI({ focusPickerOpen: true })}
        />
        <IconButton name="arrow-undo" label="Undo" onPress={store.undo} disabled={!canUndo} />
        <IconButton name="arrow-redo" label="Redo" onPress={store.redo} disabled={!canRedo} />
        <View style={{ flex: 1 }} />
        <IconButton name="help-circle-outline" label="Keyboard shortcuts (?)" onPress={() => store.setUI({ shortcutsOpen: true })} />
      </View>
      <View style={[styles.bottomRows, { borderTopColor: t.border }]}>
        <SyncRow />
        <FooterRow icon="settings-outline" label="Settings" href="/settings" />
      </View>
    </View>
  );
}

function FooterRow({ icon, label, detail, href, color }: { icon: IconName; label: string; detail?: string; href: string; color?: string }) {
  const t = useTheme();
  const menuIcons = useStore((s) => s.menuIcons);
  const path = usePathname();
  const active = path === href;
  return (
    <HoverPressable
      onPress={() => router.push(href as never)}
      style={[styles.footerRow, active && { backgroundColor: t.selection }]}
      hoverStyle={{ backgroundColor: active ? t.selection : t.hover }}
      accessibilityRole="link"
      accessibilityLabel={detail ? `${label}: ${detail}` : label}
    >
      {menuIcons && <Icon name={icon} size={17} color={color ?? t.textSecondary} />}
      <Text style={{ color: t.text, fontSize: font.body - 1, flex: 1 }}>{label}</Text>
      {!!detail && (
        <Text numberOfLines={1} style={{ color: color ?? t.textTertiary, fontSize: font.small, flexShrink: 1 }}>
          {detail}
        </Text>
      )}
    </HoverPressable>
  );
}

/** Sync status at a glance; opens the Sync screen. */
function SyncRow() {
  const t = useTheme();
  const phase = useSync((s) => s.phase);
  const detail = phase === 'off' ? 'Off' : phase === 'syncing' ? 'Syncing…' : phase === 'error' ? 'Failed' : phase === 'offline' ? 'Offline' : 'On';
  const name =
    phase === 'off' ? 'cloud-offline-outline' : phase === 'error' ? 'alert-circle-outline' : phase === 'syncing' ? 'sync' : phase === 'offline' ? 'cloud-outline' : 'cloud-done-outline';
  // Offline (server not reachable, e.g. away from home) is neutral; only real problems are red.
  const color = phase === 'error' ? t.overdue : phase === 'off' || phase === 'offline' ? undefined : t.accent;
  return <FooterRow icon={name} label="Sync" detail={detail} href="/sync" color={color} />;
}

const styles = StyleSheet.create({
  sidebar: { width: 250, borderRightWidth: StyleSheet.hairlineWidth },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.md },
  logo: { width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  brandText: { fontSize: font.heading, fontWeight: '700' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.sm },
  itemCompact: { paddingVertical: 6, paddingRight: space.sm },
  itemLarge: { paddingVertical: 12, paddingRight: space.lg, borderRadius: 0 },
  iconWrap: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginVertical: -4 },
  labelCompact: { flex: 1, fontSize: font.body - 1 },
  labelLarge: { flex: 1, fontSize: font.body + 1, fontWeight: '500' },
  badge: { fontSize: font.small, fontWeight: '600' },
  groupRow: { flexDirection: 'row', alignItems: 'center', marginTop: space.md, marginBottom: 2, marginLeft: 2 },
  groupToggle: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, paddingLeft: 4 },
  groupLabel: { fontSize: font.tiny, fontWeight: '700', letterSpacing: 0.8 },
  emptyLibrary: { fontSize: font.small, paddingHorizontal: space.sm, paddingVertical: 6 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 7, marginBottom: space.sm },
  searchInput: { flex: 1, fontSize: font.body - 1, padding: 0 },
  bottomRows: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.sm, paddingVertical: 4 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, paddingHorizontal: space.sm, borderRadius: radius.sm },
  menuBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)', justifyContent: 'center', alignItems: 'center', padding: space.xl },
  menu: { width: '100%', maxWidth: 280, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, paddingVertical: space.sm },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: space.lg, paddingVertical: 12 },
  folder: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 8, paddingBottom: 2 },
  folderLabel: { fontSize: font.small, fontWeight: '600', flexShrink: 1 },
  folderToggle: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  folderCount: { fontSize: font.tiny, marginLeft: 'auto', paddingRight: 4 },
  libraryRow: { flexDirection: 'row', alignItems: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth },
});
