import { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import * as ops from '../domain/ops';
import type { ID } from '../domain/types';
import { useFilter, useIndex, useStore } from '../store/useStore';
import { NameModal } from '../ui/components/Fields';
import { TagRow } from '../ui/components/Rows';
import { Screen } from '../ui/components/Screen';
import { IconButton } from '../ui/primitives';
import { useTheme } from '../ui/theme';

export default function Tags() {
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('tags');
  const [creating, setCreating] = useState(false);
  const rows = useMemo(() => {
    const out: { id: ID | null; depth: number; count: number }[] = [];
    const tags = Object.values(index.db.tags).sort((a, b) => a.order - b.order);
    const count = (tagId: ID | null) =>
      Object.values(index.db.tasks).filter((task) => {
        if (tagId ? !task.tagIds.includes(tagId) : task.tagIds.length > 0) return false;
        const s = index.status(task.id);
        if (s.isGroup) return false;
        return filter === 'all' ? true : filter === 'remaining' ? s.remaining : s.available;
      }).length;
    const visit = (parentId: ID | null, depth: number) => {
      for (const tag of tags.filter((x) => x.parentId === parentId)) {
        if (filter !== 'all' && tag.status === 'dropped') continue;
        out.push({ id: tag.id, depth, count: count(tag.id) });
        visit(tag.id, depth + 1);
      }
    };
    visit(null, 0);
    out.push({ id: null, depth: 0, count: count(null) });
    return out;
  }, [index, filter]);

  return (
    <Screen
      title="Tags"
      icon="pricetags"
      color={t.perspective.tags}
      filter={filter}
      onFilter={(f) => useStore.getState().setFilter('tags', f)}
      actions={<IconButton name="add" label="New tag" color={t.accent} onPress={() => setCreating(true)} />}
    >
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id ?? 'untagged'}
        renderItem={({ item }) => <TagRow index={index} tagId={item.id} depth={item.depth} count={item.count} />}
        ListFooterComponent={<View style={{ height: 120 }} />}
      />
      <NameModal
        visible={creating}
        title="New Tag"
        confirmLabel="Create"
        onClose={() => setCreating(false)}
        onSubmit={(name) => useStore.getState().commit((db) => ops.createTag(db, name)[0])}
      />
    </Screen>
  );
}
