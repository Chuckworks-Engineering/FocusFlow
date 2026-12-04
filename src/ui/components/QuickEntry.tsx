import { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatRelative } from '../../domain/dates';
import { appendDictation } from '../../domain/dictation';
import { matchProject, parseQuickEntry, parseQuickEntryList } from '../../domain/quickEntry';
import { useActiveFocus, useStore } from '../../store/useStore';
import { Button, Chip, Icon, noOutline } from '../primitives';
import { font, radius, space, useTheme } from '../theme';
import { DictationButton, DictationStatus } from '../voice/DictationButton';
import { useDictation } from '../voice/useDictation';

/** Capture sheet. Enter saves and stays open for rapid capture; Esc closes. */
export function QuickEntry() {
  const t = useTheme();
  const open = useStore((s) => s.quickEntryOpen);
  const db = useStore((s) => s.db);
  const [text, setText] = useState('');
  const [added, setAdded] = useState(0);
  const focus = useActiveFocus();
  // Dictation adds to what was in the field when the mic was tapped.
  const dictationBase = useRef('');
  const dictation = useDictation((spoken) => setText(appendDictation(dictationBase.current, spoken)));
  const inboxHidden = !!focus && !focus.includeInbox;
  const close = () => {
    dictation.stop();
    useStore.getState().setUI({ quickEntryOpen: false });
    setText('');
    setAdded(0);
  };
  const parsed = useMemo(
    () => parseQuickEntry(text, new Date(), { dueTime: db.settings.defaultDueTime, deferTime: db.settings.defaultDeferTime }),
    [text, db.settings],
  );
  // A pasted list is one action per line, each keeping its own shorthand.
  const lines = useMemo(
    () => parseQuickEntryList(text, new Date(), { dueTime: db.settings.defaultDueTime, deferTime: db.settings.defaultDeferTime }),
    [text, db.settings],
  );
  const batch = lines.length > 1;
  // One line previews from the parsed line, so what is shown is what is saved ("- Buy milk" shows "Buy milk").
  const single = lines.length === 1 ? lines[0] : parsed;
  const projectId = single.projectQuery ? matchProject(db, single.projectQuery) : null;
  const save = () => {
    // Every save goes through the list path, so a single line gets the same parsing as a pasted list.
    const ids = useStore.getState().quickAddMany(text);
    if (ids.length) {
      setText('');
      setAdded((n) => n + ids.length);
    }
  };

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={styles.backdrop} onPress={close}>
          <Pressable style={[styles.sheet, { backgroundColor: t.surface, borderColor: t.border }]} onPress={() => {}}>
            <View style={styles.titleRow}>
              <Icon name="file-tray" size={18} color={t.perspective.inbox} />
              <Text style={[styles.title, { color: t.text }]}>Quick Entry</Text>
              {added > 0 && (
                <Text style={{ color: t.accent, fontSize: font.small }}>
                  {added} added{inboxHidden ? ' (Inbox is hidden by Focus)' : ''}
                </Text>
              )}
            </View>
            <View style={[styles.inputRow, { borderColor: dictation.listening ? t.overdue : t.border, backgroundColor: t.surfaceAlt }]}>
              <TextInput
                autoFocus
                multiline
                value={text}
                onChangeText={setText}
                onSubmitEditing={save}
                blurOnSubmit={false}
                onKeyPress={(e) => {
                  const key = e.nativeEvent.key;
                  if (key === 'Escape') return close();
                  // On the web Enter saves, as it does in a single line, and Shift+Enter starts a new
                  // line; on a phone the return key types a new line and Save adds the list. Enter that
                  // confirms an input-method (IME) word is not a save.
                  // Safari sends the confirming Enter with isComposing already false and keyCode 229.
                  const native = e.nativeEvent as { isComposing?: boolean; keyCode?: number };
                  const composing = !!native.isComposing || native.keyCode === 229;
                  const web = Platform.OS === 'web' && key === 'Enter' && !(e as { shiftKey?: boolean }).shiftKey && !composing;
                  if (web) {
                    (e as { preventDefault?: () => void }).preventDefault?.();
                    save();
                  }
                }}
                placeholder={dictation.listening ? 'Listening…' : 'What do you need to do?'}
                placeholderTextColor={t.textTertiary}
                accessibilityLabel="Quick Entry text"
                style={[styles.input, styles.inputMultiline, { color: t.text }, noOutline]}
              />
              <DictationButton dictation={dictation} size={24} label="Dictate in Quick Entry" onBeforeStart={() => (dictationBase.current = text)} />
            </View>
            <DictationStatus dictation={dictation} />
            <View style={styles.preview}>
              {batch && <Chip icon="list-outline" label={`${lines.length} actions`} active color={t.accent} />}
              {!batch && single.projectQuery && (
                <Chip
                  icon="folder-outline"
                  label={projectId ? db.projects[projectId].title : `No project matches “${single.projectQuery}”`}
                  active={!!projectId}
                  color={projectId ? t.perspective.projects : t.overdue}
                />
              )}
              {!batch && single.tagNames.map((n) => (
                <Chip key={n} icon="pricetag-outline" label={n} active color={t.perspective.tags} />
              ))}
              {!batch && single.flagged && <Chip icon="flag" label="Flagged" active color={t.flag} />}
              {!batch && single.defer && <Chip icon="time-outline" label={`Defer ${formatRelative(single.defer)}`} active color={t.textSecondary} />}
              {!batch && single.due && <Chip icon="calendar-outline" label={`Due ${formatRelative(single.due)}`} active color={t.overdue} />}
              {!batch && single.estimatedMinutes !== null && <Chip icon="hourglass-outline" label={`${single.estimatedMinutes}m`} active />}
              {(batch ? [...new Set(lines.flatMap((line) => line.errors))] : single.errors).map((e) => (
                <Chip key={e} icon="warning-outline" label={`Couldn't read ${e}`} active color={t.overdue} />
              ))}
            </View>
            <Text style={[styles.help, { color: t.textTertiary }]}>
              Shorthand: #tag  ::project  !  (flag)  @due(fri 5pm)  @defer(mon)  @est(30m)
            </Text>
            <View style={styles.buttons}>
              <Button title="Done" onPress={close} />
              <Button
                title={batch ? `Add ${lines.length} actions` : 'Save'}
                kind="primary"
                icon="add"
                onPress={save}
                disabled={lines.length === 0}
              />
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', paddingTop: '10%', paddingHorizontal: space.lg },
  sheet: {
    width: '100%',
    maxWidth: 560,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 12,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: space.md },
  title: { fontSize: font.heading, fontWeight: '700', flex: 1 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingRight: 10 },
  input: { flex: 1, paddingHorizontal: 12, paddingVertical: 12, fontSize: font.heading },
  // Room for a pasted list without the sheet growing past the screen.
  inputMultiline: { maxHeight: 160, textAlignVertical: 'top' },
  preview: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: space.sm, minHeight: 8 },
  help: { fontSize: font.small - 1, marginTop: space.md },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, marginTop: space.lg },
});
