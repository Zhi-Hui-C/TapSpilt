import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type CardProps = {
  /** `surface` = white card on paper; `ink` = filled dark card. */
  tone?: 'surface' | 'ink';
  onPress?: () => void;
  padded?: boolean;
  style?: ViewStyle | ViewStyle[];
  children: React.ReactNode;
};

export function Card({ tone = 'surface', onPress, padded = true, style, children }: CardProps) {
  const theme = useTheme();
  const base: ViewStyle = {
    backgroundColor: tone === 'ink' ? theme.ink : theme.backgroundElement,
    borderRadius: Radius.card,
    borderWidth: tone === 'ink' ? 0 : StyleSheet.hairlineWidth,
    borderColor: theme.border,
    padding: padded ? Spacing.three : 0,
  };

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.shadow, base, style as ViewStyle, pressed && styles.pressed]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.shadow, base, style as ViewStyle]}>{children}</View>;
}

const styles = StyleSheet.create({
  shadow: {
    shadowColor: '#1C1A17',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  pressed: {
    opacity: 0.92,
  },
});
