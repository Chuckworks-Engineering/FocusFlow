import { useEffect, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, Switch, Text, View } from 'react-native';
import {
  getPermissionState,
  getPreciseTiming,
  type PermissionState,
  remindersSupported,
  requestPermission,
  requestPreciseTiming,
} from '../../notifications/platform';
import type { Settings } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { Button, FieldLabel, Segmented } from '../primitives';
import { font, space, useTheme } from '../theme';

const BEFORE_OPTIONS = [
  { value: '0', label: 'None' },
  { value: '15', label: '15 min' },
  { value: '60', label: '1 hour' },
  { value: '1440', label: '1 day' },
];

function Row({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: disabled ? t.textTertiary : t.text, fontSize: font.body }}>{label}</Text>
        {!!hint && <Text style={{ color: t.textTertiary, fontSize: font.small - 1, marginTop: 2 }}>{hint}</Text>}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: t.accent, false: t.border }} accessibilityLabel={label} />
    </View>
  );
}

export function RemindersSettings() {
  const t = useTheme();
  const settings = useStore((s) => s.db.settings);
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [precise, setPrecise] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const update = (patch: Partial<Settings>) => useStore.getState().commit((db) => ({ ...db, settings: { ...db.settings, ...patch } }));

  useEffect(() => {
    if (!remindersSupported) return;
    let alive = true;
    const refresh = () => {
      Promise.all([getPermissionState(), getPreciseTiming()])
        .then(([p, exact]) => {
          if (!alive) return;
          setPermission(p);
          setPrecise(exact);
        })
        .catch((e) => console.warn('FocusFlow: could not read notification permissions', e));
    };
    refresh();
    // Re-read when returning from system settings.
    const sub = AppState.addEventListener('change', (st) => st === 'active' && refresh());
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  if (!remindersSupported) {
    return (
      <Text style={[styles.help, { color: t.textSecondary }]}>
        Reminders are available in the Android app. Browsers can’t deliver scheduled reminders reliably when the tab is closed.
      </Text>
    );
  }

  const enable = async (on: boolean) => {
    if (!on) return update({ remindersEnabled: false });
    setBusy(true);
    try {
      const p = await requestPermission();
      setPermission(p);
      if (p === 'granted') update({ remindersEnabled: true });
    } finally {
      setBusy(false);
    }
  };

  const active = settings.remindersEnabled && permission === 'granted';
  return (
    <View style={{ gap: space.md }}>
      <Row
        label="Enable reminders"
        hint="Notifications for due dates, scheduled on this device."
        value={active}
        onChange={enable}
        disabled={busy}
      />
      {permission === 'denied' && (
        <View style={{ gap: space.sm }}>
          <Text style={[styles.help, { color: t.overdue }]}>
            Notifications are turned off for FocusFlow in system settings. Turn them on there, then come back.
          </Text>
          <View style={{ alignSelf: 'flex-start' }}>
            <Button title="Open system settings" icon="open-outline" onPress={() => Linking.openSettings()} />
          </View>
        </View>
      )}
      {settings.remindersEnabled && permission !== 'granted' && permission !== null && permission !== 'denied' && (
        <Text style={[styles.help, { color: t.dueSoon }]}>Reminders are on, but notification permission hasn’t been granted yet.</Text>
      )}
      {active && (
        <>
          <Row label="At the due time" value={settings.remindAtDue} onChange={(v) => update({ remindAtDue: v })} />
          <View>
            <FieldLabel>Also remind before due</FieldLabel>
            <Segmented options={BEFORE_OPTIONS} value={String(settings.remindMinutesBefore)} onChange={(v) => update({ remindMinutesBefore: Number(v) })} />
          </View>
          <Row
            label="When deferred actions become available"
            value={settings.remindWhenAvailable}
            onChange={(v) => update({ remindWhenAvailable: v })}
          />
          {Platform.OS === 'android' && precise === false && (
            <View style={{ gap: space.sm }}>
              <Text style={[styles.help, { color: t.textSecondary }]}>
                Android may deliver reminders a few minutes late to save battery. Allow “Alarms & reminders” for on-the-minute timing.
              </Text>
              <View style={{ alignSelf: 'flex-start' }}>
                <Button
                  title="Allow precise timing"
                  icon="alarm-outline"
                  onPress={async () => {
                    try {
                      setPrecise(await requestPreciseTiming());
                    } catch (e) {
                      console.warn('FocusFlow: exact alarm request failed', e);
                    }
                  }}
                />
              </View>
            </View>
          )}
          {Platform.OS === 'android' && precise === true && (
            <Text style={[styles.help, { color: t.textTertiary }]}>Precise timing is allowed.</Text>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  help: { fontSize: font.small, lineHeight: 19 },
});
