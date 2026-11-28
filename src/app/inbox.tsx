import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { actionCount, inboxSections, OUTLINE_SORTS } from '../domain/perspectives';
import { useFilter, useIndex, useSort, useStore } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { Button, HoverPressable, Icon, IconButton } from '../ui/primitives';
import { font, radius, space, useTheme } from '../ui/theme';

/** Number of Inbox actions still to sort (remaining, top-level). */
function useInboxCount(): number {
  const index = useIndex();
  return useMemo(() => index.inboxRoots.filter((t) => index.status(t.id).remaining).length, [index]);
}

function ProcessBanner({ count }: { count: number }) {
  const t = useTheme();
  return (
    <View style={[styles.banner, { backgroundColor: `${t.perspective.inbox}12`, borderColor: `${t.perspective.inbox}44` }]}>
      <View style={[styles.bannerIcon, { backgroundColor: `${t.perspective.inbox}22` }]}>
        <Icon name="list" size={18} color={t.perspective.inbox} />
      </View>
      <View style={{ flex: 1, gap: space.sm }}>
        <Text style={{ color: t.text, fontSize: font.body, lineHeight: 21 }}>
          You have {count} {count === 1 ? 'item' : 'items'} to sort through. Deciding where each one belongs keeps the Inbox clear.
        </Text>
        <View style={{ alignSelf: 'flex-start' }}>
          <Button title="Start" kind="primary" onPress={() => router.push('/process')} />
        </View>
      </View>
      <Pressable onPress={() => useStore.getState().dismissInboxBanner(count)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Dismiss">
        <Icon name="close" size={18} color={t.textTertiary} />
      </Pressable>
    </View>
  );
}

export default function Inbox() {
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('inbox');
  const collapsed = useStore((s) => s.collapsed);
  const dismissedAt = useStore((s) => s.inboxBannerDismissedAt);
  const count = useInboxCount();
  const sort = useSort('inbox', 'manual');
  const sections = useMemo(() => inboxSections(index, filter, new Set(Object.keys(collapsed)), sort), [index, filter, collapsed, sort]);
  // Shown again once the Inbox grows past the size it had when dismissed.
  const showBanner = count > 0 && (dismissedAt === null || count > dismissedAt);
  return (
    <Screen
      title="Inbox"
      icon="file-tray"
      color={t.perspective.inbox}
      filter={filter}
      onFilter={(f) => useStore.getState().setFilter('inbox', f)}
      sort={sort}
      sortOptions={OUTLINE_SORTS}
      onSort={(x) => useStore.getState().setSort('inbox', x)}
      count={actionCount(index, sections)}
      help="inbox"
      actions={
        <>
          {count > 0 && (
            <HoverPressable
              onPress={() => router.push('/process')}
              style={[styles.processChip, { backgroundColor: `${t.perspective.inbox}1A` }]}
              hoverStyle={{ opacity: 0.8 }}
              accessibilityRole="button"
              accessibilityLabel={`Process inbox, ${count} items`}
            >
              <Icon name="list" size={16} color={t.perspective.inbox} />
              <Text style={{ color: t.perspective.inbox, fontWeight: '600', fontSize: font.small }}>Process ({count})</Text>
            </HoverPressable>
          )}
          <IconButton name="add" label="New action" onPress={() => useStore.getState().addTask({ projectId: null })} color={t.accent} />
        </>
      }
    >
      <Outline
        index={index}
        sections={sections}
        header={showBanner ? <ProcessBanner count={count} /> : undefined}
        add={{}}
        reorder={sort === 'manual' ? { projectId: null } : undefined}
        empty={{ icon: 'file-tray-outline', title: 'Inbox Zero', message: 'Capture anything on your mind with Quick Entry. Sort it into projects later.' }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    marginHorizontal: space.md,
    marginTop: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  bannerIcon: { width: 32, height: 32, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  processChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.md, marginRight: 4 },
});
