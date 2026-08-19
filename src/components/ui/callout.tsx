import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Radius, Spacing, Tints, type TintName } from '@/constants/theme';

export type CalloutProps = {
  label: string;
  /** Right-hand side — usually a `<Money>` tinted with `calloutColor()`. */
  children?: React.ReactNode;
  tint?: TintName;
  style?: ViewStyle;
};

/**
 * Tinted summary strip: a label on the left, the number it resolves to on the
 * right — the "Each person pays · $10.00" band.
 */
export function Callout({ label, children, tint = 'lavender', style }: CalloutProps) {
  const c = Tints[tint];
  return (
    <View style={[styles.callout, { backgroundColor: c.bg }, style]}>
      <Text style={[styles.label, { color: c.fg }]}>{label}</Text>
      {children}
    </View>
  );
}

/** The tint's foreground colour, for passing to `<Money color={…}>`. */
export function calloutColor(tint: TintName = 'lavender') {
  return Tints[tint].fg;
}

const styles = StyleSheet.create({
  callout: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    borderRadius: Radius.item,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  label: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
  },
});
