import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/lib/auth-context';
import { computeDashboard } from '@/lib/dashboard';
import { formatCents } from '@/lib/money';
import { useAllBalances } from '@/lib/queries/expenses';
import { useGroups } from '@/lib/queries/groups';

export default function HomeScreen() {
  const router = useRouter();
  const { session } = useSession();
  const { data: groups, isLoading: groupsLoading } = useGroups();
  const { data: balances, isLoading: balancesLoading } = useAllBalances();

  const dashboard = useMemo(() => {
    if (!session || !groups || !balances) return null;
    return computeDashboard(session.user.id, groups, balances);
  }, [session, groups, balances]);

  const isLoading = groupsLoading || balancesLoading;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle" style={styles.heading}>
          Home
        </ThemedText>

        {isLoading && <ActivityIndicator />}

        {dashboard && (
          <>
            <ThemedView type="backgroundElement" style={styles.summaryCard}>
              <ThemedView type="backgroundElement" style={styles.summaryCol}>
                <ThemedText type="small" themeColor="textSecondary">
                  You are owed
                </ThemedText>
                <ThemedText type="subtitle" style={styles.positive}>
                  {formatCents(dashboard.owedToMeCents, dashboard.currency)}
                </ThemedText>
              </ThemedView>
              <ThemedView type="backgroundElement" style={styles.summaryCol}>
                <ThemedText type="small" themeColor="textSecondary">
                  You owe
                </ThemedText>
                <ThemedText type="subtitle" style={styles.negative}>
                  {formatCents(dashboard.iOweCents, dashboard.currency)}
                </ThemedText>
              </ThemedView>
            </ThemedView>

            {dashboard.rows.length === 0 ? (
              <ThemedView style={styles.empty}>
                <ThemedText type="subtitle" style={styles.center}>
                  🎉
                </ThemedText>
                <ThemedText themeColor="textSecondary" style={styles.center}>
                  All settled up. Add an expense from one of your groups to get started.
                </ThemedText>
                <PrimaryButton title="Go to groups" onPress={() => router.push('/groups')} />
              </ThemedView>
            ) : (
              <FlatList
                data={dashboard.rows}
                keyExtractor={(r) => r.key}
                contentContainerStyle={styles.list}
                renderItem={({ item }) => (
                  <ThemedView type="backgroundElement" style={styles.personRow}>
                    <ThemedView type="backgroundElement" style={styles.personInfo}>
                      <ThemedText>{item.name}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {item.groupNames.join(' · ')}
                      </ThemedText>
                    </ThemedView>
                    <ThemedText style={item.netCents > 0 ? styles.positive : styles.negative}>
                      {item.netCents > 0 ? 'owes you ' : 'you owe '}
                      {formatCents(Math.abs(item.netCents), dashboard.currency)}
                    </ThemedText>
                  </ThemedView>
                )}
              />
            )}
          </>
        )}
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
    paddingHorizontal: Spacing.four,
    paddingBottom: BottomTabInset,
    gap: Spacing.three,
  },
  heading: {
    paddingTop: Spacing.three,
  },
  center: {
    textAlign: 'center',
  },
  summaryCard: {
    flexDirection: 'row',
    borderRadius: Spacing.three,
    padding: Spacing.three,
  },
  summaryCol: {
    flex: 1,
    gap: Spacing.one,
    alignItems: 'center',
  },
  positive: {
    color: '#2f9e44',
  },
  negative: {
    color: '#e5484d',
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.three,
    paddingBottom: Spacing.six,
  },
  list: {
    gap: Spacing.two,
  },
  personRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  personInfo: {
    gap: Spacing.half,
    flexShrink: 1,
  },
});
