/**
 * Opened by Android's share sheet (expo-sharing routes shares to
 * focusflow://expo-sharing): review what was shared and save it to the Inbox.
 */
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ops from '../domain/ops';
import { sharedTextToAction } from '../domain/share';
import { useStore } from '../store/useStore';
import { Screen } from '../ui/components/Screen';
import { Button, FieldLabel, noOutline } from '../ui/primitives';
import { useSharedText } from '../ui/share/incomingShare';
import { useResettable } from '../ui/useResettable';
import { font, radius, space, useTheme } from '../ui/theme';

export default function ShareIntoInbox() {
  const t = useTheme();
  const { values, clear } = useSharedText();
  const key = values.join('\u0001');
  const shared = useMemo(() => sharedTextToAction(key ? key.split('\u0001') : []), [key]);
  // Reset the fields when a new share arrives while this screen is open.
  const [title, setTitle] = useResettable(shared.title, key);
  const [note, setNote] = useResettable(shared.note, key);

  const done = (message?: string) => {
    clear();
    router.replace('/inbox');
    if (message) useStore.getState().notify(message);
  };
  const save = () => {
    const name = title.trim();
    if (!name) return;
    useStore.getState().commit((db) => ops.createTask(db, { title: name, note: note.trim(), projectId: null })[0]);
    done(`Added “${name}” to the Inbox`);
  };

  if (!key) {
    return (
      <Screen title="Add to Inbox" icon="file-tray" color={t.perspective.inbox} fab={false}>
        <View style={styles.body}>
          <Text style={{ color: t.textSecondary, fontSize: font.body }}>Nothing was shared, or it wasn’t text or a link.</Text>
          <Button title="Go to Inbox" kind="primary" onPress={() => done()} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen title="Add to Inbox" icon="file-tray" color={t.perspective.inbox} fab={false}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={{ color: t.textSecondary, fontSize: font.small }}>
          Shared from another app. Save it now and decide what it means when you process your Inbox.
        </Text>
        <View>
          <FieldLabel>Title</FieldLabel>
          <TextInput
            value={title}
            onChangeText={setTitle}
            autoFocus
            accessibilityLabel="Title"
            placeholder="What is this about?"
            placeholderTextColor={t.textTertiary}
            onSubmitEditing={save}
            style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.surface }, noOutline]}
          />
        </View>
        <View>
          <FieldLabel>Note</FieldLabel>
          <TextInput
            value={note}
            onChangeText={setNote}
            multiline
            accessibilityLabel="Note"
            placeholder="Links and details"
            placeholderTextColor={t.textTertiary}
            style={[styles.input, styles.note, { color: t.text, borderColor: t.border, backgroundColor: t.surface }, noOutline]}
          />
        </View>
        <View style={styles.buttons}>
          <Button title="Cancel" onPress={() => done()} />
          <Button title="Save to Inbox" kind="primary" icon="file-tray" disabled={!title.trim()} onPress={save} />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.lg, gap: space.md, maxWidth: 640 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: font.body },
  note: { minHeight: 96, textAlignVertical: 'top' },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, flexWrap: 'wrap' },
});
