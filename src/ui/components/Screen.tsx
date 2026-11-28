import { type ReactNode, useRef, useState } from 'react';
import { Linking, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { type ListSort, SORT_LABELS, type ViewFilter } from '../../domain/perspectives';
import { useStore } from '../../store/useStore';
import { FocusPill } from './FocusPicker';
import { TopBar } from './MobileChrome';
import { Button, HoverPressable, Icon, IconButton, type IconName, noOutline, Segmented, useIsWide } from '../primitives';
import { VIEW_HELP, type ViewHelpKey } from '../viewHelp';
import { font, radius, space, useTheme } from '../theme';

export const FILTER_OPTIONS: { value: ViewFilter; label: string }[] = [
  { value: 'available', label: 'Available' },
  { value: 'remaining', label: 'Remaining' },
  { value: 'all', label: 'All' },
];

export function Screen({
  title,
  icon,
  color,
  subtitle,
  filter,
  onFilter,
  actions,
  children,
  fab = true,
  count,
  countNoun = ['action', 'actions'],
  help,
  sort,
  sortOptions,
  onSort,
  onRename,
  renameLabel = 'Rename',
}: {
  title: string;
  /** Makes the title editable in place: tap it, type, and press Enter or tap away. */
  onRename?: (title: string) => void;
  renameLabel?: string;
  icon?: IconName;
  color?: string;
  subtitle?: string;
  filter?: ViewFilter;
  onFilter?: (f: ViewFilter) => void;
  actions?: ReactNode;
  /** Number of actions listed, shown quietly next to the title. */
  count?: number;
  /** Singular and plural words for the count (default: action, actions). */
  countNoun?: [string, string];
  /** Explanation behind the (?) button. */
  help?: ViewHelpKey;
  sort?: ListSort;
  sortOptions?: ListSort[];
  onSort?: (s: ListSort) => void;
  children: ReactNode;
  /** Show the floating quick-entry button on phones. */
  fab?: boolean;
}) {
  const t = useTheme();
  const wide = useIsWide();
  const selecting = useStore((s) => s.selecting || s.selectedIds.length > 1);
  const [helpOpen, setHelpOpen] = useState(false);
  const showSort = !!(sort && sortOptions && onSort);
  const countText = count === undefined ? null : `${count} ${count === 1 ? countNoun[0] : countNoun[1]}`;
  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      {!wide && <TopBar title={title} />}
      <View style={[styles.header, { paddingTop: wide ? space.lg : space.md }]}>
        <View style={styles.titleRow}>
          {icon && <Icon name={icon} size={24} color={color ?? t.accent} />}
          {onRename ? (
            <EditableTitle title={title} onRename={onRename} label={renameLabel} />
          ) : (
            <Text numberOfLines={1} style={[styles.title, { color: t.text }]}>
              {title}
            </Text>
          )}
          {help && <IconButton name="help-circle-outline" size={18} label={`About ${VIEW_HELP[help].title}`} onPress={() => setHelpOpen(true)} />}
          {wide && countText && (
            <Text numberOfLines={1} style={[styles.count, { color: t.textTertiary }]}>
              {countText}
            </Text>
          )}
          <View style={styles.actions}>{actions}</View>
        </View>
        {/* Phones: the count goes under the title, so the title keeps its room. */}
        {(!!subtitle || (!wide && countText)) && (
          <Text style={[styles.subtitle, { color: t.textSecondary }]}>{[!wide && countText, subtitle].filter(Boolean).join(' · ')}</Text>
        )}
        <FocusPill />
        {((filter && onFilter) || showSort) && (
          <View style={styles.controls}>
            {filter && onFilter && (wide ? <Segmented options={FILTER_OPTIONS} value={filter} onChange={onFilter} /> : <FilterMenu value={filter} onChange={onFilter} />)}
            {showSort && (
              <View style={{ marginLeft: 'auto' }}>
                <OptionMenu
                  heading="SORT BY"
                  icon="swap-vertical"
                  label="Sort"
                  options={sortOptions!.map((value) => ({ value, label: SORT_LABELS[value] }))}
                  value={sort!}
                  onChange={onSort!}
                />
              </View>
            )}
          </View>
        )}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
      {help && <HelpSheet help={help} open={helpOpen} onClose={() => setHelpOpen(false)} />}
      {!wide && fab && !selecting && (
        <Pressable
          onPress={() => useStore.getState().setUI({ quickEntryOpen: true })}
          accessibilityLabel="Quick entry"
          style={[styles.fab, { backgroundColor: t.accent, bottom: 20 }]}
        >
          <Icon name="add" size={30} color={t.accentText} />
        </Pressable>
      )}
    </View>
  );
}

/** Compact dropdown for the Available / Remaining / All view filter (phones). */
export function FilterMenu({ value, onChange }: { value: ViewFilter; onChange: (f: ViewFilter) => void }) {
  return <OptionMenu heading="SHOW" icon="options-outline" label="Show" options={FILTER_OPTIONS} value={value} onChange={onChange} />;
}

/** A chip showing the current choice that opens a small menu of options. */
export function OptionMenu<T extends string>({
  heading,
  icon,
  label: name,
  options,
  value,
  onChange,
}: {
  heading: string;
  icon: IconName;
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const label = options.find((o) => o.value === value)?.label ?? value;
  return (
    <>
      <HoverPressable
        onPress={() => setOpen(true)}
        style={[styles.chip, { borderColor: t.border, backgroundColor: t.surface }]}
        hoverStyle={{ backgroundColor: t.hover }}
        accessibilityRole="button"
        accessibilityLabel={`${name}: ${label}`}
      >
        <Icon name={icon} size={16} color={t.textSecondary} />
        <Text style={{ color: t.text, fontSize: font.small }}>{label}</Text>
        <Icon name="chevron-down" size={14} color={t.textTertiary} />
      </HoverPressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent navigationBarTranslucent>
        <Pressable style={styles.menuBackdrop} onPress={() => setOpen(false)}>
          <View style={[styles.menu, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Text style={[styles.menuTitle, { color: t.textTertiary }]}>{heading}</Text>
            {options.map((o) => (
              <HoverPressable
                key={o.value}
                onPress={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                style={styles.menuItem}
                hoverStyle={{ backgroundColor: t.hover }}
                accessibilityRole="menuitem"
                accessibilityLabel={o.label}
                accessibilityState={{ selected: o.value === value }}
              >
                <Text style={{ color: t.text, fontSize: font.body, flex: 1 }}>{o.label}</Text>
                {o.value === value && <Icon name="checkmark" size={18} color={t.accent} />}
              </HoverPressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

/** The (?) explanation for a view. */
function HelpSheet({ help, open, onClose }: { help: ViewHelpKey; open: boolean; onClose: () => void }) {
  const t = useTheme();
  const h = VIEW_HELP[help];
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={styles.menuBackdrop} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={[styles.help, { backgroundColor: t.surface, borderColor: t.border }]} onPress={() => {}}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="help-circle-outline" size={20} color={t.accent} />
            <Text style={{ color: t.text, fontSize: font.heading, fontWeight: '700', flex: 1 }}>{h.title}</Text>
          </View>
          <Text style={{ color: t.textSecondary, fontSize: font.body, lineHeight: 22 }}>{h.body}</Text>
          <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <Button title="Read more in the guide" icon="book-outline" onPress={() => Linking.openURL(h.link).catch(() => {})} />
            <Button title="Got it" kind="primary" onPress={onClose} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** A view title that turns into a text field when tapped. Empty or unchanged text is ignored. */
function EditableTitle({ title, onRename, label }: { title: string; onRename: (title: string) => void; label: string }) {
  const t = useTheme();
  const [draft, setDraft] = useState<string | null>(null);
  // Enter both submits and blurs; save once.
  const saved = useRef(false);
  const start = () => {
    saved.current = false;
    setDraft(title);
  };
  const save = () => {
    if (saved.current) return;
    saved.current = true;
    const next = draft?.trim();
    setDraft(null);
    if (next && next !== title) onRename(next);
  };
  if (draft === null) {
    return (
      <Pressable onPress={start} accessibilityRole="button" accessibilityLabel={`${label}: ${title}`} accessibilityHint="Tap to edit the name" style={styles.titlePress}>
        <Text numberOfLines={1} style={[styles.title, { color: t.text }]}>
          {title}
        </Text>
      </Pressable>
    );
  }
  return (
    <TextInput
      value={draft}
      onChangeText={setDraft}
      autoFocus
      selectTextOnFocus
      returnKeyType="done"
      blurOnSubmit
      onSubmitEditing={save}
      onBlur={save}
      onKeyPress={(e) => {
        if (e.nativeEvent.key === 'Escape') {
          saved.current = true;
          setDraft(null);
        }
      }}
      accessibilityLabel={label}
      style={[styles.title, styles.titleInput, { color: t.text, borderBottomColor: t.accent }, noOutline, Platform.OS === 'web' && styles.titleInputWeb]}
    />
  );
}

const styles = StyleSheet.create({
  titlePress: { flexShrink: 1 },
  titleInput: { flex: 1, padding: 0, margin: 0, borderBottomWidth: 2 },
  titleInputWeb: { minWidth: 0 } as object,
  count: { fontSize: font.small, marginLeft: 2 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
  help: { width: '100%', maxWidth: 460, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: space.md },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8 },
  menuBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)', justifyContent: 'center', alignItems: 'center', padding: space.xl },
  menu: { width: '100%', maxWidth: 300, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, paddingVertical: space.sm },
  menuTitle: { fontSize: font.tiny, fontWeight: '700', letterSpacing: 0.6, paddingHorizontal: space.lg, paddingVertical: 6 },
  menuItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: 12 },
  root: { flex: 1 },
  header: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  title: { fontSize: font.title, fontWeight: '700', flexShrink: 1 },
  subtitle: { fontSize: font.small, marginTop: 2 },
  actions: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 2 },
  fab: {
    position: 'absolute',
    right: 20,
    width: 58,
    height: 58,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
});
