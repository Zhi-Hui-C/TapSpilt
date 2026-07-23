import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/lib/auth-context';
import { useEnsureQuickGroup, useGroups } from '@/lib/queries/groups';
import { knownPeople, type Person } from '@/lib/quick-group';

export default function QuickAddScreen() {
  const router = useRouter();
  const { session } = useSession();
  const { data: groups } = useGroups();
  const ensureGroup = useEnsureQuickGroup();

  const [selected, setSelected] = useState<Map<string, Person>>(new Map());
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const suggestions = useMemo(
    () => (groups && session ? knownPeople(groups, session.user.id) : []),
    [groups, session]
  );

  function toggle(person: Person) {
    const next = new Map(selected);
    if (next.has(person.key)) next.delete(person.key);
    else next.set(person.key, person);
    setSelected(next);
  }

  function addByName() {
    const name = newName.trim();
    if (!name) return;
    toggle({ key: name.toLowerCase(), name, userId: null });
    setNewName('');
  }

  async function handleContinue() {
    setError(null);
    try {
      const groupId = await ensureGroup.mutateAsync([...selected.values()]);
      router.replace(`/group/${groupId}/add-expense`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    }
  }

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ThemedText themeColor="textSecondary">Who shared this expense with you?</ThemedText>

        {suggestions.length > 0 && (
          <ThemedView style={styles.chipRow}>
            {suggestions.map((p) => (
              <Pressable key={p.key} onPress={() => toggle(p)}>
                <ThemedView
                  type={selected.has(p.key) ? 'backgroundSelected' : 'backgroundElement'}
                  style={styles.chip}>
                  <ThemedText
                    type="small"
                    themeColor={selected.has(p.key) ? 'text' : 'textSecondary'}>
                    {selected.has(p.key) ? '✓ ' : ''}
                    {p.name}
                  </ThemedText>
                </ThemedView>
              </Pressable>
            ))}
          </ThemedView>
        )}

        {/* people typed in by name who aren't in the suggestions */}
        {[...selected.values()].filter((p) => !suggestions.some((s) => s.key === p.key)).length >
          0 && (
          <ThemedView style={styles.chipRow}>
            {[...selected.values()]
              .filter((p) => !suggestions.some((s) => s.key === p.key))
              .map((p) => (
                <Pressable key={p.key} onPress={() => toggle(p)}>
                  <ThemedView type="backgroundSelected" style={styles.chip}>
                    <ThemedText type="small">✓ {p.name} ✕</ThemedText>
                  </ThemedView>
                </Pressable>
              ))}
          </ThemedView>
        )}

        <ThemedView style={styles.addRow}>
          <ThemedTextInput
            placeholder="Add someone by name"
            value={newName}
            onChangeText={setNewName}
            onSubmitEditing={addByName}
            style={styles.addInput}
          />
          <PrimaryButton title="Add" disabled={!newName.trim()} onPress={addByName} />
        </ThemedView>

        <FormError message={error} />

        <PrimaryButton
          title="Continue to expense"
          loading={ensureGroup.isPending}
          disabled={selected.size === 0}
          onPress={handleContinue}
        />
        <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
          People you pick don&apos;t need accounts — you can invite them later.
        </ThemedText>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  content: {
    flexGrow: 1,
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    width: '100%',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.three,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.four,
  },
  addRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'center',
  },
  addInput: {
    flex: 1,
    alignSelf: 'auto',
  },
  hint: {
    textAlign: 'center',
  },
});
