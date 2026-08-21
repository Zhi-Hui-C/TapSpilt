import {
  Tabs,
  TabList,
  TabSlot,
  TabTrigger,
  type TabListProps,
  type TabTriggerSlotProps,
} from 'expo-router/ui';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Bottom tab bar: flush to the edge on the paper background, separated by a
 * hairline rather than a card. Glyphs are emoji placeholders — swap the
 * `glyph` prop for an icon component when the icon set is picked.
 */
export default function AppTabs() {
  return (
    <Tabs>
      <TabSlot style={styles.slot} />
      <TabList asChild>
        <TabBar>
          <TabTrigger name="index" href="/" asChild>
            <TabButton glyph="🧾">Trips</TabButton>
          </TabTrigger>
          <TabTrigger name="friends" href="/friends" asChild>
            <TabButton glyph="👥">Friends</TabButton>
          </TabTrigger>
          <TabTrigger name="account" href="/account" asChild>
            <TabButton glyph="👤">Me</TabButton>
          </TabTrigger>
        </TabBar>
      </TabList>
    </Tabs>
  );
}

export function TabButton({
  children,
  isFocused,
  glyph,
  ...props
}: TabTriggerSlotProps & { glyph?: string }) {
  const theme = useTheme();
  const color = isFocused ? theme.text : theme.textSecondary;

  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: !!isFocused }}
      style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
      <Text style={[styles.glyph, !isFocused && styles.glyphMuted]}>{glyph}</Text>
      <Text style={[styles.label, { color }, isFocused && styles.labelActive]}>{children}</Text>
    </Pressable>
  );
}

export function TabBar(props: TabListProps) {
  const theme = useTheme();
  return (
    <View
      {...props}
      style={[styles.bar, { backgroundColor: theme.background, borderTopColor: theme.border }]}>
      <View style={styles.barInner}>{props.children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: {
    height: '100%',
  },
  bar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  barInner: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.one,
  },
  glyph: {
    fontSize: 22,
    lineHeight: 26,
  },
  /** Unselected glyphs recede rather than changing colour, since emoji ignore it. */
  glyphMuted: {
    opacity: 0.45,
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  labelActive: {
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.6,
  },
});
