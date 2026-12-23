import { useColorScheme } from 'react-native';
import { useStore } from '../store/useStore';
import type { PerspectiveId } from '../domain/perspectives';

/**
 * FocusFlow's visual identity: calm neutrals with a deep-teal accent and a
 * distinct hue per perspective.
 */
export interface Theme {
  dark: boolean;
  bg: string;
  sidebar: string;
  surface: string;
  surfaceAlt: string;
  selection: string;
  selectionStrong: string;
  hover: string;
  border: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  accent: string;
  accentText: string;
  overdue: string;
  dueSoon: string;
  flag: string;
  deferred: string;
  completed: string;
  perspective: Record<PerspectiveId, string>;
}

const perspectiveLight: Record<PerspectiveId, string> = {
  inbox: '#2F7BE6',
  today: '#D99A00',
  projects: '#6A56D8',
  tags: '#D98A1F',
  forecast: '#DB3E4B',
  flagged: '#E8772E',
  nearby: '#2E8FB0',
  anytime: '#3A9A5B',
  someday: '#8A63C9',
  review: '#219B80',
  completed: '#7C828C',
  all: '#4F6B8A',
  search: '#5B6470',
};

const perspectiveDark: Record<PerspectiveId, string> = {
  inbox: '#5C9CF5',
  today: '#F0C24B',
  projects: '#9282F0',
  tags: '#F0AA45',
  forecast: '#F26A73',
  flagged: '#F59A5A',
  nearby: '#5BB6D6',
  anytime: '#5CC383',
  someday: '#B191EC',
  review: '#3FC3A2',
  completed: '#9AA0AA',
  all: '#8AA6C4',
  search: '#9AA3AE',
};

export const light: Theme = {
  dark: false,
  bg: '#FBFBFA',
  sidebar: '#F1F1EE',
  surface: '#FFFFFF',
  surfaceAlt: '#F5F5F2',
  selection: '#E3EEF0',
  selectionStrong: '#1F6F80',
  hover: '#F0F2F2',
  border: '#E2E2DD',
  text: '#1B1D20',
  textSecondary: '#62676F',
  textTertiary: '#9A9FA6',
  accent: '#1F6F80',
  accentText: '#FFFFFF',
  overdue: '#D93848',
  dueSoon: '#D9901A',
  flag: '#E8772E',
  deferred: '#A0A5AC',
  completed: '#9A9FA6',
  perspective: perspectiveLight,
};

export const dark: Theme = {
  dark: true,
  bg: '#17181A',
  sidebar: '#1F2023',
  surface: '#1C1D20',
  surfaceAlt: '#25262A',
  selection: '#1F3A41',
  selectionStrong: '#4FB3C6',
  hover: '#24272A',
  border: '#303237',
  text: '#ECEDEF',
  textSecondary: '#A3A8B0',
  textTertiary: '#6E737B',
  accent: '#4FB3C6',
  accentText: '#0E1416',
  overdue: '#F0606C',
  dueSoon: '#F0B040',
  flag: '#F59A5A',
  deferred: '#6E737B',
  completed: '#6E737B',
  perspective: perspectiveDark,
};

export function useTheme(): Theme {
  const pref = useStore((s) => s.db.settings.theme);
  const system = useColorScheme();
  const isDark = pref === 'dark' || (pref === 'system' && system === 'dark');
  return isDark ? dark : light;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const radius = { sm: 6, md: 10, lg: 14 };
export const font = {
  title: 26,
  heading: 17,
  body: 15,
  small: 13,
  tiny: 11,
};

/** Breakpoint at which the three-pane desktop layout is used. */
export const WIDE_BREAKPOINT = 900;
