import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TextButton } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { computeDashboard } from '@/lib/dashboard';
import { formatCents } from '@/lib/money';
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

  const friends = dashboard?.rows ?? [];
  const currency = dashboard?.currency ?? 'USD';
  // hidden groups back quick expenses; they don't belong in the list
  const visibleGroups = (groups ?? []).filter((g) => !g.is_hidden);
  const isLoading = groupsLoading || balancesLoading;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <ThemedText type="subtitle" style={styles.title}>
            Friends
          </ThemedText>

          {isLoading && friends.length === 0 && visibleGroups.length === 0 ? (
            <ActivityIndicator color={theme.accent} style={styles.loader} />
          ) : (
            <>
              {/* People you have open balances with */}
              {friends.length > 0
                ? friends.map((item) => {
                    const owed = item.netCents > 0;
                    return (
                      <Card
                        key={item.key}
                        onPress={() => router.push(`/group/${item.groupIds[0]}`)}
                        style={styles.row}>
                        <View style={styles.rowInner}>
                          <Avatar name={item.name} size={44} />
                          <View style={styles.info}>
                            <ThemedText numberOfLines={1}>{item.name}</ThemedText>
                            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                              {item.groupNames.join(' · ')}
                            </ThemedText>
                          </View>
                          <View style={styles.balance}>
                            <ThemedText
                              type="smallBold"
                              style={{ color: owed ? theme.positive : theme.negative }}>
                              {formatCents(Math.abs(item.netCents), currency)}
                            </ThemedText>
                            <ThemedText type="small" themeColor="textSecondary">
                              {owed ? 'owes you' : 'you owe'}
                            </ThemedText>
                          </View>
                        </View>
                      </Card>
                    );
                  })
                : !isLoading && (
                    <ThemedText themeColor="textSecondary" style={styles.hint}>
                      No open balances yet. Split a bill and whoever owes you — or you owe — shows up
                      here.
                    </ThemedText>
                  )}

              {/* Groups */}
              <View style={styles.sectionHeader}>
                <ThemedText type="smallBold" themeColor="textSecondary">
                  GROUPS
                </ThemedText>
                <TextButton title="New group" onPress={() => router.push('/new-group')} />
              </View>

              {visibleGroups.length > 0
                ? visibleGroups.map((g) => (
                    <Card
                      key={g.id}
                      onPress={() => router.push(`/group/${g.id}`)}
                      style={styles.row}>
                      <View style={styles.rowInner}>
                        <Avatar emoji={g.emoji ?? '💸'} size={44} />
                        <View style={styles.info}>
                          <ThemedText numberOfLines={1}>{g.name}</ThemedText>
                          <ThemedText type="small" themeColor="textSecondary">
                            {g.members.length} {g.members.length === 1 ? 'member' : 'members'}
                          </ThemedText>
                        </View>
                      </View>
                    </Card>
                  ))
                : !isLoading && (
                    <ThemedText themeColor="textSecondary" style={styles.hint}>
                      No groups yet. Create one for your apartment, trip, or friend circle.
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
    paddingTop: Spacing.three,
    paddingBottom: Spacing.one,
  },
  loader: {
    marginTop: Spacing.four,
  },
  row: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  info: {
    flex: 1,
    gap: Spacing.half,
  },
  balance: {
    alignItems: 'flex-end',
    gap: Spacing.half,
  },
  hint: {
    paddingVertical: Spacing.two,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.four,
    paddingBottom: Spacing.one,
  },
});
