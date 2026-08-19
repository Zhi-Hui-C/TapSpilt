import { Pressable, StyleSheet, Text, type ViewStyle } from 'react-native';

import { Avatar } from '@/components/ui/avatar';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ChipProps = {
  label: string;
  /** Renders a small avatar ahead of the label, seeded from this name. */
  avatarName?: string;
  selected?: boolean;
  /** Dashed outline — the "add another" affordance. */
  dashed?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
};

/**
 * Pill-shaped selectable token, as used by "Who paid?" — the chosen one fills
 * with ink and gains a check; the add-affordance is a dashed ghost.
 */
export function Chip({ label, avatarName, selected, dashed, onPress, style }: ChipProps) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.chip,
        selected
          ? { backgroundColor: theme.ink, borderColor: theme.ink }
          : {
              backgroundColor: dashed ? 'transparent' : theme.backgroundElement,
              borderColor: theme.border,
              borderStyle: dashed ? 'dashed' : 'solid',
            },
        style,
        pressed && styles.pressed,
      ]}>
      {avatarName ? <Avatar name={avatarName} size={24} /> : null}
      <Text style={[styles.label, { color: selected ? theme.onInk : theme.text }]}>{label}</Text>
      {selected ? <Text style={[styles.check, { color: theme.onInk }]}>✓</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    alignSelf: 'flex-start',
    borderRadius: Radius.pill,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: Spacing.three,
  },
  label: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  check: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
  },
});
