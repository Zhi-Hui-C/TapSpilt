import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Tints, type TintName } from '@/constants/theme';

export type IconTileProps = {
  /** Which tinted fill to use. `onInk` is the translucent one for dark cards. */
  tint?: TintName;
  /** Emoji/text glyph. Pass `children` instead to drop in a real icon later. */
  glyph?: string;
  children?: React.ReactNode;
  size?: number;
  style?: ViewStyle;
};

/** The rounded-square tinted tile that leads an action row. */
export function IconTile({ tint = 'lavender', glyph, children, size = 56, style }: IconTileProps) {
  const c = Tints[tint];
  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          // Noticeably softer than the card it sits on.
          borderRadius: Math.round(size * 0.32),
          backgroundColor: c.bg,
        },
        style,
      ]}>
      {children ?? <Text style={{ fontSize: Math.round(size * 0.42), color: c.fg }}>{glyph}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
