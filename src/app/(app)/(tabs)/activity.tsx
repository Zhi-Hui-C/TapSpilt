import { ActivityIndicator, FlatList, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { formatCents } from '@/lib/money';
import { useActivity } from '@/lib/queries/activity';

type ActivityItem = NonNullable<ReturnType<typeof useActivity>['data']>[number];

function describe(item: ActivityItem): string {
  const actor = item.actor_profile?.display_name ?? 'Someone';
  const payload = (item.payload ?? {}) as Record<string, unknown>;
  const description = typeof payload.description === 'string' ? payload.description : '';
  const amount =
    typeof payload.amount_cents === 'number' && typeof payload.currency === 'string'
      ? ` (${formatCents(payload.amount_cents, payload.currency)})`
      : '';

  switch (item.verb) {
    case 'expense.created':
      return `${actor} added "${description}"${amount}`;
    case 'expense.updated':
      return `${actor} edited "${description}"`;
    case 'expense.deleted':
      return `${actor} deleted "${description}"`;
    case 'settlement.created':
      return `${actor} recorded a payment`;
    case 'member.joined':
      return `${actor} joined the group`;
    default:
      return `${actor} did something`;
  }
}

export default function ActivityScreen() {
  const { data: activity, isLoading } = useActivity();

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle" style={styles.heading}>
          Activity
        </ThemedText>

        {isLoading && <ActivityIndicator />}

        {activity && activity.length === 0 && (
          <ThemedText themeColor="textSecondary" style={styles.center}>
            Nothing yet — activity from all your groups shows up here.
          </ThemedText>
        )}

        <FlatList
          data={activity ?? []}
          keyExtractor={(a) => String(a.id)}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <ThemedView type="backgroundElement" style={styles.row}>
              <ThemedText type="small">{describe(item)}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {item.group?.emoji ?? '💸'} {item.group?.name} ·{' '}
                {new Date(item.created_at).toLocaleDateString()}
              </ThemedText>
            </ThemedView>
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
    paddingHorizontal: Spacing.four,
    paddingBottom: BottomTabInset,
    gap: Spacing.three,
  },
  heading: {
    paddingTop: Spacing.three,
  },
  center: {
    textAlign: 'center',
    marginTop: Spacing.six,
  },
  list: {
    gap: Spacing.two,
  },
  row: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.half,
  },
});
