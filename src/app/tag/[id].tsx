import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import * as ops from '../../domain/ops';
import { actionCount, FLAT_SORTS, tagPath, tagSections } from '../../domain/perspectives';
import type { ID, TagStatus } from '../../domain/types';
import { useFilter, useIndex, useSort, useStore } from '../../store/useStore';
import { NameModal, PickerField } from '../../ui/components/Fields';
import { PlaceField } from '../../ui/components/PlaceField';
import { Outline } from '../../ui/components/Outline';
import { Screen } from '../../ui/components/Screen';
import { Button, IconButton, Segmented } from '../../ui/primitives';
import { font, space, useTheme } from '../../ui/theme';
import { isSomedayTag } from '../../domain/someday';

export default function TagScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tagId: ID | null = id === 'none' ? null : id;
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('tags');
  const [editing, setEditing] = useState(false);
  const tag = tagId ? index.db.tags[tagId] : null;
  const sort = useSort('tags', 'due');
  const sections = useMemo(() => tagSections(index, filter, tagId, sort), [index, filter, tagId, sort]);
  const commit = useStore.getState().commit;
  const parentItems = useMemo(
    () => [
      { id: null, label: 'None (top level)' },
      ...Object.values(index.db.tags)
        .filter((x) => x.id !== tagId)
        .map((x) => ({ id: x.id, label: tagPath(index, x.id), icon: 'pricetag-outline' as const })),
    ],
    [index, tagId],
  );

  return (
    <Screen
      title={tag ? tag.title : 'Untagged'}
      icon="pricetag"
      color={t.perspective.tags}
      subtitle={tag?.status === 'onHold' ? 'On hold: actions with this tag are unavailable' : tag?.status === 'dropped' ? 'Dropped' : undefined}
      filter={filter}
      onFilter={(f) => useStore.getState().setFilter('tags', f)}
      sort={sort}
      sortOptions={FLAT_SORTS}
      onSort={(x) => useStore.getState().setSort('tags', x)}
      count={actionCount(index, sections)}
      help="tags"
      actions={
        <>
          {tag && <IconButton name="create-outline" label="Edit tag" onPress={() => setEditing(true)} />}
          <IconButton name="add" label="New action" color={t.accent} onPress={() => useStore.getState().addTask({ tagIds: tagId ? [tagId] : [] })} />
        </>
      }
    >
      <Outline
        index={index}
        sections={sections}
        add={{ tagIds: tagId ? [tagId] : [] }}
        empty={{ icon: 'pricetag-outline', title: 'No actions', message: 'Nothing here matches the current view.' }}
      />
      {tag && (
        <NameModal
          visible={editing}
          title="Edit Tag"
          initial={tag.title}
          onClose={() => setEditing(false)}
          onSubmit={(title) => commit((db) => ops.updateTag(db, tag.id, { title }))}
          extra={
            <View style={{ marginTop: space.md, gap: space.md }}>
              <Segmented<TagStatus>
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'onHold', label: 'On Hold' },
                  { value: 'dropped', label: 'Dropped' },
                ]}
                value={tag.status}
                onChange={(status) => commit((db) => ops.updateTag(db, tag.id, { status }))}
              />
              {isSomedayTag(index.db.tags, tag.id) && (
                <Text style={{ color: t.textSecondary, fontSize: font.small }}>
                  This is a Someday tag, so its actions are always on hold: they show in Someday, not in Anytime or other lists of what you can do now.
                </Text>
              )}
              <PickerField
                label="Parent tag"
                title="Nest under"
                items={parentItems}
                selectedId={tag.parentId}
                valueLabel={tag.parentId ? tagPath(index, tag.parentId) : 'None'}
                onPick={(parentId) => commit((db) => ops.updateTag(db, tag.id, { parentId }))}
              />
              <PlaceField value={tag.place} onChange={(place) => commit((db) => ops.updateTag(db, tag.id, { place }))} />
              {tag.place && (
                <Text style={{ color: t.textSecondary, fontSize: font.small, marginTop: -space.sm }}>
                  Actions with this tag can be done here: they show under this place in Nearby, unless an action has a place of its own.
                </Text>
              )}
              <View style={{ alignSelf: 'flex-start' }}>
                <Button
                  title="Delete tag"
                  kind="danger"
                  icon="trash-outline"
                  onPress={() => {
                    setEditing(false);
                    commit((db) => ops.deleteTag(db, tag.id));
                    router.replace('/tags');
                  }}
                />
              </View>
            </View>
          }
        />
      )}
    </Screen>
  );
}
