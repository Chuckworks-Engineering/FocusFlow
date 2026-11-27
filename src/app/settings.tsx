import type React from 'react';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { parseTimeOfDay } from '../domain/dates';
import { type Database, emptyDatabase, type Settings } from '../domain/types';
import { migrate, useStore } from '../store/useStore';
import { sampleDatabase } from '../store/sample';
import { CommitInput } from '../ui/components/Fields';
import { Screen } from '../ui/components/Screen';
import { SHORTCUTS } from '../ui/components/Shortcuts';
import { Button, FieldLabel, Segmented } from '../ui/primitives';
import { font, radius, space, useTheme } from '../ui/theme';

function exportJson(db: Database) {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `focusflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importJson(onLoad: (db: Database) => void, onError: (msg: string) => void) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || !('tasks' in parsed)) throw new Error('Not a FocusFlow backup');
      onLoad(migrate(parsed));
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    }
  };
  input.click();
}

function confirmAction(message: string): boolean {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.confirm(message);
  return true;
}

export default function SettingsScreen() {
  const t = useTheme();
  const settings = useStore((s) => s.db.settings);
  const [message, setMessage] = useState<string | null>(null);
  const s = useStore.getState();
  const update = (patch: Partial<Settings>) => s.commit((db) => ({ ...db, settings: { ...db.settings, ...patch } }));
  const timeValid = (v: string) => /^\d{1,2}:\d{2}$/.test(v.trim());
  const normTime = (v: string) => {
    const [h, m] = parseTimeOfDay(v);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  return (
    <Screen title="Settings" icon="settings-outline" fab={false}>
      <ScrollView contentContainerStyle={styles.content}>
        <Section title="Appearance">
          <Segmented
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            value={settings.theme}
            onChange={(theme) => update({ theme })}
          />
        </Section>

        <Section title="Dates">
          <FieldLabel>“Due soon” means due within</FieldLabel>
          <Segmented
            options={[1, 2, 3, 5, 7].map((n) => ({ value: String(n), label: n === 1 ? '1 day' : `${n} days` }))}
            value={String(settings.dueSoonDays)}
            onChange={(v) => update({ dueSoonDays: Number(v) })}
          />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <FieldLabel>Default due time (24h)</FieldLabel>
              <CommitInput value={settings.defaultDueTime} onCommit={(v) => timeValid(v) && update({ defaultDueTime: normTime(v) })} />
            </View>
            <View style={{ flex: 1 }}>
              <FieldLabel>Default defer time (24h)</FieldLabel>
              <CommitInput value={settings.defaultDeferTime} onCommit={(v) => timeValid(v) && update({ defaultDeferTime: normTime(v) })} />
            </View>
          </View>
        </Section>

        <Section title="Review">
          <FieldLabel>Default review interval for new projects</FieldLabel>
          <Segmented
            options={[1, 7, 14, 30].map((n) => ({ value: String(n), label: n === 1 ? 'Daily' : n === 7 ? 'Weekly' : n === 14 ? '2 weeks' : 'Monthly' }))}
            value={String(settings.defaultReviewIntervalDays)}
            onChange={(v) => update({ defaultReviewIntervalDays: Number(v) })}
          />
        </Section>

        <Section title="Data">
          <Text style={[styles.help, { color: t.textSecondary }]}>
            Your data is stored only on this device ({Platform.OS === 'web' ? 'in this browser’s IndexedDB' : 'in app storage'}). There is no sync yet,
            so export a backup regularly.
          </Text>
          <View style={styles.buttons}>
            {Platform.OS === 'web' ? (
              <>
                <Button title="Export backup (JSON)" icon="download-outline" onPress={() => exportJson(useStore.getState().db)} />
                <Button
                  title="Import backup…"
                  icon="cloud-upload-outline"
                  onPress={() =>
                    importJson(
                      (db) => {
                        if (confirmAction('Replace all current data with this backup? (You can undo.)')) {
                          s.replaceDatabase(db);
                          setMessage('Backup imported.');
                        }
                      },
                      (err) => setMessage(`Import failed: ${err}`),
                    )
                  }
                />
              </>
            ) : (
              <Text style={[styles.help, { color: t.textTertiary }]}>Export and import on Android are planned; use the web app for backups for now.</Text>
            )}
            <Button
              title="Load sample data"
              icon="sparkles-outline"
              onPress={() => confirmAction('Replace all current data with the sample data? (You can undo.)') && s.replaceDatabase(sampleDatabase())}
            />
            <Button
              title="Erase all data"
              kind="danger"
              icon="trash-outline"
              onPress={() => confirmAction('Erase everything? (You can undo until you reload.)') && s.replaceDatabase(emptyDatabase())}
            />
          </View>
          {message && <Text style={[styles.help, { color: t.accent }]}>{message}</Text>}
        </Section>

        {Platform.OS === 'web' && (
          <Section title="Keyboard shortcuts">
            {SHORTCUTS.map(([k, d]) => (
              <View key={k} style={styles.shortcut}>
                <Text style={[styles.key, { color: t.text, borderColor: t.border, backgroundColor: t.surfaceAlt }]}>{k}</Text>
                <Text style={{ color: t.textSecondary, fontSize: font.small, flex: 1 }}>{d}</Text>
              </View>
            ))}
          </Section>
        )}
      </ScrollView>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={[styles.section, { borderColor: t.border, backgroundColor: t.surface }]}>
      <Text style={[styles.sectionTitle, { color: t.text }]}>{title}</Text>
      <View style={{ gap: space.md }}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg, maxWidth: 720, paddingBottom: 80 },
  section: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.lg },
  sectionTitle: { fontSize: font.heading, fontWeight: '700', marginBottom: space.md },
  row: { flexDirection: 'row', gap: space.md },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  help: { fontSize: font.small, lineHeight: 19 },
  shortcut: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  key: { minWidth: 150, fontSize: font.small, fontWeight: '600', borderWidth: StyleSheet.hairlineWidth, borderRadius: 5, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
});
