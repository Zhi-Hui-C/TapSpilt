import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/lib/auth-context';
import { useAddMember, useGroup } from '@/lib/queries/groups';

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useSession();
  const { data: group, isLoading } = useGroup(id);
  const addMember = useAddMember(id!);
  const [newMemberName, setNewMemberName] = useState('');

  async function handleAddMember() {
    const name = newMemberName.trim();
    if (!name) return;
    try {
      await addMember.mutateAsync({ displayName: name });
      setNewMemberName('');
    } catch {
      // shown via addMember.error
    }
  }

  if (isLoading || !group) {
    return (
      <ThemedView style={styles.loading}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: `${group.emoji ?? '💸'} ${group.name}` }} />
      <ThemedView style={styles.content}>
        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
          MEMBERS
        </ThemedText>

        <FlatList
          data={group.members}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <ThemedView type="backgroundElement" style={styles.memberRow}>
              <ThemedText>{item.display_name}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {item.linked_user_id === session?.user.id
                  ? 'you'
                  : item.linked_user_id
                    ? ''
                    : 'no account yet'}
              </ThemedText>
            </ThemedView>
          )}
          ListFooterComponent={
            <ThemedView style={styles.addMember}>
              <ThemedTextInput
                placeholder="Add member by name"
                value={newMemberName}
                onChangeText={setNewMemberName}
                onSubmitEditing={handleAddMember}
                style={styles.addMemberInput}
              />
              <PrimaryButton
                title="Add"
                loading={addMember.isPending}
                disabled={!newMemberName.trim()}
                onPress={handleAddMember}
              />
              <FormError message={addMember.error ? addMember.error.message : null} />
            </ThemedView>
          }
        />

        <ThemedText themeColor="textSecondary" style={styles.placeholder}>
          Expenses coming next — this is where the bill splitting happens.
        </ThemedText>
      </ThemedView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
  },
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
  },
  sectionLabel: {
    paddingTop: Spacing.four,
    paddingBottom: Spacing.two,
  },
  list: {
    gap: Spacing.two,
  },
  memberRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  addMember: {
    gap: Spacing.two,
    paddingTop: Spacing.three,
  },
  addMemberInput: {
    alignSelf: 'stretch',
  },
  placeholder: {
    textAlign: 'center',
    paddingBottom: Spacing.five,
  },
});
