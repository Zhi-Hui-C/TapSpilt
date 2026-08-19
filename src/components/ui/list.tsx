import { Children, Fragment, isValidElement } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** The uppercase, letterspaced label that titles a section. */
export function SectionLabel({ children, style }: { children: string; style?: ViewStyle }) {
  const theme = useTheme();
  return (
    <Text style={[styles.sectionLabel, { color: theme.textSecondary }, style as never]}>
      {children.toUpperCase()}
    </Text>
  );
}

/** A white card holding rows separated by hairlines. Children are `ListRow`s. */
export function ListGroup({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const theme = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);

  return (
    <View
      style={[
        styles.group,
        { backgroundColor: theme.backgroundElement, borderColor: theme.border },
        style,
      ]}>
      {rows.map((row, i) => (
        <Fragment key={i}>
          {i > 0 && <View style={[styles.divider, { backgroundColor: theme.border }]} />}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

export type ListRowProps = {
  label: string;
  /** Emoji/text glyph for now — pass `icon` to drop in a real icon later. */
  glyph?: string;
  icon?: React.ReactNode;
  /** Muted trailing text, e.g. "USD". */
  value?: string;
  /** `danger` paints the label and glyph red — used for Sign out. */
  tone?: 'default' | 'danger';
  chevron?: boolean;
  onPress?: () => void;
};

export function ListRow({
  label,
  glyph,
  icon,
  value,
  tone = 'default',
  chevron = true,
  onPress,
}: ListRowProps) {
  const theme = useTheme();
  const fg = tone === 'danger' ? theme.negative : theme.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.rowIcon}>
        {icon ?? <Text style={[styles.glyph, { color: fg }]}>{glyph}</Text>}
      </View>
      <Text style={[styles.label, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
      {value ? (
        <Text style={[styles.value, { color: theme.textSecondary }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {chevron ? <Text style={[styles.chevron, { color: theme.textSecondary }]}>›</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sectionLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: 1.1,
  },
  group: {
    borderRadius: Radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 18,
  },
  rowIcon: {
    width: 24,
    alignItems: 'center',
  },
  glyph: {
    fontSize: 17,
  },
  label: {
    flex: 1,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '500',
  },
  value: {
    fontSize: 16,
    lineHeight: 22,
  },
  chevron: {
    fontSize: 22,
    lineHeight: 24,
  },
  pressed: {
    opacity: 0.55,
  },
});
