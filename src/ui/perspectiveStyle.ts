import { type IconName, toIconName } from './primitives';

/** Icons offered for custom perspectives; a perspective can also have none (''). */
export const PERSPECTIVE_ICONS: IconName[] = [
  'list', 'telescope', 'star', 'sunny', 'moon', 'flash', 'flame', 'bulb', 'rocket',
  'briefcase', 'laptop', 'call', 'mail', 'home', 'cart', 'airplane', 'book',
  'barbell', 'leaf', 'heart', 'people', 'hourglass', 'time', 'trophy', 'color-palette',
];

/** Colours offered for custom perspectives (readable on light and dark backgrounds). */
export const PERSPECTIVE_COLORS: string[] = [
  '#1F8A9E', '#2F7BE6', '#6A56D8', '#B04FC7', '#D9488A', '#DB3E4B',
  '#E8772E', '#D98A1F', '#3E9E4F', '#219B80', '#6B7A8F', '#8C6A4F',
];

/** The icon new perspectives start with: a plain list. */
export const DEFAULT_PERSPECTIVE_ICON: IconName = 'list';

/** A perspective's icon, or undefined when it has none (an empty name). */
export function perspectiveIcon(name: string): IconName | undefined {
  return name ? toIconName(name, DEFAULT_PERSPECTIVE_ICON) : undefined;
}
