import { useMemo, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { blockSize, type DragRow as DropRow, dropDepth, dropTarget } from '../domain/dragDrop';
import * as ops from '../domain/ops';
import { collapseLibrary, libraryRows, type Row } from '../domain/perspectives';
import type { FolderStatus, ID } from '../domain/types';
import { useFilter, useIndex, useStore } from '../store/useStore';
import { NameModal } from '../ui/components/Fields';
import { DragArea, DragRow, useDragReorder } from '../ui/dnd/DragReorder';
import { FolderRow, ProjectRow } from '../ui/components/Rows';
import { ProjectSelectionBar } from '../ui/components/ProjectSelectionBar';
import { SwipeableProjectRow } from '../ui/components/SwipeableProjectRow';
import { setFolderProjectsHold } from '../ui/projectQuickActions';
import { Screen } from '../ui/components/Screen';
import { Button, IconButton, Segmented } from '../ui/primitives';
import { openProject } from '../ui/nav';
import { space, useTheme } from '../ui/theme';

export default function Projects() {
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('projects');
  // Folders fold here as in the sidebar (the same remembered state).
  const collapsed = useStore((s) => s.collapsed);
  const { rows, hiddenProjects } = useMemo(
    () => collapseLibrary(libraryRows(index, filter), (id) => !!collapsed[`folder:${id}`]),
    [index, filter, collapsed],
  );
  const [naming, setNaming] = useState<null | 'project' | 'folder'>(null);
  // Folder a new project goes into (New project in folder).
  const [namingIn, setNamingIn] = useState<ID | null>(null);
  const [editingFolder, setEditingFolder] = useState<ID | null>(null);
  // Selecting several projects (long-press a project, or Select): null when not selecting.
  const [picked, setPicked] = useState<ID[] | null>(null);
  const picking = picked !== null;
  const togglePick = (id: ID) => setPicked((xs) => (xs ? (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]) : [id]));
  const folder = editingFolder ? index.db.folders[editingFolder] : undefined;
  const commit = useStore.getState().commit;
  const listRef = useRef<FlatList<Row>>(null);
  const dropRows = useMemo<DropRow[]>(
    () =>
      rows.flatMap((r): DropRow[] =>
        r.kind === 'folder' ? [{ id: r.folderId, kind: 'folder', depth: r.depth }] : r.kind === 'project' ? [{ id: r.projectId, kind: 'project', depth: r.depth }] : [],
      ),
    [rows],
  );
  const items = useMemo(
    () =>
      rows.map((r) => ({
        key: r.key,
        depth: r.depth,
        label: r.kind === 'folder' ? index.db.folders[r.folderId]?.title || 'Untitled Folder' : r.kind === 'project' ? index.db.projects[r.projectId]?.title || 'Untitled Project' : '',
      })),
    [rows, index],
  );
  const dnd = useDragReorder({
    items,
    indent: 20,
    inset: space.lg,
    enabled: dropRows.length === rows.length && !picking,
    listRef,
    blockSize: (i) => blockSize(dropRows, i),
    depthAt: (i, gap, want) => dropDepth(dropRows, i, gap, want),
    onDrop: (i, gap, depth) => {
      const r = dropRows[i];
      const target = dropTarget(dropRows, i, gap, depth);
      if (!r || !target) return;
      const near = { afterId: target.afterId, beforeId: target.beforeId };
      const s = useStore.getState();
      s.commit((db) =>
        r.kind === 'folder' ? ops.moveFolderTo(db, r.id, { parentId: target.parentId, ...near }) : ops.moveProjectTo(db, r.id, { folderId: target.parentId, ...near }),
      );
      s.notify(`Moved “${items[i].label}”`);
    },
  });

  return (
    <Screen
      title="Projects"
      icon="folder"
      color={t.perspective.projects}
      filter={filter}
      onFilter={(f) => useStore.getState().setFilter('projects', f)}
      help="projects"
      fab={!picking}
      actions={
        <>
          <IconButton
            name={picking ? 'checkmark-done' : 'checkmark-circle-outline'}
            label={picking ? 'Done selecting' : 'Select projects'}
            color={picking ? t.accent : undefined}
            onPress={() => setPicked(picking ? null : [])}
          />
          <IconButton name="folder-open-outline" label="New folder" onPress={() => setNaming('folder')} />
          <IconButton name="add" label="New project" onPress={() => setNaming('project')} color={t.accent} />
        </>
      }
    >
      <DragArea dnd={dnd}>
        <FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(r) => r.key}
          onScroll={dnd.onScroll}
          scrollEventThrottle={16}
          renderItem={({ item }) => (
            <DragRow itemKey={item.key}>
              {item.kind === 'folder' ? (
                <FolderRow
                  index={index}
                  folderId={item.folderId}
                  depth={item.depth}
                  onPress={() => setEditingFolder(item.folderId)}
                  collapsed={!!collapsed[`folder:${item.folderId}`]}
                  onToggle={() => useStore.getState().toggleCollapsed(`folder:${item.folderId}`)}
                  hiddenProjects={hiddenProjects.get(item.folderId)}
                />
              ) : item.kind === 'project' && index.db.projects[item.projectId] ? (
                <SwipeableProjectRow
                  projectId={item.projectId}
                  onHold={index.db.projects[item.projectId].status === 'onHold'}
                  completed={index.db.projects[item.projectId].status === 'completed'}
                  background={t.bg}
                  disabled={picking}
                >
                  <ProjectRow
                    index={index}
                    projectId={item.projectId}
                    depth={item.depth}
                    picking={picking}
                    picked={!!picked?.includes(item.projectId)}
                    onPress={picking ? () => togglePick(item.projectId) : undefined}
                    onLongPress={() => togglePick(item.projectId)}
                  />
                </SwipeableProjectRow>
              ) : null}
            </DragRow>
          )}
          ListFooterComponent={<View style={{ height: 120 }} />}
        />
      </DragArea>
      {picking && (
        <ProjectSelectionBar
          ids={picked}
          onDone={() => setPicked(null)}
          onSelectAll={() => setPicked(rows.flatMap((r) => (r.kind === 'project' ? [r.projectId] : [])))}
        />
      )}
      <NameModal
        visible={naming !== null}
        title={naming === 'folder' ? 'New Folder' : 'New Project'}
        confirmLabel="Create"
        onClose={() => {
          setNaming(null);
          setNamingIn(null);
        }}
        onSubmit={(name) => {
          if (naming === 'folder') commit((db) => ops.createFolder(db, name)[0]);
          else openProject(useStore.getState().addProject({ title: name, folderId: namingIn }));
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
              {ops.projectsUnderFolder(index.db, folder.id).some((id) => index.db.projects[id].status === 'active') && (
                <Button
                  title="Put all projects on hold"
                  icon="pause-circle-outline"
                  onPress={() => {
                    setFolderProjectsHold(folder.id, true);
                    setEditingFolder(null);
                  }}
                />
              )}
              {ops.projectsUnderFolder(index.db, folder.id).some((id) => index.db.projects[id].status === 'onHold') && (
                <Button
                  title="Resume all projects"
                  icon="play-circle-outline"
                  onPress={() => {
                    setFolderProjectsHold(folder.id, false);
                    setEditingFolder(null);
                  }}
                />
              )}
              <Button
                title="New project in folder"
                icon="add"
                onPress={() => {
                  setNamingIn(folder.id);
                  setEditingFolder(null);
                  setNaming('project');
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
