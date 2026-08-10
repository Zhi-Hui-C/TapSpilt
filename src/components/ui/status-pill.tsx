import { StyleSheet, Text, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';

/** Brand chip tones — kept constant across light/dark so they read as labels. */
const TONES = {
  /** lavender — "Needs follow-up", info */
  info: { bg: '#E7E4FB', fg: '#4B45E0' },
  /** green — "Settled" */
  settled: { bg: '#DCEAE0', fg: '#3F7A5A' },
  /** amber — reserved for warnings */
  warning: { bg: '#F5E7CD', fg: '#8A6A2E' },
} as const;

export type StatusTone = keyof typeof TONES;

export function StatusPill({ label, tone = 'info' }: { label: string; tone?: StatusTone }) {
  const c = TONES[tone];
  return (
    <View style={[styles.pill, { backgroundColor: c.bg }]}>
      <Text style={[styles.label, { color: c.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.two,
    paddingVertical: 3,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
});
