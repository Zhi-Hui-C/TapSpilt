import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ReceiptReview } from '@/components/receipt-review';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { Callout, calloutColor } from '@/components/ui/callout';
import { Chip } from '@/components/ui/chip';
import { Field } from '@/components/ui/field';
import { SectionLabel } from '@/components/ui/list';
import { Money } from '@/components/ui/money';
import { RoundButton } from '@/components/ui/round-button';
import { Segmented } from '@/components/ui/segmented';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { formatCents, parseAmountToCents } from '@/lib/money';
import { useCreateSplitBill } from '@/lib/queries/expenses';
import { useGroups } from '@/lib/queries/groups';
import { useMyProfile } from '@/lib/queries/profile';
import { knownPeople, type Person } from '@/lib/quick-group';
import { takeScannedReceipt, type ScannedReceipt } from '@/lib/receipt';
import { splitEqually, splitExact } from '@/lib/split';

const CURRENCY = 'USD';

/**
 * Typed-in bills have no line items, so "by item" isn't on the table — the
 * host divides the total evenly or dictates each share.
 */
type SplitMode = 'evenly' | 'exact';
const SPLIT_MODES = [
  { value: 'evenly', label: 'Split evenly' },
  { value: 'exact', label: 'Customize' },
] as const;

/** Big circular person tile with a check badge, as on the mockup. */
function PersonPick({
  name,
  label,
  selected,
  onPress,
}: {
  name: string;
  label: string;
  selected?: boolean;
  onPress?: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.personPick, pressed && styles.pressed]}>
      <View>
        <Avatar name={name} size={64} />
        {selected ? (
          <View style={[styles.checkBadge, { backgroundColor: theme.accent, borderColor: theme.backgroundElement }]}>
            <Text style={styles.checkGlyph}>✓</Text>
          </View>
        ) : null}
      </View>
      <ThemedText type="small" numberOfLines={1}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

export default function NewBillScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { session } = useSession();
  const { data: profile } = useMyProfile();
  const { data: groups } = useGroups();
  const createBill = useCreateSplitBill();

  /** A receipt scanned on the chooser, if that path routed here. */
  const [scanned] = useState<ScannedReceipt | null>(() => takeScannedReceipt());

  const [step, setStep] = useState<1 | 2>(1);
  const [description, setDescription] = useState(() => scanned?.merchant ?? '');
  const [amountText, setAmountText] = useState(() =>
    scanned ? (scanned.total_cents / 100).toFixed(2) : ''
  );

  const [selected, setSelected] = useState<Map<string, Person>>(new Map());
  const [paidByKey, setPaidByKey] = useState('me');
  const [splitMode, setSplitMode] = useState<SplitMode>('evenly');
  const [exactText, setExactText] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  // The "Add" panel: pick a known friend, or type a brand-new name.
  const [addOpen, setAddOpen] = useState(false);
  const [addTab, setAddTab] = useState<'friends' | 'name'>('friends');
  const [newName, setNewName] = useState('');

  const myName = profile?.display_name ?? 'You';
  const others = [...selected.values()];
  const amountCents = parseAmountToCents(amountText) ?? 0;

  const participants = [
    { key: 'me', name: 'You', avatarName: myName },
    ...others.map((p) => ({ key: p.key, name: p.name, avatarName: p.name })),
  ];
  const effectivePaidByKey = participants.some((p) => p.key === paidByKey) ? paidByKey : 'me';

  const suggestions = useMemo(() => {
    if (!groups || !session) return [];
    return knownPeople(groups, session.user.id).filter((p) => !selected.has(p.key));
  }, [groups, session, selected]);

  const exactEnteredCents = participants.reduce(
    (sum, p) => sum + (parseAmountToCents(exactText[p.key] ?? '') ?? 0),
    0
  );
  const exactRemainingCents = amountCents - exactEnteredCents;

  /** Each engine throws mid-edit (zero total, shares that don't sum) — guard. */
  const splits = (() => {
    try {
      return splitMode === 'evenly'
        ? splitEqually(
            amountCents,
            participants.map((p) => p.key)
          )
        : splitExact(
            amountCents,
            participants.map((p) => ({
              memberId: p.key,
              amountCents: parseAmountToCents(exactText[p.key] ?? '') ?? 0,
            }))
          );
    } catch {
      return [];
    }
  })();
  const evenShareCents = splits[0]?.amountCents ?? 0;

  function togglePerson(person: Person) {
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
    setAddOpen(false);
  }

  function goBack() {
    setError(null);
    if (step === 2) return setStep(1);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  function goNext() {
    setError(null);
    if (amountCents <= 0) return setError('Enter how much the bill was');
    if (!description.trim()) return setError('Give the bill a name');
    setStep(2);
  }

  async function handleSave() {
    setError(null);
    if (splits.length === 0) {
      return setError(
        splitMode === 'exact'
          ? exactRemainingCents > 0
            ? `${formatCents(exactRemainingCents, CURRENCY)} still unassigned`
            : `${formatCents(-exactRemainingCents, CURRENCY)} over the total`
          : 'Could not work out the split'
      );
    }
    try {
      const { groupId, expenseId } = await createBill.mutateAsync({
        people: others,
        description: description.trim(),
        currency: CURRENCY,
        paidByKey: effectivePaidByKey,
        amountCents,
        splits: splits.map((s) => ({ memberKey: s.memberId, amountCents: s.amountCents })),
        receipt: scanned,
      });
      // A quick split is one bill, not a trip — land on the bill itself.
      router.replace(`/group/${groupId}/expense/${expenseId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the bill');
    }
  }

  const heading =
    step === 1
      ? { title: 'What was the bill?', subtitle: 'A name and the total — that’s all for now.' }
      : { title: 'Who was there?', subtitle: 'Add the people splitting this with you.' };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <View style={[styles.grabber, { backgroundColor: theme.border }]} />

        <View style={styles.header}>
          <RoundButton glyph="←" label="Back" onPress={goBack} />
          <View style={styles.headerText}>
            <Text style={[styles.title, { color: theme.text }]}>{heading.title}</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {heading.subtitle}
            </Text>
          </View>
          <RoundButton glyph="✕" label="Close" onPress={close} />
        </View>

        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {step === 1 && (
            <>
              <Field
                label="Bill name"
                placeholder="e.g. Dinner at Maki"
                value={description}
                onChangeText={setDescription}
                autoFocus
              />
              <Field
                label="Total"
                placeholder="0.00"
                value={amountText}
                onChangeText={setAmountText}
                keyboardType="decimal-pad"
                inputMode="decimal"
              />
              {scanned ? <ReceiptReview receipt={scanned} currency={CURRENCY} /> : null}
            </>
          )}

          {step === 2 && (
            <>
              <SectionLabel>Who paid?</SectionLabel>
              <View style={styles.chipRow}>
                {participants.map((p) => (
                  <Chip
                    key={p.key}
                    label={p.name}
                    avatarName={p.avatarName}
                    selected={effectivePaidByKey === p.key}
                    onPress={() => setPaidByKey(p.key)}
                  />
                ))}
                {others.length === 0 && (
                  <Chip label="+ Someone else?" dashed onPress={() => setAddOpen(true)} />
                )}
              </View>

              <View style={styles.peopleRow}>
                <PersonPick name={myName} label="You" selected />
                {others.map((p) => (
                  <PersonPick
                    key={p.key}
                    name={p.name}
                    label={p.name}
                    selected
                    onPress={() => togglePerson(p)}
                  />
                ))}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Add someone"
                  onPress={() => setAddOpen((v) => !v)}
                  style={({ pressed }) => [styles.personPick, pressed && styles.pressed]}>
                  <View style={[styles.addCircle, { borderColor: theme.textSecondary }]}>
                    <Text style={[styles.addGlyph, { color: theme.textSecondary }]}>+</Text>
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    Add
                  </ThemedText>
                </Pressable>
              </View>

              {addOpen && (
                <View
                  style={[
                    styles.addPanel,
                    { backgroundColor: theme.backgroundSelected, borderColor: theme.border },
                  ]}>
                  <Segmented
                    options={[
                      { value: 'friends', label: 'From friends' },
                      { value: 'name', label: 'By name' },
                    ]}
                    value={addTab}
                    onChange={setAddTab}
                  />

                  {addTab === 'friends' ? (
                    suggestions.length === 0 ? (
                      <ThemedText type="small" themeColor="textSecondary" style={styles.addEmpty}>
                        No one yet — add someone by name.
                      </ThemedText>
                    ) : (
                      suggestions.map((p) => (
                        <Pressable
                          key={p.key}
                          accessibilityRole="button"
                          accessibilityLabel={`Add ${p.name}`}
                          onPress={() => togglePerson(p)}
                          style={({ pressed }) => [styles.friendRow, pressed && styles.pressed]}>
                          <Avatar name={p.name} size={44} />
                          <ThemedText style={styles.friendName} numberOfLines={1}>
                            {p.name}
                          </ThemedText>
                          <View style={[styles.addPill, { backgroundColor: theme.accent }]}>
                            <Text style={styles.addPillGlyph}>+</Text>
                          </View>
                        </Pressable>
                      ))
                    )
                  ) : (
                    <View style={styles.byNameRow}>
                      <ThemedTextInput
                        placeholder="Their name"
                        value={newName}
                        onChangeText={setNewName}
                        onSubmitEditing={addByName}
                        returnKeyType="done"
                        style={styles.byNameInput}
                      />
                      <PrimaryButton
                        title="Add"
                        disabled={!newName.trim()}
                        onPress={addByName}
                        style={styles.byNameButton}
                      />
                    </View>
                  )}

                  <Pressable onPress={() => setAddOpen(false)} style={styles.cancelRow}>
                    <ThemedText themeColor="textSecondary">Cancel</ThemedText>
                  </Pressable>
                </View>
              )}

              <SectionLabel style={styles.howLabel}>How to split</SectionLabel>
              <Segmented options={SPLIT_MODES} value={splitMode} onChange={setSplitMode} />

              {splitMode === 'evenly' ? (
                <Callout label="Each person pays">
                  <Money cents={evenShareCents} currency={CURRENCY} color={calloutColor()} />
                </Callout>
              ) : (
                <>
                  {participants.map((p) => (
                    <View key={p.key} style={styles.exactRow}>
                      <Avatar name={p.avatarName} size={40} />
                      <ThemedText style={styles.exactName} numberOfLines={1}>
                        {p.name}
                      </ThemedText>
                      <View
                        style={[
                          styles.moneyBox,
                          { backgroundColor: theme.backgroundElement, borderColor: theme.border },
                        ]}>
                        <ThemedText type="small" themeColor="textSecondary">
                          $
                        </ThemedText>
                        <TextInput
                          placeholder="0.00"
                          placeholderTextColor={theme.textSecondary}
                          value={exactText[p.key] ?? ''}
                          onChangeText={(t) => setExactText((prev) => ({ ...prev, [p.key]: t }))}
                          keyboardType="decimal-pad"
                          inputMode="decimal"
                          style={[styles.moneyInput, { color: theme.text }]}
                        />
                      </View>
                    </View>
                  ))}
                  <Callout
                    label={
                      exactRemainingCents === 0
                        ? 'Adds up'
                        : exactRemainingCents > 0
                          ? 'Still to assign'
                          : 'Over the total by'
                    }
                    tint={exactRemainingCents === 0 ? 'green' : 'sand'}>
                    <Money
                      cents={Math.abs(exactRemainingCents)}
                      currency={CURRENCY}
                      color={calloutColor(exactRemainingCents === 0 ? 'green' : 'sand')}
                    />
                  </Callout>
                </>
              )}
            </>
          )}

          <FormError message={error} />
        </ScrollView>

        <View style={styles.footer}>
          <PrimaryButton
            title={step === 1 ? 'Continue' : `Save — ${formatCents(amountCents, CURRENCY)}`}
            loading={createBill.isPending || createBill.isSuccess}
            onPress={step === 1 ? goNext : handleSave}
          />
        </View>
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
    paddingTop: Spacing.two,
  },
  grabber: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: Radius.pill,
    marginBottom: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 20,
  },
  body: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
    gap: Spacing.two,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    paddingBottom: Spacing.two,
  },
  peopleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.four,
    rowGap: Spacing.three,
    paddingBottom: Spacing.two,
  },
  personPick: {
    alignItems: 'center',
    gap: Spacing.two,
    maxWidth: 84,
  },
  checkBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: Radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkGlyph: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  addCircle: {
    width: 64,
    height: 64,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addGlyph: {
    fontSize: 24,
    lineHeight: 28,
  },
  addPanel: {
    borderRadius: Radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  addEmpty: {
    paddingVertical: Spacing.three,
    textAlign: 'center',
  },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  friendName: {
    flex: 1,
    minWidth: 0,
  },
  addPill: {
    width: 32,
    height: 32,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPillGlyph: {
    color: '#FFFFFF',
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '600',
  },
  byNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
  byNameInput: {
    flex: 1,
    minWidth: 0,
    alignSelf: 'auto',
  },
  byNameButton: {
    alignSelf: 'auto',
    paddingHorizontal: Spacing.four,
  },
  cancelRow: {
    alignItems: 'center',
    paddingVertical: Spacing.two,
  },
  howLabel: {
    paddingTop: Spacing.three,
  },
  exactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  exactName: {
    flex: 1,
    minWidth: 0,
  },
  moneyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    width: 104,
    borderRadius: Radius.item,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.two,
    paddingVertical: 14,
  },
  moneyInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    textAlign: 'right',
    padding: 0,
  },
  footer: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  pressed: {
    opacity: 0.6,
  },
});
