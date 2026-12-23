import { useCalendars } from 'expo-localization';
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { addDays, formatRelative, fromISO, startOfDay, toISO, withTime } from '../../domain/dates';
import { parseDate } from '../../domain/parseDate';
import { weekStartFromLocale } from '../../domain/forecastCalendar';
import { describeRepeat, repeatWeekdays, WEEKDAY_SHORT, withWeekdays } from '../../domain/repeat';
import type { ISODate, RepeatMethod, RepeatRule, RepeatUnit } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { useResettable } from '../useResettable';
import { Chip, FieldLabel, HoverPressable, Icon, IconButton, type IconName, noOutline, Segmented } from '../primitives';
import { DatePickerModal } from './DatePicker';
import { font, radius, space, useTheme } from '../theme';

/**
 * A text input that keeps a local draft and commits it on blur, on submit, and when it goes away
 * (e.g. leaving the screen with the keyboard still open). With `submitOnEnter`, Enter commits a
 * multiline field (it wraps long text but holds one line, like a title) instead of adding a line.
 */
export function CommitInput({
  value,
  onCommit,
  placeholder,
  multiline,
  large,
  autoFocus,
  submitOnEnter,
}: {
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  large?: boolean;
  autoFocus?: boolean;
  submitOnEnter?: boolean;
}) {
  const t = useTheme();
  const [draft, setDraft] = useResettable(value);
  const commit = () => draft !== value && onCommit(draft);
  // Latest draft and handler, for committing on unmount.
  const pending = useRef({ draft, value, onCommit });
  useEffect(() => {
    pending.current = { draft, value, onCommit };
  });
  useEffect(
    () => () => {
      const p = pending.current;
      if (p.draft !== p.value) p.onCommit(p.draft);
    },
    [],
  );
  const enterSubmits = !multiline || submitOnEnter;
  return (
    <TextInput
      value={draft}
      onChangeText={setDraft}
      onBlur={commit}
      onSubmitEditing={enterSubmits ? commit : undefined}
      submitBehavior={multiline && submitOnEnter ? 'blurAndSubmit' : undefined}
      // React Native Web reads blurOnSubmit rather than submitBehavior.
      {...(multiline && submitOnEnter ? { blurOnSubmit: true } : null)}
      returnKeyType={enterSubmits ? 'done' : undefined}
      placeholder={placeholder}
      placeholderTextColor={t.textTertiary}
      multiline={multiline}
      autoFocus={autoFocus}
      style={[
        styles.input,
        { color: t.text, borderColor: t.border, backgroundColor: t.surface },
        large && { fontSize: font.heading + 1, fontWeight: '600' },
        multiline && { minHeight: large ? 44 : 110, textAlignVertical: 'top' },
        noOutline,
      ]}
    />
  );
}

/** Natural-language date field with quick picks. */
export function DateField({
  label,
  value,
  kind,
  onChange,
  inheritedHint,
}: {
  label: string;
  value: ISODate | null;
  kind: 'due' | 'defer';
  onChange: (v: ISODate | null) => void;
  /** Shown when the item has no own date but inherits one. */
  inheritedHint?: string | null;
}) {
  const t = useTheme();
  const settings = useStore((s) => s.db.settings);
  const defaultTime = kind === 'due' ? settings.defaultDueTime : settings.defaultDeferTime;
  const current = fromISO(value);
  const shown = current ? formatRelative(current, new Date()) : '';
  const [editing, setDraft] = useState(shown);
  const [focused, setFocused] = useState(false);
  const [picking, setPicking] = useState(false);
  const draft = focused ? editing : shown;

  const parsed = focused && draft.trim() && draft !== shown ? parseDate(draft, new Date(), defaultTime) : null;
  const commit = () => {
    setFocused(false);
    const text = draft.trim();
    if (!text) {
      if (value) onChange(null);
      return;
    }
    if (text === shown) return;
    const d = parseDate(text, new Date(), defaultTime);
    if (d) onChange(toISO(d));
    else setDraft(shown);
  };
  const quick = (days: number) => onChange(toISO(withTime(addDays(startOfDay(new Date()), days), defaultTime)));
  const nextWeekDays = ((8 - new Date().getDay()) % 7) || 7; // next Monday

  return (
    <View style={styles.field}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.row}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onFocus={() => {
            setDraft(shown);
            setFocused(true);
          }}
          onBlur={commit}
          onSubmitEditing={commit}
          placeholder={inheritedHint ? `Inherits ${inheritedHint}` : 'e.g. tomorrow 5pm, fri, 3d, dec 24'}
          placeholderTextColor={t.textTertiary}
          style={[styles.input, styles.grow, { color: t.text, borderColor: t.border, backgroundColor: t.surface }, noOutline]}
        />
        <IconButton name="calendar-outline" label={`Choose the ${label.toLowerCase()} date from a calendar`} onPress={() => setPicking(true)} />
      </View>
      <DatePickerModal
        visible={picking}
        title={label}
        value={current}
        defaultTime={defaultTime}
        onPick={(d) => onChange(toISO(d))}
        onClose={() => setPicking(false)}
      />
      {focused && draft.trim() !== '' && draft !== shown && (
        <Text style={[styles.hint, { color: parsed ? t.accent : t.overdue }]}>
          {parsed ? `→ ${formatRelative(parsed, new Date())}` : 'Not a recognised date'}
        </Text>
      )}
      <View style={styles.chips}>
        <Chip label="Today" onPress={() => quick(0)} />
        <Chip label="Tomorrow" onPress={() => quick(1)} />
        <Chip label="Next Week" onPress={() => quick(nextWeekDays)} />
        {current && <Chip label="+1 day" onPress={() => onChange(toISO(addDays(current, 1)))} />}
        {current && <Chip label="Clear" icon="close" onPress={() => onChange(null)} />}
      </View>
    </View>
  );
}

const METHODS: { value: RepeatMethod | 'none'; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'fixed', label: 'Every' },
  { value: 'deferAgain', label: 'Defer again' },
  { value: 'dueAgain', label: 'Due again' },
];
const UNITS: { value: RepeatUnit; label: string }[] = [
  { value: 'day', label: 'Days' },
  { value: 'week', label: 'Weeks' },
  { value: 'month', label: 'Months' },
  { value: 'year', label: 'Years' },
];

export function RepeatField({ value, onChange }: { value: RepeatRule | null; onChange: (r: RepeatRule | null) => void }) {
  const t = useTheme();
  const weekStart = weekStartFromLocale(useCalendars()[0]?.firstWeekday);
  const chosen = value ? (repeatWeekdays(value) ?? []) : [];
  const toggleDay = (d: number) => {
    if (!value) return;
    onChange(withWeekdays(value, chosen.includes(d) ? chosen.filter((x) => x !== d) : [...chosen, d]));
  };
  const [intervalDraft, setInterval_] = useState<string | null>(null);
  const interval = intervalDraft ?? String(value?.interval ?? 1);
  return (
    <View style={styles.field}>
      <FieldLabel>Repeat</FieldLabel>
      <Segmented
        options={METHODS}
        value={value?.method ?? 'none'}
        onChange={(m) => onChange(m === 'none' ? null : { method: m, unit: value?.unit ?? 'week', interval: value?.interval ?? 1 })}
      />
      {value && (
        <>
          <View style={[styles.row, { marginTop: space.sm }]}>
            <TextInput
              value={interval}
              onChangeText={setInterval_}
              onBlur={() => {
                const n = Math.max(1, Math.min(999, Math.floor(Number(interval) || 1)));
                setInterval_(null);
                onChange({ ...value, interval: n });
              }}
              keyboardType="number-pad"
              style={[styles.input, styles.small, { color: t.text, borderColor: t.border, backgroundColor: t.surface }, noOutline]}
            />
            <Segmented options={UNITS} value={value.unit} onChange={(u) => onChange(withWeekdays({ ...value, unit: u }, u === 'week' ? chosen : []))} />
          </View>
          {value.unit === 'week' && (
            <View style={styles.days} accessibilityLabel="Repeat on days">
              {Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7).map((d) => {
                const on = chosen.includes(d);
                return (
                  <Pressable
                    key={d}
                    onPress={() => toggleDay(d)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    style={[styles.day, { borderColor: on ? t.accent : t.border, backgroundColor: on ? `${t.accent}1F` : t.surface }]}
                  >
                    <Text style={{ fontSize: font.small, color: on ? t.accent : t.textSecondary, fontWeight: on ? '600' : '400' }}>{WEEKDAY_SHORT[d]}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          <Text style={[styles.hint, { color: t.textSecondary }]}>{describeRepeat(value, weekStart)}</Text>
        </>
      )}
    </View>
  );
}

export interface PickerItem {
  id: string | null;
  label: string;
  sublabel?: string;
  icon?: IconName;
  color?: string;
}

/** A searchable list in a modal sheet. */
export function PickerModal({
  visible,
  title,
  items,
  selectedId,
  onPick,
  onClose,
  onCreate,
  createNoun,
  createIn,
}: {
  visible: boolean;
  title: string;
  items: PickerItem[];
  selectedId?: string | null;
  onPick: (id: string | null) => void;
  onClose: () => void;
  /** Offers "New <noun> “…”" for what's typed in the search field, when nothing has that name. */
  onCreate?: (name: string, inId: string | null) => void;
  createNoun?: string;
  /**
   * Where a new item can go (e.g. folders for a new project): one "New … in <label>" row each,
   * after the plain one (id null). Without it, there's just the plain row.
   */
  createIn?: { id: string; label: string }[];
}) {
  const t = useTheme();
  const [q, setQ] = useState('');
  const shown = useMemo(
    () => items.filter((i) => !q || i.label.toLowerCase().includes(q.toLowerCase()) || i.sublabel?.toLowerCase().includes(q.toLowerCase())),
    [items, q],
  );
  const name = q.trim();
  const canCreate = !!onCreate && !!name && !items.some((i) => i.label.trim().toLowerCase() === name.toLowerCase());
  const close = () => {
    setQ('');
    onClose();
  };
  const pick = (id: string | null) => {
    onPick(id);
    close();
  };
  const create = (inId: string | null = null) => {
    onCreate?.(name, inId);
    close();
  };
  const createRows = canCreate ? [{ id: null as string | null, label: '' }, ...(createIn ?? [])] : [];
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={[styles.sheet, { backgroundColor: t.surface, borderColor: t.border }]} onPress={() => {}}>
          <Text style={[styles.sheetTitle, { color: t.text }]}>{title}</Text>
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            placeholder={onCreate ? `Search or create a ${createNoun ?? 'new one'}` : 'Search'}
            placeholderTextColor={t.textTertiary}
            onSubmitEditing={() => (shown[0] ? pick(shown[0].id) : canCreate && create(null))}
            style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.surfaceAlt }, noOutline]}
          />
          <FlatList
            data={shown}
            keyExtractor={(i) => i.id ?? '__none'}
            style={{ maxHeight: 380, marginTop: space.sm }}
            keyboardShouldPersistTaps="handled"
            ListFooterComponent={
              createRows.length ? (
                <>
                  {createRows.map((c) => (
                    <HoverPressable
                      key={c.id ?? '__top'}
                      onPress={() => create(c.id)}
                      style={styles.pickRow}
                      hoverStyle={{ backgroundColor: t.hover }}
                      accessibilityRole="button"
                      accessibilityLabel={`New ${createNoun ?? 'item'} ${name}${c.id ? ` in ${c.label}` : ''}`}
                    >
                      <Icon name="add-circle-outline" size={16} color={t.accent} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: t.accent, fontSize: font.body }} numberOfLines={2}>
                          New {createNoun ?? 'item'} “{name}”
                        </Text>
                        {!!c.id && <Text style={{ color: t.textTertiary, fontSize: font.small - 1 }}>in {c.label}</Text>}
                      </View>
                    </HoverPressable>
                  ))}
                </>
              ) : undefined
            }
            renderItem={({ item }) => (
              <HoverPressable
                onPress={() => pick(item.id)}
                style={[styles.pickRow, item.id === selectedId && { backgroundColor: t.selection }]}
                hoverStyle={{ backgroundColor: t.hover }}
              >
                {item.icon && <Icon name={item.icon} size={16} color={item.color} />}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.text, fontSize: font.body }}>{item.label}</Text>
                  {!!item.sublabel && <Text style={{ color: t.textTertiary, fontSize: font.small - 1 }}>{item.sublabel}</Text>}
                </View>
                {item.id === selectedId && <Icon name="checkmark" size={16} color={t.accent} />}
              </HoverPressable>
            )}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** A button that shows the current choice and opens a PickerModal. */
export function PickerField(props: {
  label: string;
  valueLabel: string;
  valueIcon?: IconName;
  title: string;
  items: PickerItem[];
  selectedId: string | null;
  onPick: (id: string | null) => void;
  onCreate?: (name: string, inId: string | null) => void;
  createNoun?: string;
  createIn?: { id: string; label: string }[];
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.field}>
      <FieldLabel>{props.label}</FieldLabel>
      <HoverPressable
        onPress={() => setOpen(true)}
        style={[styles.input, styles.row, { borderColor: t.border, backgroundColor: t.surface }]}
        hoverStyle={{ backgroundColor: t.hover }}
      >
        {props.valueIcon && <Icon name={props.valueIcon} size={15} />}
        <Text style={{ color: t.text, fontSize: font.body, flex: 1 }} numberOfLines={1}>
          {props.valueLabel}
        </Text>
        <Icon name="chevron-down" size={14} color={t.textTertiary} />
      </HoverPressable>
      <PickerModal
        visible={open}
        title={props.title}
        items={props.items}
        selectedId={props.selectedId}
        onPick={props.onPick}
        onCreate={props.onCreate}
        createNoun={props.createNoun}
        createIn={props.createIn}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: space.lg },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: font.body,
  },
  small: { width: 64, textAlign: 'center' },
  grow: { flex: 1, minWidth: 0 },
  hint: { fontSize: font.small, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: space.sm },
  days: { flexDirection: 'row', gap: 4, marginTop: space.sm },
  day: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 6, borderWidth: 1, borderRadius: 999 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'flex-start', paddingTop: '12%', paddingHorizontal: space.lg },
  sheet: {
    width: '100%',
    maxWidth: 460,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 12,
  },
  sheetTitle: { fontSize: font.heading, fontWeight: '700', marginBottom: space.md },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 8, borderRadius: radius.sm },
});

/** Simple modal asking for a name (React Native has no cross-platform prompt). */
export function NameModal({
  visible,
  title,
  initial = '',
  confirmLabel = 'Save',
  onSubmit,
  onClose,
  extra,
}: {
  visible: boolean;
  title: string;
  initial?: string;
  confirmLabel?: string;
  onSubmit: (name: string) => void;
  onClose: () => void;
  extra?: React.ReactNode;
}) {
  const t = useTheme();
  const [name, setName] = useResettable(initial, `${visible}:${initial}`);
  const submit = () => {
    if (!name.trim()) return;
    onSubmit(name.trim());
    onClose();
  };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: t.surface, borderColor: t.border }]} onPress={() => {}}>
          <Text style={[styles.sheetTitle, { color: t.text }]}>{title}</Text>
          <TextInput
            autoFocus
            value={name}
            onChangeText={setName}
            onSubmitEditing={submit}
            onKeyPress={(e) => e.nativeEvent.key === 'Escape' && onClose()}
            placeholder="Name"
            placeholderTextColor={t.textTertiary}
            style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.surfaceAlt }, noOutline]}
          />
          {extra}
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, marginTop: space.lg }}>
            <ModalButton label="Cancel" onPress={onClose} />
            <ModalButton label={confirmLabel} onPress={submit} primary />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function ModalButton({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: space.md,
        paddingVertical: 8,
        borderRadius: radius.sm,
        backgroundColor: primary ? t.accent : t.surfaceAlt,
      }}
    >
      <Text style={{ color: primary ? t.accentText : t.text, fontWeight: '600', fontSize: font.small }}>{label}</Text>
    </Pressable>
  );
}
