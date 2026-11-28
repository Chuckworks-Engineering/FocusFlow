import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { noteDisplayTitle, searchNotes } from '../domain/notes';
import { actionCount, searchSections } from '../domain/perspectives';
import { useFilter, useIndex, useStore } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { HoverPressable, Icon, noOutline, useIsWide } from '../ui/primitives';
import { font, radius, space, useTheme } from '../ui/theme';

export default function Search() {
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('search');
  const wide = useIsWide();
  // Shared with the sidebar's search field, so typing there shows results here.
  const q = useStore((s) => s.searchQuery);
  const setQ = (searchQuery: string) => useStore.getState().setUI({ searchQuery });
  // Grab focus only if the search didn't start in the sidebar (where the user is still typing).
  const [autoFocus] = useState(() => !wide || !useStore.getState().searchQuery);
  const sections = useMemo(() => searchSections(index, q, filter), [index, q, filter]);
  const notes = useMemo(() => (q.trim() ? searchNotes(index.db, q) : []), [index, q]);
  return (
    <Screen title="Search" icon="search" color={t.perspective.search} help="search" count={q ? actionCount(index, sections) : undefined} filter={filter} onFilter={(f) => useStore.getState().setFilter('search', f)}>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        <TextInput
          autoFocus={autoFocus}
          accessibilityLabel="Search titles and notes"
          value={q}
          onChangeText={setQ}
          placeholder="Search titles and notes"
          placeholderTextColor={t.textTertiary}
          style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.surface }, noOutline]}
        />
      </View>
      <Outline
        index={index}
        sections={sections}
        header={notes.length ? <NoteResults notes={notes} /> : undefined}
        empty={q && !notes.length ? { icon: 'search-outline', title: 'No matches', message: 'Try “All” to include completed and dropped items.' } : undefined}
      />
    </Screen>
  );
}

/** Notes matching the search, above the matching actions. */
function NoteResults({ notes }: { notes: ReturnType<typeof searchNotes> }) {
  const t = useTheme();
  return (
    <View>
      <View style={[styles.sectionHeader, { borderBottomColor: t.border }]}>
        <Text style={{ color: t.text, fontSize: font.heading, fontWeight: '700' }}>Notes</Text>
      </View>
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
        {notes.map((n, i) => (
          <HoverPressable
            key={n.id}
            onPress={() => router.push({ pathname: '/note/[id]', params: { id: n.id } })}
            style={[styles.noteRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border }]}
            hoverStyle={{ backgroundColor: t.hover }}
            accessibilityRole="link"
            accessibilityLabel={`Note: ${noteDisplayTitle(n)}`}
          >
            <Icon name={n.pinned ? 'pin' : 'document-text-outline'} size={16} color={t.accent} />
            <Text numberOfLines={1} style={{ color: t.text, fontSize: font.body, flex: 1 }}>
              {noteDisplayTitle(n)}
            </Text>
          </HoverPressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionHeader: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  card: { marginHorizontal: space.md, marginTop: space.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, overflow: 'hidden' },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: 12 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: font.body },
});
