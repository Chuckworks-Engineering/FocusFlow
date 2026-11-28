/** A ⋯ button that opens a small menu of actions (used in headers, lists and the sidebar). */
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { HoverPressable, Icon, IconButton, type IconName } from '../primitives';
import { font, radius, space, useTheme } from '../theme';

export interface MenuItem {
  label: string;
  icon: IconName;
  onPress: () => void;
  destructive?: boolean;
}

export function MenuButton({ label, items }: { label: string; items: MenuItem[] }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton name="ellipsis-horizontal" label={label} onPress={() => setOpen(true)} />
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent navigationBarTranslucent>
        <Pressable style={styles.menuBackdrop} onPress={() => setOpen(false)}>
          <View style={[styles.menu, { backgroundColor: t.surface, borderColor: t.border }]}>
            {items.map((it) => (
              <HoverPressable
                key={it.label}
                onPress={() => {
                  setOpen(false);
                  it.onPress();
                }}
                style={[styles.menuItem, { gap: space.md }]}
                hoverStyle={{ backgroundColor: t.hover }}
                accessibilityRole="menuitem"
                accessibilityLabel={it.label}
              >
                <Icon name={it.icon} size={18} color={it.destructive ? t.overdue : t.textSecondary} />
                <Text style={{ color: it.destructive ? t.overdue : t.text, fontSize: font.body, flex: 1 }}>{it.label}</Text>
              </HoverPressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  menuBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)', justifyContent: 'center', alignItems: 'center', padding: space.xl },
  menu: { width: '100%', maxWidth: 300, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, paddingVertical: space.sm },
  menuItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: 12 },
});
