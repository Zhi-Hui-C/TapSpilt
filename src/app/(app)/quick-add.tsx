import { Stack, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { FormError, PrimaryButton, TextButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { formatCents, parseAmountToCents } from '@/lib/money';
import { useCreateQuickBill } from '@/lib/queries/expenses';
import { useGroups } from '@/lib/queries/groups';
import { useMyProfile } from '@/lib/queries/profile';
import { knownPeople, type Person } from '@/lib/quick-group';

type Mode = 'equal' | 'exact' | 'percent';
const CURRENCY = 'USD';

export default function NewBillScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { session } = useSession();
  const { data: profile } = useMyProfile();
  const { data: groups } = useGroups();
  const createBill = useCreateQuickBill();

  const [amountText, setAmountText] = useState('');
  const [description, setDescription] = useState('');
  const [selected, setSelected] = useState<Map<string, Person>>(new Map());
  const [newName, setNewName] = useState('');
  const [paidByKey, setPaidByKey] = useState('me');
  const [mode, setMode] = useState<Mode>('equal');
  const [values, setValues] = useState<Record<string, string>>({});
  const [showOptions, setShowOptions] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suggestions = useMemo(
    () => (groups && session ? knownPeople(groups, session.user.id) : []),
    [groups, session]
  );
  const myName = profile?.display_name ?? 'You';
  const amountCents = parseAmountToCents(amountText);
  const others = [...selected.values()];
  const participants = [
    { key: 'me', name: 'You', avatarName: myName },
    ...others.map((p) => ({ key: p.key, name: p.name, avatarName: p.name })),
  ];

  function toggle(person: Person) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(person.key)) next.delete(person.key);
      else next.set(person.key, person);
      return next;
    });
    setPaidByKey((k) => (k === person.key ? 'me' : k));
  }

  function addByName() {
    const name = newName.trim();
    if (!name) return;
    const key = name.toLowerCase();
    setSelected((prev) => new Map(prev).set(key, { key, name, userId: null }));
    setNewName('');
  }

  const paidByLabel =
    paidByKey === 'me'
      ? 'You paid'
      : `${participants.find((p) => p.key === paidByKey)?.name ?? 'Someone'} paid`;
  const modeLabel = mode === 'equal' ? 'split evenly' : mode === 'exact' ? 'exact amounts' : 'percentages';

  let splitHint = '';
  if (mode === 'exact' && amountCents !== null) {
    const entered = participants.reduce(
      (s, p) => s + (parseAmountToCents(values[p.key] || '0') ?? 0),
      0
    );
    const left = amountCents - entered;
    splitHint =
      left === 0
        ? '✓ adds up'
        : `${formatCents(Math.abs(left), CURRENCY)} ${left > 0 ? 'left to assign' : 'over'}`;
  } else if (mode === 'percent') {
    const total = participants.reduce((s, p) => s + (parseFloat(values[p.key] || '0') || 0), 0);
    splitHint = total === 100 ? '✓ adds up to 100%' : `${total}% of 100%`;
  }

  const canSave =
    amountCents !== null && amountCents > 0 && description.trim().length > 0 && others.length > 0;

  async function handleSave() {
    setError(null);
    if (amountCents === null || amountCents <= 0) return setError('Enter a valid amount, like 12.50');
    if (!description.trim()) return setError('Add a short description');
    if (others.length === 0) return setError('Add at least one person to split with');
    if (mode === 'exact') {
      const entered = participants.reduce(
        (s, p) => s + (parseAmountToCents(values[p.key] || '0') ?? 0),
        0
      );
      if (entered !== amountCents) return setError('Exact amounts must add up to the total');
    }
    if (mode === 'percent') {
      const total = participants.reduce((s, p) => s + (parseFloat(values[p.key] || '0') || 0), 0);
      if (Math.round(total) !== 100) return setError('Percentages must add up to 100%');
    }
    try {
      const { groupId } = await createBill.mutateAsync({
        people: others,
        description: description.trim(),
        amountCents,
        currency: CURRENCY,
        paidByKey,
        splitMode: mode,
        values,
      });
      router.replace(`/group/${groupId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the bill');
    }
  }

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: 'New bill' }} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <View style={styles.amountRow}>
          <Text style={[styles.currency, { color: theme.textSecondary }]}>$</Text>
          <TextInput
            value={amountText}
            onChangeText={setAmountText}
            placeholder="0.00"
            placeholderTextColor={theme.textSecondary}
            keyboardType="decimal-pad"
            inputMode="decimal"
            autoFocus
            style={[styles.amountInput, { color: theme.text }]}
          />
        </View>

        <ThemedTextInput
          placeholder="What's it for? (e.g. Dinner at Maki)"
          value={description}
          onChangeText={setDescription}
        />

        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
          SPLIT WITH
        </ThemedText>
        <View style={styles.chips}>
          <PersonChip label="You" avatarName={myName} selected locked />
          {suggestions.map((p) => (
            <PersonChip
              key={p.key}
              label={p.name}
              avatarName={p.name}
              selected={selected.has(p.key)}
              onPress={() => toggle(p)}
            />
          ))}
          {others
            .filter((p) => !suggestions.some((s) => s.key === p.key))
            .map((p) => (
              <PersonChip
                key={p.key}
                label={p.name}
                avatarName={p.name}
                selected
                removable
                onPress={() => toggle(p)}
              />
            ))}
        </View>
        <View style={styles.addRow}>
          <ThemedTextInput
            placeholder="Add someone by name"
            value={newName}
            onChangeText={setNewName}
            onSubmitEditing={addByName}
            returnKeyType="done"
            style={styles.addInput}
          />
          <PrimaryButton
            title="Add"
            disabled={!newName.trim()}
            onPress={addByName}
            style={styles.addBtn}
          />
        </View>

        <Pressable onPress={() => setShowOptions((s) => !s)} style={styles.summaryRow}>
          <ThemedText type="small" themeColor="textSecondary">
            {paidByLabel} · {modeLabel}
          </ThemedText>
          <ThemedText type="small" style={{ color: theme.accent }}>
            {showOptions ? 'Hide options ▴' : 'More options ▾'}
          </ThemedText>
        </Pressable>

        {showOptions && (
          <View style={[styles.options, { borderTopColor: theme.border }]}>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
              PAID BY
            </ThemedText>
            <View style={styles.chips}>
              {participants.map((p) => (
                <SmallChip
                  key={p.key}
                  label={p.name}
                  selected={paidByKey === p.key}
                  onPress={() => setPaidByKey(p.key)}
                />
              ))}
            </View>

            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
              SPLIT
            </ThemedText>
            <View style={styles.chips}>
              <SmallChip label="Evenly" selected={mode === 'equal'} onPress={() => setMode('equal')} />
              <SmallChip
                label="Exact amounts"
                selected={mode === 'exact'}
                onPress={() => setMode('exact')}
              />
              <SmallChip
                label="Percentages"
                selected={mode === 'percent'}
                onPress={() => setMode('percent')}
              />
            </View>

            {mode !== 'equal' && (
              <View style={styles.valuesList}>
                {participants.map((p) => (
                  <View key={p.key} style={styles.valueRow}>
                    <ThemedText style={styles.valueName} numberOfLines={1}>
                      {p.name}
                    </ThemedText>
                    <ThemedTextInput
                      placeholder={mode === 'exact' ? '0.00' : '0%'}
                      value={values[p.key] ?? ''}
                      onChangeText={(t) => setValues((v) => ({ ...v, [p.key]: t }))}
                      keyboardType="decimal-pad"
                      inputMode="decimal"
                      style={styles.valueInput}
                    />
                  </View>
                ))}
                <ThemedText type="small" themeColor="textSecondary" style={styles.addsUp}>
                  {splitHint}
                </ThemedText>
              </View>
            )}
          </View>
        )}

        <FormError message={error} />

        <PrimaryButton
          title={amountCents ? `Save bill — ${formatCents(amountCents, CURRENCY)}` : 'Save bill'}
          loading={createBill.isPending || createBill.isSuccess}
          disabled={!canSave}
          onPress={handleSave}
        />
        <TextButton
          title="Have a receipt? Split by item →"
          onPress={() => router.push('/itemized-bill')}
          style={styles.byItemLink}
        />
        <ThemedText type="small" themeColor="textSecondary" style={styles.footNote}>
          People you add don&apos;t need an account — invite them from the group anytime.
        </ThemedText>
      </ScrollView>
    </ThemedView>
  );
}

function PersonChip({
  label,
  avatarName,
  selected,
  onPress,
  locked,
  removable,
}: {
  label: string;
  avatarName: string;
  selected: boolean;
  onPress?: () => void;
  locked?: boolean;
  removable?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={locked ? undefined : onPress} disabled={locked}>
      <View
        style={[
          styles.personChip,
          {
            borderColor: selected ? theme.accent : theme.border,
            backgroundColor: selected ? theme.backgroundSelected : theme.backgroundElement,
          },
        ]}>
        <Avatar name={avatarName} size={24} />
        <ThemedText type="small">{label}</ThemedText>
        {removable && <Text style={[styles.chipX, { color: theme.textSecondary }]}>✕</Text>}
      </View>
    </Pressable>
  );
}

function SmallChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress}>
      <View
        style={[
          styles.smallChip,
          {
            borderColor: selected ? theme.accent : theme.border,
            backgroundColor: selected ? theme.backgroundSelected : theme.backgroundElement,
          },
        ]}>
        <ThemedText type="small" themeColor={selected ? 'text' : 'textSecondary'}>
          {label}
        </ThemedText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
    width: '100%',
  },
  content: {
    maxWidth: MaxContentWidth,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.three,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.two,
  },
  currency: {
    fontSize: 34,
    fontWeight: '600',
  },
  amountInput: {
    fontSize: 44,
    fontWeight: '700',
    minWidth: 120,
    textAlign: 'center',
    padding: 0,
  },
  label: {
    letterSpacing: 1,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  personChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  chipX: {
    fontSize: 12,
    fontWeight: '700',
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  addInput: {
    flex: 1,
    alignSelf: 'auto',
  },
  addBtn: {
    alignSelf: 'auto',
    paddingHorizontal: Spacing.four,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.one,
  },
  options: {
    gap: Spacing.two,
    paddingTop: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  smallChip: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  valuesList: {
    gap: Spacing.two,
    paddingTop: Spacing.one,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  valueName: {
    flex: 1,
  },
  valueInput: {
    flexBasis: 120,
    flexGrow: 0,
    alignSelf: 'auto',
  },
  addsUp: {
    textAlign: 'right',
  },
  byItemLink: {
    alignSelf: 'center',
  },
  footNote: {
    textAlign: 'center',
  },
});
