import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatRelative } from '../../domain/dates';
import { type Edit, insertLink, type LineStyle, toggleChecklistLine, toggleLineStyle, toggleWrap, type WrapStyle } from '../../domain/markdown';
import { deleteNote, noteDisplayTitle, updateNote } from '../../domain/notes';
import { useStore } from '../../store/useStore';
import { MarkdownView } from '../../ui/components/MarkdownView';
import { AttachmentsField } from '../../ui/components/Attachments';
import { Screen } from '../../ui/components/Screen';
import { HoverPressable, Icon, IconButton, type IconName, noOutline, Segmented } from '../../ui/primitives';
import { useResettable } from '../../ui/useResettable';
import { font, radius, space, useTheme } from '../../ui/theme';
import { deleteNoteAsk } from '../../ui/noteActions';

const SAVE_AFTER_MS = 500;

type Tool = { label: string; icon?: IconName; text?: string; apply: (e: Edit) => Edit };
const wrap = (s: WrapStyle) => (e: Edit) => toggleWrap(e, s);
const line = (s: LineStyle) => (e: Edit) => toggleLineStyle(e, s);
const TOOLS: Tool[][] = [
  [
    { label: 'Bold', text: 'B', apply: wrap('bold') },
    { label: 'Italic', text: 'I', apply: wrap('italic') },
    { label: 'Strikethrough', text: 'S', apply: wrap('strike') },
    { label: 'Code', icon: 'code-slash', apply: wrap('code') },
  ],
  [
    { label: 'Heading 1', text: 'H1', apply: line('h1') },
    { label: 'Heading 2', text: 'H2', apply: line('h2') },
    { label: 'Heading 3', text: 'H3', apply: line('h3') },
  ],
  [
    { label: 'Bulleted list', icon: 'list', apply: line('bullet') },
    { label: 'Numbered list', text: '1.', apply: line('numbered') },
    { label: 'Checklist', icon: 'checkbox-outline', apply: line('check') },
    { label: 'Quote', icon: 'chatbox-ellipses-outline', apply: line('quote') },
    { label: 'Link', icon: 'link', apply: insertLink },
  ],
];

export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const note = useStore((s) => s.db.notes[id]);
  // Local copies while editing; saved shortly after typing stops, and when leaving.
  const [title, setTitle] = useResettable(note?.title ?? '', id);
  const [body, setBody] = useResettable(note?.body ?? '', id);
  const [mode, setMode] = useResettable<'edit' | 'preview'>(note?.body ? 'preview' : 'edit', id);
  const selection = useRef({ start: 0, end: 0 });
  // Set after a toolbar change so the cursor/selection lands in the right place; cleared on the next move.
  const [forcedSel, setForcedSel] = useState<{ start: number; end: number } | undefined>(undefined);
  const bodyRef = useRef<ComponentRef<typeof TextInput>>(null);
  const pending = useRef<{ title?: string; body?: string }>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const patch = pending.current;
    pending.current = {};
    if (Object.keys(patch).length) useStore.getState().commit((db) => updateNote(db, id, patch));
  }, [id]);

  const schedule = (patch: { title?: string; body?: string }) => {
    pending.current = { ...pending.current, ...patch };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_AFTER_MS);
  };

  // Save when leaving; a brand-new note left completely empty is removed.
  useEffect(
    () => () => {
      flush();
      const n = useStore.getState().db.notes[id];
      if (n && !n.title.trim() && !n.body.trim()) useStore.getState().commit((db) => deleteNote(db, id));
    },
    [flush, id],
  );

  if (!note) {
    return (
      <Screen title="Note not found" fab={false}>
        <Text style={{ color: t.textSecondary, padding: space.lg }}>This note may have been deleted.</Text>
      </Screen>
    );
  }

  const changeBody = (text: string) => {
    setBody(text);
    schedule({ body: text });
  };

  const applyTool = (tool: Tool) => {
    const next = tool.apply({ text: body, ...selection.current });
    changeBody(next.text);
    selection.current = { start: next.start, end: next.end };
    setForcedSel({ start: next.start, end: next.end });
    if (mode !== 'edit') setMode('edit');
    bodyRef.current?.focus();
  };

  const displayTitle = noteDisplayTitle({ title, body });
  const updated = formatRelative(new Date(note.modifiedAt));

  return (
    <Screen
      title={displayTitle}
      icon="document-text"
      color={t.accent}
      help="notes"
      fab={false}
      actions={
        <>
          <IconButton
            name={note.pinned ? 'pin' : 'pin-outline'}
            label={note.pinned ? 'Unpin' : 'Pin to top'}
            color={note.pinned ? t.accent : undefined}
            onPress={() => useStore.getState().commit((db) => updateNote(db, id, { pinned: !note.pinned }))}
          />
          <IconButton
            name="trash-outline"
            label="Delete note"
            onPress={async () => {
              flush();
              if (await deleteNoteAsk(id, displayTitle)) router.back();
            }}
          />
        </>
      }
    >
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
        <TextInput
          value={title}
          onChangeText={(v) => {
            setTitle(v);
            schedule({ title: v });
          }}
          onBlur={flush}
          placeholder="Untitled"
          placeholderTextColor={t.textTertiary}
          accessibilityLabel="Note title"
          autoFocus={!note.title && !note.body}
          style={[styles.title, { color: t.text, borderBottomColor: t.border }, noOutline]}
        />
        <View style={[styles.toolbar, { borderBottomColor: t.border }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={styles.tools}>
            {TOOLS.map((group, gi) => (
              <View key={gi} style={[styles.group, gi > 0 && { borderLeftColor: t.border, borderLeftWidth: StyleSheet.hairlineWidth }]}>
                {group.map((tool) => (
                  <HoverPressable
                    key={tool.label}
                    onPress={() => applyTool(tool)}
                    style={styles.tool}
                    hoverStyle={{ backgroundColor: t.hover }}
                    accessibilityRole="button"
                    accessibilityLabel={tool.label}
                  >
                    {tool.icon ? (
                      <Icon name={tool.icon} size={18} color={t.text} />
                    ) : (
                      <Text
                        style={[
                          styles.toolText,
                          { color: t.text },
                          tool.label === 'Italic' && { fontStyle: 'italic' },
                          tool.label === 'Strikethrough' && { textDecorationLine: 'line-through' },
                        ]}
                      >
                        {tool.text}
                      </Text>
                    )}
                  </HoverPressable>
                ))}
              </View>
            ))}
          </ScrollView>
          <Segmented
            options={[
              { value: 'edit', label: 'Edit' },
              { value: 'preview', label: 'Preview' },
            ]}
            value={mode}
            onChange={(m) => {
              flush();
              setMode(m);
            }}
          />
        </View>
        {mode === 'edit' ? (
          <TextInput
            ref={bodyRef}
            value={body}
            onChangeText={changeBody}
            onSelectionChange={(e) => {
              selection.current = e.nativeEvent.selection;
              if (forcedSel) setForcedSel(undefined);
            }}
            selection={forcedSel}
            onBlur={flush}
            multiline
            placeholder="Start writing… (Markdown: **bold**, # heading, - [ ] checklist)"
            placeholderTextColor={t.textTertiary}
            accessibilityLabel="Note text"
            textAlignVertical="top"
            style={[styles.body, { color: t.text }, noOutline]}
          />
        ) : (
          <ScrollView style={styles.preview} contentContainerStyle={{ padding: space.lg }}>
            {body.trim() ? (
              <MarkdownView source={body} onToggleCheck={(ln) => changeBody(toggleChecklistLine(body, ln))} />
            ) : (
              <Text style={{ color: t.textTertiary }}>Nothing written yet. Switch to Edit to start.</Text>
            )}
          </ScrollView>
        )}
        <View style={[styles.attachments, { borderTopColor: t.border }]}>
          <AttachmentsField ownerKind="note" ownerId={id} />
        </View>
        <View style={[styles.footer, { borderTopColor: t.border }]}>
          <Text style={{ color: t.textTertiary, fontSize: font.small }}>Updated {updated}</Text>
          <Text style={{ color: t.textTertiary, fontSize: font.small }}>
            {body.length} {body.length === 1 ? 'character' : 'characters'}
          </Text>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  attachments: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  card: { flex: 1, marginHorizontal: space.md, marginBottom: space.md, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, overflow: 'hidden' },
  title: { fontSize: font.heading + 2, fontWeight: '700', paddingHorizontal: space.lg, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, flexWrap: 'wrap' },
  tools: { alignItems: 'center' },
  group: { flexDirection: 'row', paddingHorizontal: 4 },
  tool: { minWidth: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, paddingHorizontal: 6 },
  toolText: { fontSize: font.body, fontWeight: '700' },
  body: { flex: 1, minHeight: 240, fontSize: font.body, lineHeight: 23, paddingHorizontal: space.lg, paddingVertical: space.md },
  preview: { flex: 1, minHeight: 240 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingVertical: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
});
