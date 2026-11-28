import { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatRelative } from '../../domain/dates';
import { appendDictation } from '../../domain/dictation';
import { matchProject, parseQuickEntry } from '../../domain/quickEntry';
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
  const projectId = parsed.projectQuery ? matchProject(db, parsed.projectQuery) : null;
  const save = () => {
    const id = useStore.getState().quickAdd(text);
    if (id) {
      setText('');
      setAdded((n) => n + 1);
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
                value={text}
                onChangeText={setText}
                onSubmitEditing={save}
                blurOnSubmit={false}
                onKeyPress={(e) => e.nativeEvent.key === 'Escape' && close()}
                placeholder={dictation.listening ? 'Listening…' : 'What do you need to do?'}
                placeholderTextColor={t.textTertiary}
                accessibilityLabel="Quick Entry text"
                style={[styles.input, { color: t.text }, noOutline]}
              />
              <DictationButton dictation={dictation} size={24} label="Dictate in Quick Entry" onBeforeStart={() => (dictationBase.current = text)} />
            </View>
            <DictationStatus dictation={dictation} />
            <View style={styles.preview}>
              {parsed.projectQuery && (
                <Chip
                  icon="folder-outline"
                  label={projectId ? db.projects[projectId].title : `No project matches “${parsed.projectQuery}”`}
                  active={!!projectId}
                  color={projectId ? t.perspective.projects : t.overdue}
                />
              )}
              {parsed.tagNames.map((n) => (
                <Chip key={n} icon="pricetag-outline" label={n} active color={t.perspective.tags} />
              ))}
              {parsed.flagged && <Chip icon="flag" label="Flagged" active color={t.flag} />}
              {parsed.defer && <Chip icon="time-outline" label={`Defer ${formatRelative(parsed.defer)}`} active color={t.textSecondary} />}
              {parsed.due && <Chip icon="calendar-outline" label={`Due ${formatRelative(parsed.due)}`} active color={t.overdue} />}
              {parsed.estimatedMinutes !== null && <Chip icon="hourglass-outline" label={`${parsed.estimatedMinutes}m`} active />}
              {parsed.errors.map((e) => (
                <Chip key={e} icon="warning-outline" label={`Couldn't read ${e}`} active color={t.overdue} />
              ))}
            </View>
            <Text style={[styles.help, { color: t.textTertiary }]}>
              Shorthand: #tag  ::project  !  (flag)  @due(fri 5pm)  @defer(mon)  @est(30m)
            </Text>
            <View style={styles.buttons}>
              <Button title="Done" onPress={close} />
              <Button title="Save" kind="primary" icon="add" onPress={save} disabled={!parsed.title} />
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
  preview: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: space.sm, minHeight: 8 },
  help: { fontSize: font.small - 1, marginTop: space.md },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, marginTop: space.lg },
});
