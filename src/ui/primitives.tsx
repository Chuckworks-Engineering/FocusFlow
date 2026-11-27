import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { useState } from 'react';
import { Platform, Pressable, type StyleProp, StyleSheet, Text, type TextStyle, View, type ViewStyle, useWindowDimensions } from 'react-native';
import { font, radius, space, useTheme, WIDE_BREAKPOINT } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 18, color, style }: { name: IconName; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  return <Ionicons name={name} size={size} color={color ?? t.textSecondary} style={style} />;
}

export function useIsWide(): boolean {
  const { width } = useWindowDimensions();
  return width >= WIDE_BREAKPOINT;
}

/** Removes the browser focus ring from text inputs on web. */
export const noOutline: TextStyle = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : {};

/** Material ripple used for touch feedback on Android (ignored elsewhere). */
const RIPPLE = { color: 'rgba(127,127,127,0.18)' };

/** Pressable with hover feedback on web/desktop and a ripple on Android. */
export function HoverPressable({
  style,
  hoverStyle,
  children,
  ...rest
}: Omit<ComponentProps<typeof Pressable>, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  hoverStyle?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      android_ripple={RIPPLE}
      {...rest}
      onHoverIn={(e) => {
        setHover(true);
        rest.onHoverIn?.(e);
      }}
      onHoverOut={(e) => {
        setHover(false);
        rest.onHoverOut?.(e);
      }}
      style={({ pressed }) => [style, (hover || pressed) && hoverStyle]}
    >
      {children}
    </Pressable>
  );
}

export function IconButton({
  name,
  onPress,
  color,
  size = 20,
  label,
  disabled,
  style,
}: {
  name: IconName;
  onPress: () => void;
  color?: string;
  size?: number;
  label: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <HoverPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={[styles.iconButton, disabled && { opacity: 0.35 }, style]}
      hoverStyle={{ backgroundColor: t.hover }}
      android_ripple={{ ...RIPPLE, borderless: true, radius: 20 }}
    >
      <Icon name={name} size={size} color={color} />
    </HoverPressable>
  );
}

export function Button({
  title,
  onPress,
  kind = 'secondary',
  icon,
  disabled,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  icon?: IconName;
  disabled?: boolean;
}) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.accent : t.surfaceAlt;
  const fg = kind === 'primary' ? t.accentText : kind === 'danger' ? t.overdue : t.text;
  return (
    <HoverPressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={[styles.button, { backgroundColor: bg, borderColor: t.border, opacity: disabled ? 0.5 : 1 }]}
      hoverStyle={{ opacity: 0.85 }}
    >
      {icon && <Icon name={icon} size={16} color={fg} />}
      <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
    </HoverPressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
  color,
  icon,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  color?: string;
  icon?: IconName;
}) {
  const t = useTheme();
  const c = color ?? t.accent;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ selected: active }}
      style={[
        styles.chip,
        { borderColor: active ? c : t.border, backgroundColor: active ? `${c}1F` : t.surface },
      ]}
    >
      {icon && <Icon name={icon} size={13} color={active ? c : t.textSecondary} />}
      <Text style={{ color: active ? c : t.textSecondary, fontSize: font.small, fontWeight: active ? '600' : '400' }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A segmented control (e.g. Available / Remaining / All). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const t = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[styles.segment, active && { backgroundColor: t.surface, shadowOpacity: 0.08, elevation: 1 }]}
          >
            <Text style={{ fontSize: font.small, color: active ? t.text : t.textSecondary, fontWeight: active ? '600' : '400' }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Divider() {
  const t = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.border }} />;
}

export function FieldLabel({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={[styles.fieldLabel, { color: t.textTertiary }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  iconButton: { padding: 6, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  buttonText: { fontSize: font.small, fontWeight: '600' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  segmented: { flexDirection: 'row', borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth, padding: 2 },
  segment: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.sm - 2,
    shadowColor: '#000',
    shadowOpacity: 0,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  fieldLabel: { fontSize: font.tiny, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 6 },
});

/** Validates a stored icon name (e.g. from a custom perspective), falling back if unknown. */
export function toIconName(name: string, fallback: IconName = 'telescope'): IconName {
  return name in Ionicons.glyphMap ? (name as IconName) : fallback;
}
