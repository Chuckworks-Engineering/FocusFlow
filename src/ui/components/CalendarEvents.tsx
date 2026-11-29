/** Calendar events under a Forecast day (read-only). */
import { StyleSheet, Text, View } from 'react-native';
import { type CalendarEvent, formatEventTime } from '../../domain/calendarEvents';
import { Icon } from '../primitives';
import { font, radius, space, useTheme } from '../theme';

export function CalendarEventList({ events, day }: { events: CalendarEvent[]; day: Date }) {
  const t = useTheme();
  if (!events.length) return null;
  return (
    <View style={[styles.card, { backgroundColor: t.surfaceAlt, borderColor: t.border }]} accessibilityLabel={`${events.length} calendar ${events.length === 1 ? 'event' : 'events'}`}>
      {events.map((e, i) => (
        <View key={e.id} style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border }]}>
          <View style={[styles.bar, { backgroundColor: e.color || t.perspective.forecast }]} />
          <Text style={[styles.time, { color: t.textSecondary }]}>{formatEventTime(e, day)}</Text>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ color: t.text, fontSize: font.body }}>
              {e.title}
            </Text>
            {!!e.location && (
              <View style={styles.loc}>
                <Icon name="location-outline" size={12} color={t.textTertiary} />
                <Text numberOfLines={1} style={{ color: t.textTertiary, fontSize: font.small, flex: 1 }}>
                  {e.location}
                </Text>
              </View>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.md, marginBottom: space.sm, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 8, paddingRight: space.md },
  bar: { width: 4, alignSelf: 'stretch', borderRadius: 2, marginLeft: 6 },
  time: { width: 112, fontSize: font.small, fontVariant: ['tabular-nums'] },
  loc: { flexDirection: 'row', alignItems: 'center', gap: 3 },
});
