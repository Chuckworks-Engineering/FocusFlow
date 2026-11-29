import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useCalendarEvents } from '../calendar/useCalendarEvents';
import { eventCountsByDay, eventsOnDay } from '../domain/calendarEvents';
import { addDays, startOfDay } from '../domain/dates';
import { actionCount, forecastDays, forecastSections, type Section } from '../domain/perspectives';
import { CalendarEventList } from '../ui/components/CalendarEvents';
import { useIndex } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { font, radius, space, useTheme } from '../ui/theme';

export default function Forecast() {
  const t = useTheme();
  const index = useIndex();
  const [day, setDay] = useState<string | undefined>(undefined);
  const days = useMemo(() => forecastDays(index), [index]);
  // Calendar events for the days shown (Today and the next 6), when turned on in Settings.
  const today = startOfDay(index.now).getTime();
  const range = useMemo(() => ({ from: new Date(today), to: addDays(new Date(today), days.length - 2) }), [today, days.length]);
  const events = useCalendarEvents(range.from, range.to);
  const eventDays = useMemo(() => eventCountsByDay(events, range.from, days.length - 2), [events, range.from, days.length]);
  const sections = useMemo(() => forecastSections(index, day, days.length - 2, eventDays), [index, day, days.length, eventDays]);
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
