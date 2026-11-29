/** Settings → Calendar in Forecast (Android): show events from the phone's calendars, and which ones. */
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Linking, StyleSheet, Switch, Text, View } from 'react-native';
import { calendarPermission, type DeviceCalendar, listDeviceCalendars, requestCalendarAccess } from '../../calendar/deviceCalendar';
import { calendarShown, toggleCalendar } from '../../domain/calendarEvents';
import { useStore } from '../../store/useStore';
import { Button } from '../primitives';
import { font, space, useTheme } from '../theme';

export function CalendarSettingsSection() {
  const t = useTheme();
  const settings = useStore((s) => s.calendar);
  const [permission, setPermission] = useState<'granted' | 'denied' | 'undetermined' | null>(null);
  const [calendars, setCalendars] = useState<DeviceCalendar[] | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const p = await calendarPermission();
        if (!live) return;
        setPermission(p);
        if (p === 'granted' && settings.enabled) {
          const list = await listDeviceCalendars();
          if (live) setCalendars(list);
        }
      } catch (e) {
        console.warn('FocusFlow: could not read calendars', e);
        if (live) setCalendars([]);
      }
    })();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setReload((n) => n + 1);
    });
    return () => {
      live = false;
      sub.remove();
    };
  }, [settings.enabled, reload]);

  const setEnabled = async (on: boolean) => {
    if (on && permission !== 'granted') {
      const ok = await requestCalendarAccess();
      setPermission(ok ? 'granted' : await calendarPermission());
      if (!ok) return;
    }
    useStore.getState().setCalendar({ ...settings, enabled: on });
  };

  const allIds = (calendars ?? []).map((c) => c.id);
  return (
    <View style={{ gap: space.md }}>
      <Text style={{ color: t.textSecondary, fontSize: font.small, lineHeight: 19 }}>
        Shows events from this phone’s calendars next to your actions in Forecast, so you can see how much time each day has. FocusFlow only reads them; nothing is
        changed, stored or synced.
      </Text>
      <View style={styles.row}>
        <Text style={{ color: t.text, fontSize: font.body, flex: 1 }}>Show calendar events in Forecast</Text>
        <Switch
          value={settings.enabled && permission === 'granted'}
          onValueChange={(v) => void setEnabled(v)}
          trackColor={{ true: t.accent, false: t.border }}
          accessibilityLabel="Show calendar events in Forecast"
        />
      </View>
      {permission === 'denied' && (
        <View style={{ gap: space.sm }}>
          <Text style={{ color: t.overdue, fontSize: font.small }}>Calendar access is turned off for FocusFlow. Allow it in the system settings to show events.</Text>
          <View style={{ alignSelf: 'flex-start' }}>
            <Button title="Open system settings" icon="settings-outline" onPress={() => void Linking.openSettings()} />
          </View>
        </View>
      )}
      {settings.enabled && permission === 'granted' && (
        <View style={{ gap: 2 }}>
          <Text style={{ color: t.textSecondary, fontSize: font.small, fontWeight: '600', marginBottom: space.xs }}>Calendars</Text>
          {calendars === null && <ActivityIndicator />}
          {calendars?.length === 0 && <Text style={{ color: t.textTertiary, fontSize: font.small }}>No calendars on this phone.</Text>}
          {calendars?.map((c) => (
            <View key={c.id} style={styles.row}>
              <View style={[styles.swatch, { backgroundColor: c.color || t.perspective.forecast }]} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.text, fontSize: font.body }}>{c.title}</Text>
                {!!c.source && <Text style={{ color: t.textTertiary, fontSize: font.small - 1 }}>{c.source}</Text>}
              </View>
              <Switch
                value={calendarShown(settings, c.id)}
                onValueChange={() => useStore.getState().setCalendar(toggleCalendar(settings, allIds, c.id))}
                trackColor={{ true: t.accent, false: t.border }}
                accessibilityLabel={`Show ${c.title}`}
              />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 40 },
  swatch: { width: 12, height: 12, borderRadius: 6 },
});
