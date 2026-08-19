import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ActionCard } from '@/components/ui/action-card';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { SectionLabel } from '@/components/ui/list';
import { Money } from '@/components/ui/money';
import { StatusPill } from '@/components/ui/status-pill';
import { BottomTabInset, MaxContentWidth, Spacing, Tints } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { groupSettled } from '@/lib/bill-status';
import { computeDashboard } from '@/lib/dashboard';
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

/** Deterministic tile tint so a group keeps the same colour between renders. */
const TILE_TINTS = [Tints.lavender, Tints.peach, Tints.green, Tints.sand] as const;
function tintFor(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return TILE_TINTS[hash % TILE_TINTS.length];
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

  /**
   * Per-group "is everyone square" — the only settled signal we can state
   * honestly, since settlements are recorded net rather than against a bill.
   */
  const settledByGroup = useMemo(() => {
    const nets = new Map<string, number[]>();
    for (const b of balances ?? []) {
      if (!b.group_id) continue;
      nets.set(b.group_id, [...(nets.get(b.group_id) ?? []), b.balance_cents ?? 0]);
    }
    return new Map([...nets].map(([id, list]) => [id, groupSettled(list)]));
  }, [balances]);

  const groupById = useMemo(() => new Map((groups ?? []).map((g) => [g.id, g])), [groups]);

  const bills = useMemo(() => {
    return (recentExpenses ?? []).map((e) => {
      const group = groupById.get(e.group_id);
      const people = group?.members.length ?? 0;
      /**
       * A quick split lives in an auto-created hidden group whose name is just
       * the participants ("Ana & Bob"). That's storage, not something the user
       * named — so label it for what it is rather than leaking the group.
       */
      const groupName = group?.is_hidden ? 'quick split' : (e.group?.name ?? '');
      return {
        id: e.id,
        title: e.description,
        amountCents: e.amount_cents,
        currency: e.currency,
        emoji: e.group?.emoji ?? '🧾',
        tint: tintFor(groupName || e.group_id),
        groupId: e.group_id,
        expenseId: e.id,
        settled: settledByGroup.get(e.group_id) ?? false,
        meta: [
          relativeDay(`${e.expense_date}T00:00:00`),
          groupName,
          people > 0 ? `${people} ${people === 1 ? 'person' : 'people'}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      };
    });
  }, [recentExpenses, groupById, settledByGroup]);

  const firstName = (profile?.display_name ?? '').trim().split(/\s+/)[0] || 'there';
  const isLoading = groupsLoading || balancesLoading;

  const header = (
    <View style={styles.headerStack}>
      <View style={styles.topRow}>
        <View style={styles.greeting}>
          <Text style={[styles.greetingLabel, { color: theme.textSecondary }]}>
            {greetingForNow()}
          </Text>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
            {firstName}
          </Text>
        </View>
        <Pressable onPress={() => router.push('/account')} accessibilityLabel="Account">
          <Avatar name={profile?.display_name ?? session?.user.email ?? '?'} size={48} />
        </Pressable>
      </View>

      <View style={styles.actions}>
        <ActionCard
          tone="ink"
          glyph="🧭"
          title="Plan a trip"
          subtitle="Vacations, groups & shared costs"
          onPress={() => router.push('/new-group')}
        />
        <ActionCard
          tint="lavender"
          glyph="⚡"
          title="Quick split"
          subtitle="Split a bill in seconds, no trip needed"
          onPress={() => router.push('/quick-add')}
        />
      </View>

      <View style={styles.statRow}>
        <Card style={styles.statCard}>
          <Money
            cents={dashboard?.owedToMeCents ?? 0}
            currency={currency}
            themeColor="positive"
            trimZeroCents
          />
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>owed to you</Text>
        </Card>
        <Card style={styles.statCard}>
          <Money
            cents={dashboard?.iOweCents ?? 0}
            currency={currency}
            themeColor="negative"
            trimZeroCents
          />
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>you owe</Text>
        </Card>
      </View>

      <SectionLabel style={styles.sectionLabel}>Recent activity</SectionLabel>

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
                  Nothing yet. Start a trip, or split one bill in seconds.
                </ThemedText>
              </View>
            ) : null
          }
          renderItem={({ item }) => (
            <Card
              onPress={() => router.push(`/group/${item.groupId}/expense/${item.expenseId}`)}
              style={styles.billRow}>
              <View style={styles.billRowInner}>
                <Avatar emoji={item.emoji} size={48} color={item.tint.bg} />
                <View style={styles.billText}>
                  <Text style={[styles.billTitle, { color: theme.text }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.billMeta, { color: theme.textSecondary }]} numberOfLines={1}>
                    {item.meta}
                  </Text>
                  <StatusPill
                    tone={item.settled ? 'settled' : 'info'}
                    label={item.settled ? 'Settled' : 'Needs follow-up'}
                  />
                </View>
                {item.amountCents != null && (
                  <View style={styles.billAmount}>
                    <Money cents={item.amountCents} currency={item.currency} trimZeroCents />
                    <Text style={[styles.billAmountCaption, { color: theme.textSecondary }]}>
                      total
                    </Text>
                  </View>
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
    paddingTop: Spacing.four,
    paddingBottom: Spacing.two,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingBottom: Spacing.four,
  },
  greeting: {
    flex: 1,
    gap: 2,
  },
  greetingLabel: {
    fontSize: 16,
    lineHeight: 22,
  },
  name: {
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  actions: {
    gap: Spacing.two,
  },
  /** Balance summary — kept lighter than the ink hero so it doesn't compete. */
  statRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingTop: Spacing.two,
  },
  statCard: {
    flex: 1,
    gap: Spacing.half,
  },
  statLabel: {
    fontSize: 15,
    lineHeight: 20,
  },
  sectionLabel: {
    paddingTop: Spacing.five,
    paddingBottom: Spacing.three,
  },
  loader: {
    marginTop: Spacing.three,
  },
  billRow: {
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
  },
  billRowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  billText: {
    flex: 1,
    gap: Spacing.one,
    alignItems: 'flex-start',
  },
  billTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
  },
  billMeta: {
    fontSize: 15,
    lineHeight: 20,
  },
  billAmount: {
    alignItems: 'flex-end',
  },
  billAmountCaption: {
    fontSize: 13,
    lineHeight: 18,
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
