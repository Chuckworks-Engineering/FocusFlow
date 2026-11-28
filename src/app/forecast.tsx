import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { actionCount, forecastDays, forecastSections } from '../domain/perspectives';
import { useIndex } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { font, radius, space, useTheme } from '../ui/theme';

export default function Forecast() {
  const t = useTheme();
  const index = useIndex();
  const [day, setDay] = useState<string | undefined>(undefined);
  const days = useMemo(() => forecastDays(index), [index]);
  const sections = useMemo(() => forecastSections(index, day), [index, day]);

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
          </Pressable>
        );
      })}
    </ScrollView>
  );

  return (
    <Screen title="Forecast" icon="calendar" color={t.perspective.forecast} help="forecast" count={actionCount(index, sections)} subtitle={day ? 'Tap the selected day again to show everything' : undefined}>
      <View>{strip}</View>
      <Outline index={index} sections={sections} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  strip: { paddingHorizontal: space.lg, paddingBottom: space.sm, gap: space.sm },
  day: { width: 64, alignItems: 'center', paddingVertical: 8, borderRadius: radius.md, borderWidth: 1 },
  dayLabel: { fontSize: font.tiny, fontWeight: '600' },
  dayNum: { fontSize: 22, fontWeight: '700', marginVertical: 2 },
  dayCount: { fontSize: font.small, fontWeight: '600' },
});
