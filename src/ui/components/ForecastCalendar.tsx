import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CalendarWidgetItem } from '../../domain/calendarWidget';
import { formatLongDate } from '../../domain/dates';
import type { ForecastCalendarCell, ForecastCalendarMonth } from '../../domain/forecastCalendar';
import { IconButton } from '../primitives';
import { font, radius, space, type Theme, useTheme } from '../theme';

/** Forecast's calendar view: a month grid; each day lists its first few items and opens that day. */
export function ForecastCalendar({
  month,
  onPrev,
  onNext,
  onToday,
  onPick,
  showToday,
}: {
  month: ForecastCalendarMonth;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  /** A day was tapped (local date, YYYY-MM-DD). */
  onPick: (key: string) => void;
  /** Offer a "Today" button (when another month is shown). */
  showToday: boolean;
}) {
  const t = useTheme();
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <IconButton name="chevron-back" label="Previous month" onPress={onPrev} />
        <Text style={[styles.title, { color: t.text }]} accessibilityRole="header">
          {month.title}
        </Text>
        <IconButton name="chevron-forward" label="Next month" onPress={onNext} />
        {showToday && (
          <Pressable onPress={onToday} accessibilityRole="button" hitSlop={8} style={[styles.todayButton, { borderColor: t.border }]}>
            <Text style={[styles.todayText, { color: t.accent }]}>Today</Text>
          </Pressable>
        )}
      </View>
      <View style={[styles.grid, { borderColor: t.border }]}>
        <View style={styles.week}>
          {month.weekdays.map((d) => (
            <Text key={d} style={[styles.weekday, { color: t.textSecondary }]}>
              {d}
            </Text>
          ))}
        </View>
        {month.weeks.map((week) => (
          <View key={week[0].key} style={styles.week}>
            {week.map((cell) => (
              <DayCell key={cell.key} cell={cell} onPress={() => onPick(cell.key)} />
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function itemColor(t: Theme, item: CalendarWidgetItem): string {
  switch (item.k) {
    case 'overdue':
      return t.overdue;
    case 'start':
      return t.deferred;
    case 'event':
      return item.c ?? t.textSecondary;
    default:
      return t.text;
  }
}

function DayCell({ cell, onPress }: { cell: ForecastCalendarCell; onPress: () => void }) {
  const t = useTheme();
  const more = cell.n - cell.items.length;
  const label = `${formatLongDate(cell.date)}: ${cell.n ? `${cell.n} ${cell.n === 1 ? 'item' : 'items'}` : 'nothing'}`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={`forecast-day-${cell.key}`}
      style={({ pressed }) => [
        styles.cell,
        { borderColor: t.border, backgroundColor: pressed ? t.hover : cell.inMonth ? t.surface : t.surfaceAlt },
      ]}
    >
      <View style={[styles.dayNum, cell.today && { backgroundColor: t.accent }]}>
        <Text
          style={[
            styles.dayNumText,
            { color: cell.today ? t.accentText : cell.inMonth ? (cell.past ? t.textSecondary : t.text) : t.textTertiary },
          ]}
        >
          {cell.date.getDate()}
        </Text>
      </View>
      {cell.items.map((item, i) => (
        <View key={i} style={styles.item}>
          {item.k === 'event' && <View style={[styles.eventBar, { backgroundColor: itemColor(t, item) }]} />}
          <Text numberOfLines={1} style={[styles.itemText, { color: item.k === 'event' ? t.textSecondary : itemColor(t, item) }]}>
            {item.t}
          </Text>
        </View>
      ))}
      {more > 0 && <Text style={[styles.more, { color: t.textTertiary }]}>+{more}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: space.md, paddingBottom: space.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginBottom: space.sm },
  title: { fontSize: font.heading, fontWeight: '700', minWidth: 150, textAlign: 'center' },
  todayButton: { marginLeft: 'auto', borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 4 },
  todayText: { fontSize: font.small, fontWeight: '600' },
  grid: { borderTopWidth: StyleSheet.hairlineWidth, borderLeftWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm, overflow: 'hidden' },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: font.tiny, fontWeight: '600', paddingVertical: 4 },
  cell: { flex: 1, minHeight: 84, padding: 2, borderRightWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  dayNum: { alignSelf: 'flex-start', minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  dayNumText: { fontSize: font.tiny, fontWeight: '700' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  eventBar: { width: 2, alignSelf: 'stretch', borderRadius: 1 },
  itemText: { flexShrink: 1, fontSize: 10, lineHeight: 13 },
  more: { fontSize: 10, fontWeight: '600' },
});
