import { StyleSheet, Text, type TextStyle } from 'react-native';

import { Fonts, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatCents } from '@/lib/money';

/**
 * Figures are set in the serif face — the one editorial note in an otherwise
 * sans interface, and what makes a number read as money at a glance.
 */
const SIZES = {
  /** amount at the end of a list row */
  row: { fontSize: 22, lineHeight: 28 },
  /** the standalone counters on the Me screen */
  stat: { fontSize: 30, lineHeight: 36 },
  /** a total */
  total: { fontSize: 24, lineHeight: 30 },
} as const;

export type MoneyProps = {
  cents: number;
  currency: string;
  size?: keyof typeof SIZES;
  /** Render "$635" rather than "$635.00" when the cents are zero. */
  trimZeroCents?: boolean;
  themeColor?: ThemeColor;
  /** Explicit colour, for tinted surfaces where no theme token fits. */
  color?: string;
  style?: TextStyle | TextStyle[];
};

export function Money({
  cents,
  currency,
  size = 'row',
  trimZeroCents,
  themeColor,
  color,
  style,
}: MoneyProps) {
  const theme = useTheme();
  const formatted = formatCents(cents, currency);
  const label = trimZeroCents ? formatted.replace(/([.,])00\b/, '') : formatted;

  return (
    <Text
      style={[
        styles.base,
        SIZES[size],
        { color: color ?? theme[themeColor ?? 'text'] },
        style as TextStyle,
      ]}>
      {label}
    </Text>
  );
}

/** The serif face on its own, for non-currency figures (counts, tallies). */
export function Figure({
  children,
  size = 'stat',
  themeColor,
  style,
}: {
  children: React.ReactNode;
  size?: keyof typeof SIZES;
  themeColor?: ThemeColor;
  style?: TextStyle;
}) {
  const theme = useTheme();
  return (
    <Text style={[styles.base, SIZES[size], { color: theme[themeColor ?? 'text'] }, style]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  base: {
    fontFamily: Fonts.serif,
    fontWeight: '500',
  },
});
