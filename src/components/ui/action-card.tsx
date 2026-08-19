import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { IconTile } from '@/components/ui/icon-tile';
import { Radius, Spacing, type TintName } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ActionCardProps = {
  title: string;
  subtitle?: string;
  glyph?: string;
  /** Tile fill. Ignored on the `ink` tone, which uses the translucent tile. */
  tint?: TintName;
  /** `ink` = the one primary action; `subtle` = everything alongside it. */
  tone?: 'ink' | 'subtle';
  /** Trailing chevron — for rows that lead somewhere rather than act. */
  chevron?: boolean;
  tileSize?: number;
  disabled?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
};

/** "Pick a path" row: tinted tile, title, supporting line. */
export function ActionCard({
  title,
  subtitle,
  glyph,
  tint = 'lavender',
  tone = 'subtle',
  chevron,
  tileSize = 56,
  disabled,
  onPress,
  style,
}: ActionCardProps) {
  const theme = useTheme();
  const isInk = tone === 'ink';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || !onPress}
      onPress={onPress}
      style={({ pressed }) => [
        {
          backgroundColor: isInk ? theme.ink : theme.backgroundSelected,
          borderRadius: Radius.card + 4,
          borderWidth: isInk ? 0 : StyleSheet.hairlineWidth,
          borderColor: theme.border,
          padding: Spacing.three,
        },
        isInk && styles.inkShadow,
        style,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      <View style={styles.row}>
        <IconTile tint={isInk ? 'onInk' : tint} glyph={glyph} size={tileSize} />
        <View style={styles.text}>
          <Text style={[styles.title, { color: isInk ? theme.onInk : theme.text }]}>{title}</Text>
          {subtitle ? (
            <Text
              style={[
                styles.subtitle,
                { color: isInk ? theme.onInk : theme.textSecondary },
                isInk && styles.onInkMuted,
              ]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {chevron ? (
          <Text style={[styles.chevron, { color: theme.textSecondary }]}>›</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  text: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 20,
  },
  onInkMuted: {
    opacity: 0.62,
  },
  chevron: {
    fontSize: 26,
    lineHeight: 26,
    paddingLeft: Spacing.one,
  },
  inkShadow: {
    shadowColor: '#1C1A17',
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  pressed: {
    opacity: 0.9,
  },
  disabled: {
    opacity: 0.5,
  },
});
