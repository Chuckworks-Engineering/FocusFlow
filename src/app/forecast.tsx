import { useCalendars } from 'expo-localization';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useCalendarEvents } from '../calendar/useCalendarEvents';
import { eventCountsByDay, eventsOnDay } from '../domain/calendarEvents';
import { addDays, startOfDay } from '../domain/dates';
import { forecastCalendarMonth, monthFrom, monthGridRange, weekStartFromLocale } from '../domain/forecastCalendar';
import { actionCount, forecastDayKey, forecastDays, forecastSections, type Section } from '../domain/perspectives';
import { CalendarEventList } from '../ui/components/CalendarEvents';
import { useIndex, useStore } from '../store/useStore';
import { ForecastCalendar } from '../ui/components/ForecastCalendar';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { Segmented } from '../ui/primitives';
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
  const extraDay = linked?.startsWith('d') ? Number(linked.slice(1)) : undefined;
  const days = useMemo(() => forecastDays(index, STRIP_DAYS, extraDay), [index, extraDay]);

  // List or month calendar (a per-device preference); the calendar pages months from this one.
  const calendarView = useStore((s) => s.forecastCalendar);
  const [monthOffset, setMonthOffset] = useState(0);
  const weekStart = weekStartFromLocale(useCalendars()[0]?.firstWeekday);
  const today = startOfDay(index.now).getTime();
  const month = useMemo(() => monthFrom(new Date(today), monthOffset), [today, monthOffset]);

  // Calendar events, when turned on in Settings: for the list, the days shown (Today and the
  // next 6, and a linked earlier or later day); for the calendar, the weeks of the month shown.
  const first = Math.min(0, extraDay ?? 0);
  const last = Math.max(STRIP_DAYS - 1, extraDay ?? 0);
  const range = useMemo(
    () => (calendarView ? monthGridRange(month, weekStart) : { from: addDays(new Date(today), first), to: addDays(new Date(today), last) }),
    [calendarView, month, weekStart, today, first, last],
  );
  const events = useCalendarEvents(range.from, range.to);
  const eventDays = useMemo(() => {
    const counts = eventCountsByDay(events, new Date(today), last + 1);
    const before = extraDay !== undefined && extraDay < 0 ? eventsOnDay(events, addDays(new Date(today), extraDay)).length : 0;
    return before ? { ...counts, [`d${extraDay}`]: before } : counts;
  }, [events, today, last, extraDay]);
  const sections = useMemo(() => forecastSections(index, day, STRIP_DAYS, eventDays), [index, day, eventDays]);
  const calendar = useMemo(
    () => (calendarView ? forecastCalendarMonth(index, month, weekStart, events) : null),
    [calendarView, index, month, weekStart, events],
  );
  const dayOf = (s: Section): Date | null => (/^d-?\d+$/.test(s.key) ? addDays(new Date(today), Number(s.key.slice(1))) : null);
  // A day tapped in the calendar opens the list at that day.
  const openDay = (key: string) => {
    useStore.getState().setForecastCalendar(false);
    router.setParams({ date: key });
    setDay(forecastDayKey(index, key));
  };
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
    <Screen
      title="Forecast"
      icon="calendar"
      color={t.perspective.forecast}
      help="forecast"
      count={actionCount(index, sections)}
      subtitle={!calendarView && day ? 'Tap the selected day again to show everything' : undefined}
    >
      <View style={styles.layoutRow}>
        <Segmented
          options={[
            { value: 'list', label: 'List' },
            { value: 'calendar', label: 'Calendar' },
          ]}
          value={calendarView ? 'calendar' : 'list'}
          onChange={(v) => useStore.getState().setForecastCalendar(v === 'calendar')}
        />
      </View>
      {calendar ? (
        <ForecastCalendar
          month={calendar}
          onPrev={() => setMonthOffset(monthOffset - 1)}
          onNext={() => setMonthOffset(monthOffset + 1)}
          onToday={() => setMonthOffset(0)}
          showToday={monthOffset !== 0}
          onPick={openDay}
        />
      ) : (
        <>
          <View>{strip}</View>
          <Outline index={index} sections={sections} sectionExtra={sectionExtra} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  layoutRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: space.md, marginBottom: space.sm },
  strip: { paddingHorizontal: space.lg, paddingBottom: space.sm, gap: space.sm },
  day: { width: 64, alignItems: 'center', paddingVertical: 8, borderRadius: radius.md, borderWidth: 1 },
  dayLabel: { fontSize: font.tiny, fontWeight: '600' },
  dayNum: { fontSize: 22, fontWeight: '700', marginVertical: 2 },
  dayCount: { fontSize: font.small, fontWeight: '600' },
  eventDot: { position: 'absolute', top: 6, right: 6, width: 6, height: 6, borderRadius: 3 },
});
