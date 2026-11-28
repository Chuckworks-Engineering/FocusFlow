import { useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { actionCount, searchSections } from '../domain/perspectives';
import { useFilter, useIndex, useStore } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { noOutline, useIsWide } from '../ui/primitives';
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
        empty={q ? { icon: 'search-outline', title: 'No matches', message: 'Try “All” to include completed and dropped items.' } : undefined}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: font.body },
});
