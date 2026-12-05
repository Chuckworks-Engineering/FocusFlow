import type React from 'react';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { parseTimeOfDay } from '../domain/dates';
import { emptyDatabase, type Settings } from '../domain/types';
import { useStore } from '../store/useStore';
import { useSync } from '../sync/controller';
import { router } from 'expo-router';
import { exportBackup, importBackup } from '../ui/backup';
import { confirm } from '../ui/confirm';
import { sampleDatabase } from '../store/sample';
import { CommitInput } from '../ui/components/Fields';
import { RemindersSettings } from '../ui/components/RemindersSettings';
import { CalendarSettingsSection } from '../ui/components/CalendarSettings';
import { StoragePersistence } from '../ui/components/StoragePersistence';
import { Screen } from '../ui/components/Screen';
import { SHORTCUTS } from '../ui/components/Shortcuts';
import { Button, Chip, FieldLabel, Segmented } from '../ui/primitives';
import { DEFAULT_SWIPE, MAX_LEFT_BUTTONS, SWIPE_ACTIONS, SWIPE_LABELS, toggleLeftButton } from '../domain/swipe';
import { font, radius, space, useTheme } from '../ui/theme';

export default function SettingsScreen() {
  const t = useTheme();
  const settings = useStore((s) => s.db.settings);
  const swipe = useStore((s) => s.swipe);
  const menuIcons = useStore((s) => s.menuIcons);
  const [message, setMessage] = useState<string | null>(null);
  const s = useStore.getState();
  const syncOn = useSync((x) => !!x.config);
  const syncPhase = useSync((x) => x.phase);
  const everywhere = syncOn ? ' Sync is on, so this also happens on your other devices.' : '';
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
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: t.text, fontSize: font.body }}>Icons in the menu</Text>
              <Text style={{ color: t.textSecondary, fontSize: font.small }}>Off gives a text-only side menu. Only on this device.</Text>
            </View>
            <Switch value={menuIcons} onValueChange={(on) => s.setMenuIcons(on)} trackColor={{ true: t.accent, false: t.border }} accessibilityLabel="Icons in the menu" />
          </View>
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

        <Section title="Reminders">
          <RemindersSettings />
        </Section>

        <Section title="Review">
          <FieldLabel>Default review interval for new projects</FieldLabel>
          <Segmented
            options={[1, 7, 14, 30].map((n) => ({ value: String(n), label: n === 1 ? 'Daily' : n === 7 ? 'Weekly' : n === 14 ? '2 weeks' : 'Monthly' }))}
            value={String(settings.defaultReviewIntervalDays)}
            onChange={(v) => update({ defaultReviewIntervalDays: Number(v) })}
          />
        </Section>

        {Platform.OS !== 'web' && (
          <Section title="Swipe actions">
            <Text style={[styles.help, { color: t.textSecondary }]}>
              What swiping an action row does on this device. Everything is also in the row’s ⋯ menu.
            </Text>
            <FieldLabel>Swipe right (all the way)</FieldLabel>
            <View style={styles.chips}>
              {SWIPE_ACTIONS.map((id) => (
                <Chip key={id} label={SWIPE_LABELS[id]} active={swipe.right === id} onPress={() => useStore.getState().setSwipe({ ...swipe, right: id })} />
              ))}
            </View>
            <FieldLabel>{`Swipe left: up to ${MAX_LEFT_BUTTONS} buttons`}</FieldLabel>
            <View style={styles.chips}>
              {SWIPE_ACTIONS.map((id) => (
                <Chip key={id} label={SWIPE_LABELS[id]} active={swipe.left.includes(id)} onPress={() => useStore.getState().setSwipe(toggleLeftButton(swipe, id))} />
              ))}
            </View>
            <View style={styles.buttons}>
              <Button title="Restore defaults" onPress={() => useStore.getState().setSwipe(DEFAULT_SWIPE)} />
            </View>
          </Section>
        )}

        {Platform.OS !== 'web' && (
          <Section title="Calendar in Forecast">
            <CalendarSettingsSection />
          </Section>
        )}

        <Section title="Sync">
          <Text style={[styles.help, { color: t.textSecondary }]}>
            {syncOn
              ? syncPhase === 'error'
                ? 'Sync is on, but the last sync failed.'
                : 'Sync is on. Changes are exchanged with your other devices, end-to-end encrypted.'
              : 'Keep your devices in step through a WebDAV folder (e.g. Nextcloud) or your own FocusFlow server. Your data is encrypted before it leaves this device.'}
          </Text>
          <View style={styles.buttons}>
            <Button title={syncOn ? 'Manage sync…' : 'Set up sync…'} icon="sync-outline" onPress={() => router.push('/sync')} />
          </View>
        </Section>

        <Section title="Data">
          <Text style={[styles.help, { color: t.textSecondary }]}>
            Your data is stored on this device ({Platform.OS === 'web' ? 'in this browser’s IndexedDB' : 'in app storage'})
            {syncOn ? ' and synced to your other devices.' : '. Sync is off, so export a backup regularly.'}
          </Text>
          <StoragePersistence />
          <View style={styles.buttons}>
            <Button
              title={Platform.OS === 'web' ? 'Export backup (JSON)' : 'Export / share backup'}
              icon="download-outline"
              onPress={() => exportBackup(useStore.getState().db).catch((e) => setMessage(`Export failed: ${e instanceof Error ? e.message : e}`))}
            />
            <Button
              title="Import backup…"
              icon="cloud-upload-outline"
              onPress={async () => {
                try {
                  const db = await importBackup();
                  if (!db) return;
                  if (await confirm('Import backup?', `This replaces all current data. You can undo it until the app restarts.${everywhere}`, 'Replace', true)) {
                    s.replaceDatabase(db);
                    setMessage('Backup imported.');
                  }
                } catch (e) {
                  setMessage(`Import failed: ${e instanceof Error ? e.message : e}`);
                }
              }}
            />
            <Button
              title="Load sample data"
              icon="sparkles-outline"
              onPress={async () => {
                if (await confirm('Load sample data?', `This replaces all current data. You can undo it until the app restarts.${everywhere}`, 'Replace', true))
                  s.replaceDatabase(sampleDatabase());
              }}
            />
            <Button
              title="Erase all data"
              kind="danger"
              icon="trash-outline"
              onPress={async () => {
                if (await confirm('Erase everything?', `All projects, actions and tags will be deleted. You can undo it until the app restarts.${everywhere}`, 'Erase', true))
                  s.replaceDatabase(emptyDatabase());
              }}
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
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.md },
  content: { padding: space.lg, gap: space.lg, maxWidth: 720, paddingBottom: 80 },
  section: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.lg },
  sectionTitle: { fontSize: font.heading, fontWeight: '700', marginBottom: space.md },
  row: { flexDirection: 'row', gap: space.md },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  help: { fontSize: font.small, lineHeight: 19 },
  shortcut: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  key: { minWidth: 150, fontSize: font.small, fontWeight: '600', borderWidth: StyleSheet.hairlineWidth, borderRadius: 5, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
});
