import { useCalendars } from "expo-localization";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { datePickerMonth, pickedDate } from "../../domain/datePicker";
import { formatRelative } from "../../domain/dates";
import { monthFrom, weekStartFromLocale } from "../../domain/forecastCalendar";
import { useResettable } from "../useResettable";
import { HoverPressable, IconButton } from "../primitives";
import { font, radius, space, useTheme } from "../theme";

/**
 * A month calendar in a dialog, for picking a Due or Defer date. Tapping a day picks it
 * (keeping the field's time, or `defaultTime` when it has none) and closes the dialog.
 */
export function DatePickerModal({
  visible,
  title,
  value,
  defaultTime,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  value: Date | null;
  /** "HH:MM", used when the field has no date yet. */
  defaultTime: string;
  onPick: (d: Date) => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const weekStart = weekStartFromLocale(useCalendars()[0]?.firstWeekday);
  const now = new Date();
  // Opens on the month of the field's date (or this month) each time it's shown.
  const [month, setMonth] = useResettable(
    monthFrom(value ?? now, 0),
    `${visible}:${value?.getTime() ?? ""}`,
  );
  const grid = datePickerMonth(month, weekStart, value, now);
  const pick = (day: Date) => {
    onPick(pickedDate(day, value, defaultTime));
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.sheet,
            { backgroundColor: t.surface, borderColor: t.border },
          ]}
          onPress={() => {}}
        >
          <Text style={[styles.sheetTitle, { color: t.text }]}>{title}</Text>
          <View style={styles.header}>
            <IconButton
              name="chevron-back"
              label="Previous month"
              onPress={() => setMonth(monthFrom(month, -1))}
            />
            <Text
              style={[styles.month, { color: t.text }]}
              accessibilityRole="header"
            >
              {grid.title}
            </Text>
            <IconButton
              name="chevron-forward"
              label="Next month"
              onPress={() => setMonth(monthFrom(month, 1))}
            />
          </View>
          <View style={styles.week}>
            {grid.weekdays.map((w) => (
              <Text key={w} style={[styles.weekday, { color: t.textTertiary }]}>
                {w}
              </Text>
            ))}
          </View>
          {grid.weeks.map((week) => (
            <View key={week[0].key} style={styles.week}>
              {week.map((c) => (
                <HoverPressable
                  key={c.key}
                  testID={`date-picker-${c.key}`}
                  accessibilityRole="button"
                  accessibilityLabel={formatRelative(c.date, now, false)}
                  accessibilityState={{ selected: c.selected }}
                  onPress={() => pick(c.date)}
                  style={[
                    styles.day,
                    c.today &&
                      !c.selected && { borderColor: t.accent, borderWidth: 1 },
                    c.selected && { backgroundColor: t.accent },
                  ]}
                  hoverStyle={
                    c.selected ? undefined : { backgroundColor: t.hover }
                  }
                >
                  <Text
                    style={[
                      styles.dayText,
                      {
                        color: c.selected
                          ? t.accentText
                          : c.inMonth
                            ? t.text
                            : t.textTertiary,
                      },
                      (c.today || c.selected) && { fontWeight: "700" },
                    ]}
                  >
                    {c.day}
                  </Text>
                </HoverPressable>
              ))}
            </View>
          ))}
          <View style={styles.footer}>
            <HoverPressable
              accessibilityRole="button"
              onPress={() => setMonth(monthFrom(now, 0))}
              style={styles.footerButton}
              hoverStyle={{ backgroundColor: t.hover }}
            >
              <Text style={[styles.footerText, { color: t.accent }]}>
                This month
              </Text>
            </HoverPressable>
            <HoverPressable
              accessibilityRole="button"
              onPress={onClose}
              style={[styles.footerButton, { backgroundColor: t.surfaceAlt }]}
              hoverStyle={{ backgroundColor: t.hover }}
            >
              <Text style={[styles.footerText, { color: t.text }]}>Cancel</Text>
            </HoverPressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: "12%",
    paddingHorizontal: space.lg,
  },
  sheet: {
    width: "100%",
    maxWidth: 380,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 12,
  },
  sheetTitle: {
    fontSize: font.heading,
    fontWeight: "700",
    marginBottom: space.sm,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: space.sm,
  },
  month: { fontSize: font.body, fontWeight: "600" },
  week: { flexDirection: "row" },
  weekday: {
    flex: 1,
    textAlign: "center",
    fontSize: font.small,
    paddingVertical: 4,
  },
  day: {
    flex: 1,
    aspectRatio: 1,
    maxHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    margin: 1,
  },
  dayText: { fontSize: font.body },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: space.md,
  },
  footerButton: {
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
  footerText: { fontWeight: "600", fontSize: font.small },
});
