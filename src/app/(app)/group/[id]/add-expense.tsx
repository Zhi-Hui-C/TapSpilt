import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FormError, PrimaryButton } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ActionCard } from '@/components/ui/action-card';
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
import { useCreateExpense } from '@/lib/queries/expenses';
import { useGroup } from '@/lib/queries/groups';
import { pickAndScanReceipt, stashScannedReceipt } from '@/lib/receipt';
import { splitEqually, splitExact } from '@/lib/split';

/** In a group the members are the split set, so there are no line items here. */
type SplitMode = 'evenly' | 'exact';
const SPLIT_MODES = [
  { value: 'evenly', label: 'Split evenly' },
  { value: 'exact', label: 'Customize' },
] as const;

/** Circular member tile with a check badge — same affordance as the quick flow. */
function PersonPick({
  name,
  label,
  selected,
  onPress,
}: {
  name: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.personPick, pressed && styles.pressed]}>
      <View style={!selected && styles.dimmed}>
        <Avatar name={name} size={64} />
        {selected ? (
          <View
            style={[
              styles.checkBadge,
              { backgroundColor: theme.accent, borderColor: theme.background },
            ]}>
            <Text style={styles.checkGlyph}>✓</Text>
          </View>
        ) : null}
      </View>
      <ThemedText type="small" themeColor={selected ? 'text' : 'textSecondary'} numberOfLines={1}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

export default function AddExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { session } = useSession();
  const { data: group } = useGroup(id);
  const createExpense = useCreateExpense(id!);

  /** 0 = how to add it, 1 = what the bill was, 2 = who's in + how to split. */
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [description, setDescription] = useState('');
  const [amountText, setAmountText] = useState('');
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [paidByKey, setPaidByKey] = useState<string | null>(null);
  const [splitMode, setSplitMode] = useState<SplitMode>('evenly');
  const [exactText, setExactText] = useState<Record<string, string>>({});
  const [scanning, setScanning] = useState<'camera' | 'library' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const currency = group?.default_currency ?? 'USD';
  const amountCents = parseAmountToCents(amountText) ?? 0;
  const myMemberId = group?.members.find((m) => m.linked_user_id === session?.user.id)?.id;

  const participants = (group?.members ?? [])
    .filter((m) => !excluded.has(m.id))
    .map((m) => ({
      key: m.id,
      name: m.linked_user_id === session?.user.id ? 'You' : m.display_name,
      avatarName: m.display_name,
    }));
  const effectivePaidByKey =
    paidByKey && participants.some((p) => p.key === paidByKey) ? paidByKey : (myMemberId ?? null);

  const exactEnteredCents = participants.reduce(
    (sum, p) => sum + (parseAmountToCents(exactText[p.key] ?? '') ?? 0),
    0
  );
  const exactRemainingCents = amountCents - exactEnteredCents;

  /** Engines throw mid-edit (zero total, shares that don't sum) — guard. */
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

  async function handleScan(source: 'camera' | 'library') {
    setError(null);
    setScanning(source);
    try {
      const receipt = await pickAndScanReceipt(source);
      if (!receipt) return; // cancelled — stay on the chooser
      // A scan gives line items, so hand off to the wizard that can assign them.
      stashScannedReceipt(receipt);
      router.replace(`/itemized-bill?groupId=${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not scan the receipt');
    } finally {
      setScanning(null);
    }
  }

  function toggleMember(memberId: string) {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  }

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace(`/group/${id}`);
  }

  function goBack() {
    setError(null);
    if (step === 0) return close();
    setStep((s) => (s === 2 ? 1 : 0));
  }

  function goNext() {
    setError(null);
    if (amountCents <= 0) return setError('Enter how much the bill was');
    if (!description.trim()) return setError('Give the bill a name');
    setStep(2);
  }

  async function handleSave() {
    setError(null);
    if (participants.length === 0) return setError('Pick at least one person');
    if (splits.length === 0) {
      return setError(
        splitMode === 'exact'
          ? exactRemainingCents > 0
            ? `${formatCents(exactRemainingCents, currency)} still unassigned`
            : `${formatCents(-exactRemainingCents, currency)} over the total`
          : 'Could not work out the split'
      );
    }
    if (!effectivePaidByKey) return setError('Pick who paid');
    try {
      const created = await createExpense.mutateAsync({
        description: description.trim(),
        amountCents,
        paidByMemberId: effectivePaidByKey,
        splits,
        currency,
        // A scanned receipt goes to the itemized wizard, which stores it there.
        receipt: null,
      });
      router.replace(created ? `/group/${id}/expense/${created}` : `/group/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the bill');
    }
  }

  if (!group) {
    return (
      <ThemedView style={styles.loading}>
        <ActivityIndicator color={theme.accent} />
      </ThemedView>
    );
  }

  const heading =
    step === 0
      ? { title: 'Add an expense', subtitle: 'How do you want to add it?' }
      : step === 1
        ? { title: 'What was the bill?', subtitle: `A name and the total for ${group.name}.` }
        : { title: "Who's in?", subtitle: 'Tap anyone who wasn’t part of this one.' };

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
          {step === 0 && (
            <>
              <ActionCard
                glyph="📷"
                tint="peach"
                title={scanning === 'camera' ? 'Scanning…' : 'Scan a receipt'}
                subtitle="Point your camera at any receipt"
                chevron
                disabled={scanning !== null}
                onPress={() => handleScan('camera')}
              />
              <ActionCard
                glyph="🖼️"
                tint="lavender"
                title={scanning === 'library' ? 'Scanning…' : 'Upload a receipt'}
                subtitle="Pick from your photo library"
                chevron
                disabled={scanning !== null}
                onPress={() => handleScan('library')}
              />
              <ActionCard
                glyph="✏️"
                tint="green"
                title="Enter manually"
                subtitle="Type in the details yourself"
                chevron
                disabled={scanning !== null}
                onPress={() => setStep(1)}
              />
            </>
          )}

          {step === 1 && (
            <>
              <Field
                label="Bill name"
                placeholder="e.g. Groceries"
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
              </View>

              <View style={styles.peopleRow}>
                {group.members.map((m) => (
                  <PersonPick
                    key={m.id}
                    name={m.display_name}
                    label={m.linked_user_id === session?.user.id ? 'You' : m.display_name}
                    selected={!excluded.has(m.id)}
                    onPress={() => toggleMember(m.id)}
                  />
                ))}
              </View>

              <SectionLabel style={styles.howLabel}>How to split</SectionLabel>
              <Segmented options={SPLIT_MODES} value={splitMode} onChange={setSplitMode} />

              {splitMode === 'evenly' ? (
                <Callout label="Each person pays">
                  <Money cents={evenShareCents} currency={currency} color={calloutColor()} />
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
                      currency={currency}
                      color={calloutColor(exactRemainingCents === 0 ? 'green' : 'sand')}
                    />
                  </Callout>
                </>
              )}
            </>
          )}

          {scanning && <ActivityIndicator color={theme.accent} style={styles.loader} />}
          <FormError message={error} />
        </ScrollView>

        {step > 0 && (
          <View style={styles.footer}>
            <PrimaryButton
              title={step === 1 ? 'Continue' : `Save — ${formatCents(amountCents, currency)}`}
              loading={createExpense.isPending || createExpense.isSuccess}
              onPress={step === 1 ? goNext : handleSave}
            />
          </View>
        )}
      </SafeAreaView>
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
  dimmed: {
    opacity: 0.35,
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
  loader: {
    paddingTop: Spacing.three,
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
