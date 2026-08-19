import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TextButton } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { SectionLabel } from '@/components/ui/list';
import { Money } from '@/components/ui/money';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { computeDashboard } from '@/lib/dashboard';
import { useAllBalances } from '@/lib/queries/expenses';
import { useGroups } from '@/lib/queries/groups';

export default function FriendsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { session } = useSession();
  const { data: groups, isLoading: groupsLoading } = useGroups();
  const { data: balances, isLoading: balancesLoading } = useAllBalances();

  const dashboard = useMemo(() => {
    if (!session || !groups || !balances) return null;
    return computeDashboard(session.user.id, groups, balances);
  }, [session, groups, balances]);

  /** Everyone you've split with, settled or not, with one net figure each. */
  const friends = dashboard?.people ?? [];
  const currency = dashboard?.currency ?? 'USD';

  /**
   * Only groups the user deliberately made. Quick splits live in auto-created
   * hidden groups — bookkeeping, not places, so they never belong in this list.
   */
  const visibleGroups = (groups ?? []).filter((g) => !g.is_hidden);
  const isLoading = groupsLoading || balancesLoading;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={[styles.title, { color: theme.text }]}>Friends</Text>

          {isLoading && friends.length === 0 && visibleGroups.length === 0 ? (
            <ActivityIndicator color={theme.accent} style={styles.loader} />
          ) : (
            <>
              <SectionLabel style={styles.firstLabel}>People</SectionLabel>

              {friends.length > 0 ? (
                friends.map((friend) => {
                  const settled = friend.netCents === 0;
                  const owed = friend.netCents > 0;
                  return (
                    // Not pressable: a person isn't a place. Settling up happens
                    // on the bill it belongs to, not against a running total.
                    <Card key={friend.key} style={styles.row}>
                      <View style={styles.rowInner}>
                        <Avatar name={friend.name} size={48} />
                        <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                          {friend.name}
                        </Text>
                        <View style={styles.balance}>
                          {settled ? (
                            <ThemedText type="small" themeColor="textSecondary">
                              settled up
                            </ThemedText>
                          ) : (
                            <>
                              <Money
                                cents={Math.abs(friend.netCents)}
                                currency={currency}
                                themeColor={owed ? 'positive' : 'negative'}
                                trimZeroCents
                              />
                              <Text
                                style={[styles.balanceCaption, { color: theme.textSecondary }]}>
                                {owed ? 'owes you' : 'you owe'}
                              </Text>
                            </>
                          )}
                        </View>
                      </View>
                    </Card>
                  );
                })
              ) : (
                <ThemedText themeColor="textSecondary" style={styles.hint}>
                  No one yet. Split a bill and whoever you split it with shows up here.
                </ThemedText>
              )}

              <View style={styles.sectionHeader}>
                <SectionLabel>Groups</SectionLabel>
                <TextButton title="New group" onPress={() => router.push('/new-group')} />
              </View>

              {visibleGroups.length > 0 ? (
                visibleGroups.map((group) => (
                  <Card
                    key={group.id}
                    onPress={() => router.push(`/group/${group.id}`)}
                    style={styles.row}>
                    <View style={styles.rowInner}>
                      <Avatar emoji={group.emoji ?? '💸'} size={48} />
                      <View style={styles.groupInfo}>
                        <Text style={[styles.groupName, { color: theme.text }]} numberOfLines={1}>
                          {group.name}
                        </Text>
                        <Text style={[styles.meta, { color: theme.textSecondary }]}>
                          {group.members.length}{' '}
                          {group.members.length === 1 ? 'member' : 'members'}
                        </Text>
                      </View>
                      <Text style={[styles.chevron, { color: theme.textSecondary }]}>›</Text>
                    </View>
                  </Card>
                ))
              ) : (
                <ThemedText themeColor="textSecondary" style={styles.hint}>
                  No groups yet. Make one for a trip, a flat, or anything that runs longer than a
                  single bill.
                </ThemedText>
              )}
            </>
          )}
        </ScrollView>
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
  content: {
    paddingHorizontal: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.two,
  },
  title: {
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '700',
    letterSpacing: -0.5,
    paddingTop: Spacing.four,
  },
  firstLabel: {
    paddingTop: Spacing.four,
    paddingBottom: Spacing.one,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.five,
    paddingBottom: Spacing.one,
  },
  loader: {
    marginTop: Spacing.four,
  },
  row: {
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
  },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  name: {
    flex: 1,
    minWidth: 0,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
  },
  groupInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  /** Same face as `name`, but must not flex inside the column it sits in. */
  groupName: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
  },
  meta: {
    fontSize: 15,
    lineHeight: 20,
  },
  balance: {
    alignItems: 'flex-end',
  },
  balanceCaption: {
    fontSize: 13,
    lineHeight: 18,
  },
  chevron: {
    fontSize: 22,
    lineHeight: 24,
  },
  hint: {
    paddingVertical: Spacing.two,
  },
});
