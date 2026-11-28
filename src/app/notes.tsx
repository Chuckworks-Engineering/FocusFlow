import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatRelative } from '../domain/dates';
import { noteDisplayTitle, searchNotes, updateNote } from '../domain/notes';
import { useStore } from '../store/useStore';
import { deleteNoteAsk, newNote } from '../ui/noteActions';
import { MenuButton } from '../ui/components/MenuButton';
import { Screen } from '../ui/components/Screen';
import { HoverPressable, Icon, IconButton, noOutline } from '../ui/primitives';
import { font, radius, space, useTheme } from '../ui/theme';

/** A short excerpt of the body for the list (first lines without Markdown markers). */
function excerpt(body: string, title: string): string {
  return body
    .split('\n')
    .map((l) => l.replace(/^\s*(#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/, '').replace(/[*_~`]/g, '').trim())
    .filter((l) => l && l !== title)
    .join(' · ')
    .slice(0, 140);
}

export default function Notes() {
  const t = useTheme();
  const db = useStore((s) => s.db);
  const [q, setQ] = useState('');
  const notes = useMemo(() => searchNotes(db, q), [db, q]);
  const total = Object.keys(db.notes).length;

  return (
    <Screen
      title="Notes"
      icon="document-text"
      color={t.accent}
      help="notes"
      count={total}
      countNoun={['note', 'notes']}
      actions={<IconButton name="add" label="New note" color={t.accent} onPress={newNote} />}
    >
      <View style={[styles.search, { borderColor: t.border, backgroundColor: t.surface }]}>
        <Icon name="search" size={15} color={t.textTertiary} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search notes…"
          placeholderTextColor={t.textTertiary}
          accessibilityLabel="Search notes"
          style={[styles.searchInput, { color: t.text }, noOutline]}
        />
      </View>
      <FlatList
        data={notes}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{ paddingBottom: 120 }}
        ListEmptyComponent={
          <View style={[styles.empty, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Icon name="document-text-outline" size={40} color={t.textTertiary} />
            <Text style={{ color: t.text, fontSize: font.heading, fontWeight: '600' }}>{q ? 'No matching notes' : 'No notes yet'}</Text>
            <Text style={{ color: t.textSecondary, fontSize: font.small, textAlign: 'center' }}>
              {q ? 'Try other words.' : 'Keep reference material here: meeting notes, ideas, checklists. Tap + to start one.'}
            </Text>
          </View>
        }
        renderItem={({ item: n, index: i }) => {
          const title = noteDisplayTitle(n);
          const ex = excerpt(n.body, title);
          const when = formatRelative(new Date(n.modifiedAt), new Date(), false);
          return (
            <View
              style={[
                styles.row,
                { backgroundColor: t.surface, borderColor: t.border },
                i === 0 && styles.first,
                i === notes.length - 1 && styles.last,
                i > 0 && { borderTopWidth: 0 },
              ]}
            >
              <HoverPressable
                onPress={() => router.push({ pathname: '/note/[id]', params: { id: n.id } })}
                style={{ flex: 1, gap: 2 }}
                hoverStyle={{ opacity: 0.8 }}
                accessibilityRole="link"
                accessibilityLabel={`${title}${n.pinned ? ', pinned' : ''}`}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {n.pinned && <Icon name="pin" size={14} color={t.accent} />}
                  <Text numberOfLines={1} style={{ color: t.text, fontSize: font.body, fontWeight: '600', flexShrink: 1 }}>
                    {title}
                  </Text>
                </View>
                {!!ex && (
                  <Text numberOfLines={1} style={{ color: t.textSecondary, fontSize: font.small }}>
                    {ex}
                  </Text>
                )}
                <Text style={{ color: t.textTertiary, fontSize: font.tiny + 1 }}>{when}</Text>
              </HoverPressable>
              <MenuButton
                label={`Actions for ${title}`}
                items={[
                  {
                    label: n.pinned ? 'Unpin' : 'Pin to top',
                    icon: n.pinned ? 'pin-outline' : 'pin',
                    onPress: () => useStore.getState().commit((d) => updateNote(d, n.id, { pinned: !n.pinned })),
                  },
                  { label: 'Delete', icon: 'trash-outline', destructive: true, onPress: () => void deleteNoteAsk(n.id, title) },
                ]}
              />
            </View>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingHorizontal: 10, marginHorizontal: space.md, marginBottom: space.sm },
  searchInput: { flex: 1, fontSize: font.body, paddingVertical: 9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.md, paddingHorizontal: space.md, paddingVertical: 10, borderWidth: StyleSheet.hairlineWidth },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  empty: { alignItems: 'center', gap: 8, padding: space.xl, marginHorizontal: space.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
});
