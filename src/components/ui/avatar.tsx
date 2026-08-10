import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Warm avatar palette from the TapSplit mockups (blue / terracotta / green / magenta / …). */
const PALETTE = [
  { bg: '#4B45E0', fg: '#FFFFFF' },
  { bg: '#BE7F53', fg: '#FFFFFF' },
  { bg: '#4E8C6E', fg: '#FFFFFF' },
  { bg: '#A6558E', fg: '#FFFFFF' },
  { bg: '#C79A3C', fg: '#1C1A17' },
  { bg: '#5B6B8C', fg: '#FFFFFF' },
] as const;

/** Stable index so the same person always gets the same color. */
function colorFor(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export type AvatarProps = {
  /** Person/group name — drives initials and the deterministic color. */
  name?: string;
  /** Render an emoji instead of initials (used for bill/group tiles). */
  emoji?: string;
  size?: number;
  /** Small dark presence dot, bottom-right. */
  badge?: boolean;
  /** Override the background color (else derived from `name`). */
  color?: string;
  style?: ViewStyle;
};

export function Avatar({ name = '', emoji, size = 44, badge, color, style }: AvatarProps) {
  const theme = useTheme();
  const swatch = colorFor(name || emoji || '?');
  const bg = color ?? (emoji ? theme.backgroundSelected : swatch.bg);
  const fg = emoji ? theme.text : swatch.fg;
  const badgeSize = Math.round(size * 0.3);

  return (
    <View style={[{ width: size, height: size }, style]}>
      <View
        style={[
          styles.circle,
          { width: size, height: size, borderRadius: Radius.avatar, backgroundColor: bg },
        ]}>
        <Text style={{ color: fg, fontSize: emoji ? size * 0.5 : size * 0.4, fontWeight: '600' }}>
          {emoji ?? initialsOf(name)}
        </Text>
      </View>
      {badge && (
        <View
          style={[
            styles.badge,
            {
              width: badgeSize,
              height: badgeSize,
              borderRadius: badgeSize / 2,
              backgroundColor: theme.ink,
              borderColor: theme.background,
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    borderWidth: 2,
  },
});
