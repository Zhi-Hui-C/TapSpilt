import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { TextButton } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { computeDashboard } from '@/lib/dashboard';
import { formatCents } from '@/lib/money';
import { useAllBalances, useRecentExpenses } from '@/lib/queries/expenses';
import { useGroups } from '@/lib/queries/groups';
import { useMyProfile } from '@/lib/queries/profile';

function greetingForNow(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function relativeDay(iso: string): string {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(new Date(iso))) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return new Date(iso).toLocaleDateString(undefined, { weekday: 'short' });
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function HomeScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { session } = useSession();
  const { data: profile } = useMyProfile();
  const { data: groups, isLoading: groupsLoading } = useGroups();
  const { data: balances, isLoading: balancesLoading } = useAllBalances();
  const { data: recentExpenses } = useRecentExpenses();

  const dashboard = useMemo(() => {
    if (!session || !groups || !balances) return null;
    return computeDashboard(session.user.id, groups, balances);
  }, [session, groups, balances]);

  const currency = dashboard?.currency ?? 'USD';

  const bills = useMemo(() => {
    return (recentExpenses ?? []).map((e) => ({
      id: e.id,
      title: e.description,
      amountCents: e.amount_cents,
      currency: e.currency,
      emoji: e.group?.emoji ?? '🧾',
      groupName: e.group?.name ?? '',
      groupId: e.group_id,
      expenseId: e.id,
      when: relativeDay(`${e.expense_date}T00:00:00`),
    }));
  }, [recentExpenses]);

  const firstName = (profile?.display_name ?? '').trim().split(/\s+/)[0] || 'there';
  const isLoading = groupsLoading || balancesLoading;

  const header = (
    <View style={styles.headerStack}>
      <View style={styles.topRow}>
        <View style={styles.greeting}>
          <ThemedText type="small" themeColor="textSecondary">
            {greetingForNow()}
          </ThemedText>
          <ThemedText type="subtitle">{firstName}</ThemedText>
        </View>
        <Pressable onPress={() => router.push('/account')} accessibilityLabel="Account">
          <Avatar name={profile?.display_name ?? session?.user.email ?? '?'} size={40} />
        </Pressable>
      </View>

      <Card tone="ink" onPress={() => router.push('/quick-add')} style={styles.hero}>
        <View style={styles.heroRow}>
          <View style={styles.heroIcon}>
            <Text style={styles.heroGlyph}>🧾</Text>
          </View>
          <View style={styles.heroText}>
            <Text style={[styles.heroTitle, { color: theme.onInk }]}>Make a new bill</Text>
            <Text style={[styles.heroSubtitle, { color: theme.onInk }]}>
              Add an expense and split it
            </Text>
          </View>
        </View>
      </Card>

      <View style={styles.statRow}>
        <Card tone="ink" style={styles.statCard}>
          <Text style={[styles.statAmount, { color: theme.onInk }]}>
            {formatCents(dashboard?.owedToMeCents ?? 0, currency)}
          </Text>
          <Text style={[styles.statLabel, { color: theme.onInk }]}>owed to you</Text>
        </Card>
        <Card style={styles.statCard}>
          <ThemedText style={styles.statAmount}>
            {formatCents(dashboard?.iOweCents ?? 0, currency)}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            you owe
          </ThemedText>
        </Card>
      </View>

      <View style={styles.sectionHeader}>
        <ThemedText type="smallBold">Past bills</ThemedText>
        <TextButton title="New" onPress={() => router.push('/quick-add')} />
      </View>

      {isLoading && <ActivityIndicator color={theme.accent} style={styles.loader} />}
    </View>
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <FlatList
          data={bills}
          keyExtractor={(b) => b.id}
          ListHeaderComponent={header}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            !isLoading ? (
              <View style={styles.empty}>
                <Text style={styles.emptyEmoji}>🧾</Text>
                <ThemedText themeColor="textSecondary" style={styles.center}>
                  No bills yet. Make your first one — no group setup needed.
                </ThemedText>
              </View>
            ) : null
          }
          renderItem={({ item }) => (
            <Card
              onPress={() => router.push(`/group/${item.groupId}/expense/${item.expenseId}`)}
              style={styles.billRow}>
              <View style={styles.billRowInner}>
                <Avatar emoji={item.emoji} size={44} />
                <View style={styles.billText}>
                  <ThemedText numberOfLines={1}>{item.title}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    {[item.when, item.groupName].filter(Boolean).join(' · ')}
                  </ThemedText>
                </View>
                {item.amountCents != null && (
                  <ThemedText type="smallBold" style={styles.billAmount}>
                    {formatCents(item.amountCents, item.currency)}
                  </ThemedText>
                )}
              </View>
            </Card>
          )}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  safeArea: {
    flex: 1,
    maxWidth: MaxContentWidth,
    width: '100%',
  },
  listContent: {
    paddingHorizontal: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.two,
  },
  headerStack: {
    gap: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.two,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  greeting: {
    gap: Spacing.half,
  },
  hero: {
    padding: Spacing.three,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: Radius.item,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(247,244,237,0.14)',
  },
  heroGlyph: {
    fontSize: 24,
  },
  heroText: {
    flex: 1,
    gap: 2,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '600',
    lineHeight: 24,
  },
  heroSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    opacity: 0.75,
  },
  statRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  statCard: {
    flex: 1,
    gap: Spacing.one,
  },
  statAmount: {
    fontSize: 26,
    lineHeight: 30,
    fontWeight: '700',
  },
  statLabel: {
    fontSize: 14,
    lineHeight: 20,
    opacity: 0.75,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  loader: {
    marginTop: Spacing.three,
  },
  billRow: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  billRowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  billText: {
    flex: 1,
    gap: Spacing.half,
  },
  billAmount: {
    fontSize: 16,
  },
  empty: {
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.six,
  },
  emptyEmoji: {
    fontSize: 40,
  },
  center: {
    textAlign: 'center',
    maxWidth: 260,
  },
});
