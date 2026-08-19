import { Stack, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { SectionLabel } from '@/components/ui/list';
import { Money } from '@/components/ui/money';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSharedBill } from '@/lib/queries/bill-share';

/**
 * Public, read-only view of one bill's split.
 *
 * Reachable with no account — it is deliberately inert: no join, no edit, no
 * way to reach the group. Just who owes how much to whom.
 */
export default function SharedBillScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const theme = useTheme();
  const { data: bill, isLoading, error } = useSharedBill(token);

  if (isLoading) {
    return (
      <ThemedView style={styles.center}>
        <ActivityIndicator color={theme.accent} />
      </ThemedView>
    );
  }

  if (error || !bill) {
    return (
      <ThemedView style={styles.center}>
        <Stack.Screen options={{ title: 'Bill' }} />
        <View style={styles.emptyBlock}>
          <Text style={styles.emoji}>🧾</Text>
          <ThemedText themeColor="textSecondary" style={styles.centerText}>
            This link isn&apos;t available any more.
          </ThemedText>
        </View>
      </ThemedView>
    );
  }

  const owers = bill.shares.filter((s) => !s.is_payer && s.amount_cents > 0);

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: bill.description }} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
          {bill.description}
        </Text>
        <View style={styles.totalRow}>
          <Money cents={bill.amount_cents} currency={bill.currency} size="stat" trimZeroCents />
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            {bill.paid_by} paid · {bill.expense_date}
          </Text>
        </View>

        <SectionLabel style={styles.sectionLabel}>The split</SectionLabel>
        <Card padded={false} style={styles.splitCard}>
          {bill.shares.map((share, i) => (
            <View
              key={`${share.name}-${i}`}
              style={[
                styles.row,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
              ]}>
              <Avatar name={share.name} size={40} />
              <View style={styles.rowInfo}>
                <ThemedText numberOfLines={1}>{share.name}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {share.is_payer ? 'paid the bill' : `owes ${bill.paid_by}`}
                </ThemedText>
              </View>
              <Money cents={share.amount_cents} currency={bill.currency} />
            </View>
          ))}
        </Card>

        <ThemedText type="small" themeColor="textSecondary" style={styles.footnote}>
          {owers.length === 0
            ? `${bill.paid_by} covered this one.`
            : `${bill.paid_by} paid up front — everyone above owes them their share.`}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.footnote}>
          A read-only summary. Nothing here can be changed from this link.
        </ThemedText>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
  },
  emptyBlock: {
    alignItems: 'center',
    gap: Spacing.three,
  },
  emoji: {
    fontSize: 40,
  },
  centerText: {
    textAlign: 'center',
    maxWidth: 280,
  },
  content: {
    maxWidth: MaxContentWidth,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.two,
  },
  title: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  totalRow: {
    gap: Spacing.half,
  },
  meta: {
    fontSize: 15,
    lineHeight: 20,
  },
  sectionLabel: {
    paddingTop: Spacing.four,
    paddingBottom: Spacing.one,
  },
  splitCard: {
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  rowInfo: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.half,
  },
  footnote: {
    paddingTop: Spacing.two,
  },
});
