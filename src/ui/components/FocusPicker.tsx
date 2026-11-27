import { useMemo } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { describeFocus, EMPTY_FOCUS, type Focus, pruneFocus, toggleId } from '../../domain/focus';
import { libraryRows } from '../../domain/perspectives';
import type { ID } from '../../domain/types';
import { useActiveFocus, useFullIndex, useStore } from '../../store/useStore';
import { Button, HoverPressable, Icon, useIsWide } from '../primitives';
import { font, radius, space, useTheme } from '../theme';
import { useResettable } from '../useResettable';

/** Choose the projects/folders the whole app is limited to. */
export function FocusPicker() {
  const t = useTheme();
  const open = useStore((s) => s.focusPickerOpen);
  const active = useActiveFocus();
  const index = useFullIndex();
  const [draft, setDraft] = useResettable<Focus>(active ?? EMPTY_FOCUS, `${open}`);
  const rows = useMemo(() => libraryRows(index, 'remaining'), [index]);
  const close = () => useStore.getState().setUI({ focusPickerOpen: false });

  // A row is implied (shown checked, not toggleable) when a parent folder is selected.
  const impliedBy = (folderId: ID | null): boolean => {
    let cur = folderId;
    let guard = 0;
    while (cur && guard++ < 64) {
      if (draft.folderIds.includes(cur)) return true;
      cur = index.db.folders[cur]?.parentId ?? null;
    }
    return false;
  };

  const apply = () => {
    useStore.getState().setFocus(pruneFocus(index.db, draft));
    close();
  };
  const hasSelection = draft.projectIds.length + draft.folderIds.length > 0;

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={[styles.sheet, { backgroundColor: t.surface, borderColor: t.border }]} onPress={() => {}}>
          <View style={styles.titleRow}>
            <Icon name="scan" size={20} color={t.accent} />
            <Text style={[styles.title, { color: t.text }]}>Focus</Text>
          </View>
          <Text style={[styles.help, { color: t.textSecondary }]}>
            Show only the chosen folders and projects everywhere in the app. Your other items aren’t changed, just hidden until you leave focus.
          </Text>
          <ScrollView style={styles.list}>
            {rows.length === 0 && <Text style={[styles.help, { color: t.textTertiary }]}>No projects yet.</Text>}
            {rows.map((row) => {
              if (row.kind !== 'folder' && row.kind !== 'project') return null;
              const isFolder = row.kind === 'folder';
              const id = isFolder ? row.folderId : row.projectId;
              const parentFolder = isFolder ? index.db.folders[id]?.parentId ?? null : index.db.projects[id]?.folderId ?? null;
              const implied = impliedBy(parentFolder);
              const checked = implied || (isFolder ? draft.folderIds.includes(id) : draft.projectIds.includes(id));
              const label = isFolder ? index.db.folders[id]?.title : index.db.projects[id]?.title || 'Untitled Project';
              return (
                <HoverPressable
                  key={row.key}
                  disabled={implied}
                  onPress={() =>
                    setDraft(
                      isFolder ? { ...draft, folderIds: toggleId(draft.folderIds, id) } : { ...draft, projectIds: toggleId(draft.projectIds, id) },
                    )
                  }
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked, disabled: implied }}
                  accessibilityLabel={`${isFolder ? 'Folder' : 'Project'} ${label}`}
                  style={[styles.row, { paddingLeft: space.sm + row.depth * 20 }]}
                  hoverStyle={{ backgroundColor: t.hover }}
                >
                  <Icon
                    name={checked ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={checked ? (implied ? t.textTertiary : t.accent) : t.textTertiary}
                  />
                  <Icon name={isFolder ? 'folder-outline' : 'ellipse-outline'} size={15} color={t.perspective.projects} />
                  <Text style={{ color: implied ? t.textSecondary : t.text, fontSize: font.body, fontWeight: isFolder ? '600' : '400', flex: 1 }} numberOfLines={1}>
                    {label}
                  </Text>
                </HoverPressable>
              );
            })}
          </ScrollView>
          <View style={styles.inboxRow}>
            <Text style={{ color: t.text, fontSize: font.body, flex: 1 }}>Keep showing the Inbox</Text>
            <Switch
              value={draft.includeInbox}
              onValueChange={(includeInbox) => setDraft({ ...draft, includeInbox })}
              trackColor={{ true: t.accent, false: t.border }}
              accessibilityLabel="Keep showing the Inbox"
            />
          </View>
          <View style={styles.buttons}>
            {active && (
              <View style={{ marginRight: 'auto' }}>
                <Button
                  title="Leave focus"
                  icon="close-circle-outline"
                  onPress={() => {
                    useStore.getState().setFocus(null);
                    close();
                  }}
                />
              </View>
            )}
            <Button title="Cancel" onPress={close} />
            <Button title="Focus" kind="primary" icon="scan-outline" onPress={apply} disabled={!hasSelection} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Shown under screen titles while focused: what's in focus, tap to change, × to leave. */
export function FocusPill() {
  const t = useTheme();
  const wide = useIsWide();
  const focus = useActiveFocus();
  const db = useStore((s) => s.db);
  if (!focus) return null;
  return (
    <View style={[styles.pill, { backgroundColor: `${t.accent}1A`, borderColor: `${t.accent}55` }]}>
      <Pressable
        onPress={() => useStore.getState().setUI({ focusPickerOpen: true })}
        accessibilityRole="button"
        accessibilityLabel={`Focused on ${describeFocus(db, focus)}. Change focus`}
        style={styles.pillMain}
      >
        <Icon name="scan" size={14} color={t.accent} />
        <Text numberOfLines={1} style={{ color: t.accent, fontSize: font.small, fontWeight: '600', flexShrink: 1 }}>
          {wide ? 'Focused on ' : 'Focus: '}
          {describeFocus(db, focus)}
          {focus.includeInbox ? '' : ' (no Inbox)'}
        </Text>
      </Pressable>
      <Pressable onPress={() => useStore.getState().setFocus(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Leave focus">
        <Icon name="close" size={14} color={t.accent} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center', padding: space.lg },
  sheet: { width: '100%', maxWidth: 480, maxHeight: '90%', borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: space.sm },
  title: { fontSize: font.heading, fontWeight: '700' },
  help: { fontSize: font.small, lineHeight: 19, marginBottom: space.sm },
  list: { maxHeight: 360, marginHorizontal: -space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingRight: space.sm, borderRadius: radius.sm },
  inboxRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, flexWrap: 'wrap' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: space.sm,
  },
  pillMain: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
});
