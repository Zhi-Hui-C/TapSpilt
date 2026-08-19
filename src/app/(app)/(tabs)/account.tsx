import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { Figure } from '@/components/ui/money';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { computeDashboard } from '@/lib/dashboard';
import { useAllBalances, useRecentExpenses } from '@/lib/queries/expenses';
import { useGroups } from '@/lib/queries/groups';
import { useMyProfile } from '@/lib/queries/profile';
import { supabase } from '@/lib/supabase';

/** One of the three serif counters under the avatar. */
function Stat({ value, label }: { value: number; label: string }) {
  const theme = useTheme();
  return (
    <View style={styles.stat}>
      <Figure>{value}</Figure>
      <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{label}</Text>
    </View>
  );
}

export default function AccountScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { session } = useSession();
  const { data: profile } = useMyProfile();
  const { data: groups } = useGroups();
  const { data: balances } = useAllBalances();
  const { data: recentExpenses } = useRecentExpenses();

  const isGuest = session?.user.is_anonymous ?? false;
  const displayName = profile?.display_name?.trim() || 'You';

  const friendCount = useMemo(() => {
    if (!session || !groups || !balances) return 0;
    return computeDashboard(session.user.id, groups, balances).people.length;
  }, [session, groups, balances]);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <Avatar name={displayName} size={80} />
            <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={[styles.email, { color: theme.textSecondary }]} numberOfLines={1}>
              {isGuest ? 'Guest — no login yet' : session?.user.email}
            </Text>
          </View>

          <View style={styles.stats}>
            <Stat value={groups?.length ?? 0} label="Trips" />
            <Stat value={recentExpenses?.length ?? 0} label="Bills" />
            <Stat value={friendCount} label="Friends" />
          </View>

          <SectionLabel style={styles.sectionLabel}>Account</SectionLabel>
          <ListGroup>
            <ListRow
              glyph="👤"
              label={isGuest ? 'Edit profile & create a login' : 'Edit profile'}
              onPress={() => router.push('/edit-profile')}
            />
            <ListRow
              glyph="💳"
              label="Payment methods"
              onPress={() => router.push('/payment-methods')}
            />
            {!isGuest && (
              <ListRow
                glyph="🔒"
                label="Change password"
                onPress={() => router.push('/change-password')}
              />
            )}
          </ListGroup>

          <View style={styles.signOutBlock}>
            <ListGroup>
              <ListRow
                glyph="🚪"
                label="Sign out"
                tone="danger"
                chevron={false}
                onPress={() => supabase.auth.signOut()}
              />
            </ListGroup>
          </View>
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
    paddingTop: Spacing.five,
    paddingBottom: BottomTabInset + Spacing.four,
  },
  header: {
    alignItems: 'center',
    gap: Spacing.two,
  },
  name: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  email: {
    fontSize: 16,
    lineHeight: 22,
    marginTop: -Spacing.one,
  },
  stats: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.five,
    paddingTop: Spacing.four,
  },
  stat: {
    alignItems: 'center',
    gap: 2,
  },
  statLabel: {
    fontSize: 15,
    lineHeight: 20,
  },
  sectionLabel: {
    paddingTop: Spacing.five,
    paddingBottom: Spacing.two,
  },
  signOutBlock: {
    paddingTop: Spacing.five,
  },
});
