import { useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { searchSections } from '../domain/perspectives';
import { useFilter, useIndex, useStore } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { noOutline } from '../ui/primitives';
import { font, radius, space, useTheme } from '../ui/theme';

export default function Search() {
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('search');
  const [q, setQ] = useState('');
  const sections = useMemo(() => searchSections(index, q, filter), [index, q, filter]);
  return (
    <Screen title="Search" icon="search" color={t.perspective.search} filter={filter} onFilter={(f) => useStore.getState().setFilter('search', f)}>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        <TextInput
          autoFocus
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
