import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useCalendarEvents } from '../calendar/useCalendarEvents';
import { eventCountsByDay, eventsOnDay } from '../domain/calendarEvents';
import { addDays, startOfDay } from '../domain/dates';
import { actionCount, forecastDayKey, forecastDays, forecastSections, type Section } from '../domain/perspectives';
import { CalendarEventList } from '../ui/components/CalendarEvents';
import { useIndex } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { useResettable } from '../ui/useResettable';
import { font, radius, space, useTheme } from '../ui/theme';

/** Days in the strip (Today and the next 6). */
const STRIP_DAYS = 7;

export default function Forecast() {
  const t = useTheme();
  const index = useIndex();
  // `forecast?date=YYYY-MM-DD` (e.g. a day tapped in the calendar widget) opens on that day;
  // a day past the strip gets its own entry after Future.
  const { date } = useLocalSearchParams<{ date?: string }>();
  const linked = forecastDayKey(index, typeof date === 'string' ? date : undefined);
  const [day, setDay] = useResettable<string | undefined>(linked, date);
  const extraDay = linked && linked !== 'past' ? Number(linked.slice(1)) : undefined;
  const days = useMemo(() => forecastDays(index, STRIP_DAYS, extraDay), [index, extraDay]);
  // Calendar events for the days shown (Today and the next 6, and a linked later day), when turned on in Settings.
  const today = startOfDay(index.now).getTime();
  const eventSpan = Math.max(STRIP_DAYS, (extraDay ?? 0) + 1);
  const range = useMemo(() => ({ from: new Date(today), to: addDays(new Date(today), eventSpan - 1) }), [today, eventSpan]);
  const events = useCalendarEvents(range.from, range.to);
  const eventDays = useMemo(() => eventCountsByDay(events, range.from, eventSpan), [events, range.from, eventSpan]);
  const sections = useMemo(() => forecastSections(index, day, STRIP_DAYS, eventDays), [index, day, eventDays]);
  const dayOf = (s: Section): Date | null => (/^d\d+$/.test(s.key) ? addDays(range.from, Number(s.key.slice(1))) : null);
  const sectionExtra = (s: Section) => {
    const d = dayOf(s);
    return d && events.length ? <CalendarEventList events={eventsOnDay(events, d)} day={d} /> : null;
  };

  const strip = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
      {days.map((d) => {
        const active = day === d.key;
        const color = d.tone === 'overdue' && d.count ? t.overdue : d.tone === 'today' ? t.accent : t.text;
        return (
          <Pressable
            key={d.key}
            onPress={() => setDay(active ? undefined : d.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[
              styles.day,
              { borderColor: active ? t.perspective.forecast : t.border, backgroundColor: active ? `${t.perspective.forecast}14` : t.surface },
            ]}
          >
            <Text style={[styles.dayLabel, { color: t.textSecondary }]}>{d.label}</Text>
            {d.date && <Text style={[styles.dayNum, { color }]}>{d.date.getDate()}</Text>}
            {!d.date && <Text style={[styles.dayNum, { color }]}>{d.key === 'past' ? '‹' : '›'}</Text>}
            <Text style={[styles.dayCount, { color: d.count ? color : t.textTertiary }]}>{d.count || '–'}</Text>
            {!!eventDays[d.key] && (
              <View
                style={[styles.eventDot, { backgroundColor: t.perspective.forecast }]}
                accessibilityLabel={`${eventDays[d.key]} calendar ${eventDays[d.key] === 1 ? 'event' : 'events'}`}
              />
            )}
          </Pressable>
        );
      })}
    </ScrollView>
  );

  return (
    <Screen title="Forecast" icon="calendar" color={t.perspective.forecast} help="forecast" count={actionCount(index, sections)} subtitle={day ? 'Tap the selected day again to show everything' : undefined}>
      <View>{strip}</View>
      <Outline index={index} sections={sections} sectionExtra={sectionExtra} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  strip: { paddingHorizontal: space.lg, paddingBottom: space.sm, gap: space.sm },
  day: { width: 64, alignItems: 'center', paddingVertical: 8, borderRadius: radius.md, borderWidth: 1 },
  dayLabel: { fontSize: font.tiny, fontWeight: '600' },
  dayNum: { fontSize: 22, fontWeight: '700', marginVertical: 2 },
  dayCount: { fontSize: font.small, fontWeight: '600' },
  eventDot: { position: 'absolute', top: 6, right: 6, width: 6, height: 6, borderRadius: 3 },
});
