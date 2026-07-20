import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useCreateGroup } from '@/lib/queries/groups';

export default function NewGroupScreen() {
  const router = useRouter();
  const createGroup = useCreateGroup();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('');

  async function handleCreate() {
    try {
      const group = await createGroup.mutateAsync({
        name: name.trim(),
        emoji: emoji.trim() || undefined,
      });
      // Land on the new group, replacing the modal in history.
      router.replace(`/group/${group.id}`);
    } catch {
      // error state shown below via createGroup.error
    }
  }

  return (
    <ThemedView style={styles.container}>
      <ThemedView style={styles.form}>
        <ThemedTextInput
          placeholder="Group name (e.g. Ski Trip 2026)"
          value={name}
          onChangeText={setName}
          autoFocus
        />
        <ThemedTextInput
          placeholder="Emoji (optional, e.g. 🎿)"
          value={emoji}
          onChangeText={setEmoji}
        />
        <ThemedText type="small" themeColor="textSecondary">
          You&apos;ll be the group admin. Add friends on the next screen — they don&apos;t need
          accounts.
        </ThemedText>

        <FormError message={createGroup.error ? createGroup.error.message : null} />

        <PrimaryButton
          title="Create group"
          loading={createGroup.isPending}
          disabled={!name.trim()}
          onPress={handleCreate}
        />
      </ThemedView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  form: {
    flex: 1,
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    gap: Spacing.three,
  },
});
