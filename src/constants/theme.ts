/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

/**
 * TapSplit palette — warm, editorial "calm money".
 * `background` is warm paper; `backgroundElement` is the white surface that
 * sits on top of it (cards, rows, inputs). `ink`/`onInk` drive the dark
 * primary buttons and filled stat cards. See design tokens in the Figma proto.
 */
export const Colors = {
  light: {
    text: '#1C1A17',
    textSecondary: '#8C877D',
    background: '#F4F1EA',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#EFEBE1',
    border: '#EAE5DB',
    /** filled dark surfaces: primary buttons, "owed to you" card */
    ink: '#1C1A17',
    onInk: '#F7F4ED',
    accent: '#4B45E0',
    positive: '#2F7A54',
    negative: '#C4483D',
  },
  dark: {
    text: '#F3EFE7',
    textSecondary: '#A39D93',
    background: '#17150F',
    backgroundElement: '#221F18',
    backgroundSelected: '#2B271F',
    border: '#332F26',
    /** in dark mode the "ink" fill inverts to a light surface */
    ink: '#EDE7DA',
    onInk: '#1A1712',
    accent: '#B7B2F5',
    positive: '#5FB98A',
    negative: '#E9857D',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Corner radii. `pill` is fully rounded; `avatar` keeps circles honest. */
export const Radius = {
  sm: 12,
  item: 16,
  card: 20,
  pill: 999,
  avatar: 999,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80, web: 80 }) ?? 0;
export const MaxContentWidth = 800;
