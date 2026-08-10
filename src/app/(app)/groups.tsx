import { Link, useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useGroups } from '@/lib/queries/groups';

export default function GroupsScreen() {
  const router = useRouter();
  const { data: allGroups, isLoading, error } = useGroups();
  // hidden groups back quick expenses; they don't clutter the Groups tab
  const groups = allGroups?.filter((g) => !g.is_hidden);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedView style={styles.header}>
          <ThemedText type="subtitle">Groups</ThemedText>
          <Link href="/new-group">
            <ThemedText type="linkPrimary">+ New group</ThemedText>
          </Link>
        </ThemedView>

        {isLoading && <ActivityIndicator style={styles.centerFill} />}

        {error && (
          <ThemedText themeColor="textSecondary" style={styles.centerFill}>
            Couldn&apos;t load groups.
          </ThemedText>
        )}

        {groups && groups.length === 0 && (
          <ThemedView style={styles.empty}>
            <ThemedText type="subtitle" style={styles.emptyText}>
              🧾
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.emptyText}>
              No groups yet. Create one for your apartment, trip, or friend circle.
            </ThemedText>
            <PrimaryButton
              title="Create your first group"
              onPress={() => router.push('/new-group')}
            />
          </ThemedView>
        )}

        {groups && groups.length > 0 && (
          <FlatList
            data={groups}
            keyExtractor={(g) => g.id}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <Pressable onPress={() => router.push(`/group/${item.id}`)}>
                {({ pressed }) => (
                  <ThemedView
                    type={pressed ? 'backgroundSelected' : 'backgroundElement'}
                    style={styles.groupCard}>
                    <ThemedText type="subtitle">{item.emoji ?? '💸'}</ThemedText>
                    <ThemedView
                      type={pressed ? 'backgroundSelected' : 'backgroundElement'}
                      style={styles.groupInfo}>
                      <ThemedText>{item.name}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {item.members.length} {item.members.length === 1 ? 'member' : 'members'}
                      </ThemedText>
                    </ThemedView>
                  </ThemedView>
                )}
              </Pressable>
            )}
          />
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
    paddingHorizontal: Spacing.four,
    paddingBottom: BottomTabInset,
    alignSelf: 'stretch',
    width: '100%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.three,
  },
  centerFill: {
    marginTop: Spacing.six,
    textAlign: 'center',
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.three,
    paddingBottom: Spacing.six,
  },
  emptyText: {
    textAlign: 'center',
  },
  list: {
    gap: Spacing.two,
  },
  groupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  groupInfo: {
    gap: Spacing.half,
  },
});
