import { Pressable, StyleSheet, Text, type ViewStyle } from 'react-native';

import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type RoundButtonProps = {
  /** Text glyph — "←", "✕". Pass `children` to drop in a real icon later. */
  glyph?: string;
  children?: React.ReactNode;
  label: string;
  size?: number;
  onPress: () => void;
  style?: ViewStyle;
};

/** Small circular control on a tinted fill: sheet close/back, screen back. */
export function RoundButton({
  glyph,
  children,
  label,
  size = 40,
  onPress,
  style,
}: RoundButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.button,
        { width: size, height: size, backgroundColor: theme.backgroundSelected },
        style,
        pressed && styles.pressed,
      ]}>
      {children ?? <Text style={[styles.glyph, { color: theme.text }]}>{glyph}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: {
    fontSize: 17,
    lineHeight: 20,
    fontWeight: '500',
  },
  pressed: {
    opacity: 0.6,
  },
});
