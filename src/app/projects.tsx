import { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import * as ops from '../domain/ops';
import { libraryRows } from '../domain/perspectives';
import type { FolderStatus, ID } from '../domain/types';
import { useFilter, useIndex, useStore } from '../store/useStore';
import { NameModal } from '../ui/components/Fields';
import { FolderRow, ProjectRow } from '../ui/components/Rows';
import { Screen } from '../ui/components/Screen';
import { Button, IconButton, Segmented } from '../ui/primitives';
import { openProject } from '../ui/nav';
import { space, useTheme } from '../ui/theme';

export default function Projects() {
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('projects');
  const rows = useMemo(() => libraryRows(index, filter), [index, filter]);
  const [naming, setNaming] = useState<null | 'project' | 'folder'>(null);
  const [editingFolder, setEditingFolder] = useState<ID | null>(null);
  const folder = editingFolder ? index.db.folders[editingFolder] : undefined;
  const commit = useStore.getState().commit;

  return (
    <Screen
      title="Projects"
      icon="folder"
      color={t.perspective.projects}
      filter={filter}
      onFilter={(f) => useStore.getState().setFilter('projects', f)}
      help="projects"
      actions={
        <>
          <IconButton name="folder-open-outline" label="New folder" onPress={() => setNaming('folder')} />
          <IconButton name="add" label="New project" onPress={() => setNaming('project')} color={t.accent} />
        </>
      }
    >
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        renderItem={({ item }) =>
          item.kind === 'folder' ? (
            <FolderRow index={index} folderId={item.folderId} depth={item.depth} onPress={() => setEditingFolder(item.folderId)} />
          ) : item.kind === 'project' ? (
            <ProjectRow index={index} projectId={item.projectId} depth={item.depth} />
          ) : null
        }
        ListFooterComponent={<View style={{ height: 120 }} />}
      />
      <NameModal
        visible={naming !== null}
        title={naming === 'folder' ? 'New Folder' : 'New Project'}
        confirmLabel="Create"
        onClose={() => setNaming(null)}
        onSubmit={(name) => {
          if (naming === 'folder') commit((db) => ops.createFolder(db, name)[0]);
          else openProject(useStore.getState().addProject({ title: name }));
        }}
      />
      <NameModal
        visible={!!folder}
        title="Folder"
        initial={folder?.title ?? ''}
        onClose={() => setEditingFolder(null)}
        onSubmit={(title) => folder && commit((db) => ops.updateFolder(db, folder.id, { title }))}
        extra={
          folder && (
            <View style={{ marginTop: space.md, gap: space.sm, alignItems: 'flex-start' }}>
              <Segmented<FolderStatus>
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'dropped', label: 'Dropped' },
                ]}
                value={folder.status}
                onChange={(status) => commit((db) => ops.updateFolder(db, folder.id, { status }))}
              />
              <Button
                title="Focus on this folder"
                icon="scan-outline"
                onPress={() => {
                  useStore.getState().setFocus({ projectIds: [], folderIds: [folder.id], includeInbox: useStore.getState().focus?.includeInbox ?? true });
                  setEditingFolder(null);
                }}
              />
              <Button
                title="New project in folder"
                icon="add"
                onPress={() => {
                  const id = useStore.getState().addProject({ title: 'New Project', folderId: folder.id });
                  setEditingFolder(null);
                  openProject(id);
                }}
              />
              <Button
                title="Delete folder (keeps its projects)"
                kind="danger"
                icon="trash-outline"
                onPress={() => {
                  commit((db) => ops.deleteFolder(db, folder.id));
                  setEditingFolder(null);
                }}
              />
            </View>
          )
        }
      />
    </Screen>
  );
}
