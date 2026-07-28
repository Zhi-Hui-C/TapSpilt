import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { formatCents, parseAmountToCents } from '@/lib/money';
import { splitByPercent, splitEqually, splitExact, type Split } from '@/lib/split';

type Mode = 'equal' | 'exact' | 'percent';

export type ExpenseFormMember = {
  id: string;
  display_name: string;
  isSelf: boolean;
};

export type ExpenseFormValues = {
  description: string;
  amountCents: number;
  paidByMemberId: string;
  splits: Split[];
};

export type ExpenseFormInitial = {
  description: string;
  amountText: string;
  paidBy: string;
  /** member id → amount text; when present the form opens in "exact" mode */
  exactAmounts?: Record<string, string>;
};

type Props = {
  members: ExpenseFormMember[];
  currency: string;
  initial?: ExpenseFormInitial;
  submitLabel: string;
  pending: boolean;
  onSubmit: (values: ExpenseFormValues) => Promise<void>;
  /** Optional content rendered above the form fields (e.g. a receipt scanner). */
  topSlot?: ReactNode;
};

export function ExpenseForm({
  members,
  currency,
  initial,
  submitLabel,
  pending,
  onSubmit,
  topSlot,
}: Props) {
  const [description, setDescription] = useState(initial?.description ?? '');
  const [amountText, setAmountText] = useState(initial?.amountText ?? '');
  const [paidBy, setPaidBy] = useState<string | null>(initial?.paidBy ?? null);
  const [mode, setMode] = useState<Mode>(initial?.exactAmounts ? 'exact' : 'equal');
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [exactText, setExactText] = useState<Record<string, string>>(initial?.exactAmounts ?? {});
  const [percentText, setPercentText] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const myMemberId = members.find((m) => m.isSelf)?.id ?? null;
  const payer = paidBy ?? myMemberId;
  const amountCents = parseAmountToCents(amountText);

  /** Build splits from current form state; throws with a friendly message. */
  function buildSplits(): Split[] {
    if (amountCents === null) throw new Error('Enter a valid amount, like 12.50');
    if (mode === 'equal') {
      const included = members.filter((m) => !excluded.has(m.id)).map((m) => m.id);
      return splitEqually(amountCents, included);
    }
    if (mode === 'percent') {
      const entries = members
        .map((m) => ({ memberId: m.id, percent: parseFloat(percentText[m.id] || '0') || 0 }))
        .filter((e) => e.percent > 0);
      return splitByPercent(amountCents, entries);
    }
    const entries = members
      .map((m) => ({ memberId: m.id, amountCents: parseAmountToCents(exactText[m.id] || '0') }))
      .filter((e): e is Split => e.amountCents !== null && e.amountCents > 0);
    return splitExact(amountCents, entries);
  }

  // Live preview of the current split (null while the form is incomplete/invalid).
  const preview = useMemo(() => {
    try {
      return buildSplits();
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members, amountCents, mode, excluded, exactText, percentText]);

  async function handleSave() {
    setFormError(null);
    try {
      if (!description.trim()) throw new Error('Enter a description');
      if (!payer) throw new Error('Choose who paid');
      const splits = buildSplits();
      await onSubmit({
        description: description.trim(),
        amountCents: amountCents!,
        paidByMemberId: payer,
        splits,
      });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Something went wrong');
    }
  }

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        {topSlot}
        <ThemedTextInput
          placeholder="Description (e.g. Dinner at Luigi's)"
          value={description}
          onChangeText={setDescription}
          autoFocus={!initial}
        />
        <ThemedTextInput
          placeholder={`Amount (${currency})`}
          value={amountText}
          onChangeText={setAmountText}
          keyboardType="decimal-pad"
          inputMode="decimal"
        />

        <ThemedText type="smallBold" themeColor="textSecondary">
          PAID BY
        </ThemedText>
        <ThemedView style={styles.chipRow}>
          {members.map((m) => (
            <Chip
              key={m.id}
              label={m.isSelf ? `${m.display_name} (you)` : m.display_name}
              selected={payer === m.id}
              onPress={() => setPaidBy(m.id)}
            />
          ))}
        </ThemedView>

        <ThemedText type="smallBold" themeColor="textSecondary">
          SPLIT
        </ThemedText>
        <ThemedView style={styles.chipRow}>
          <Chip label="Equally" selected={mode === 'equal'} onPress={() => setMode('equal')} />
          <Chip label="Exact amounts" selected={mode === 'exact'} onPress={() => setMode('exact')} />
          <Chip
            label="Percentages"
            selected={mode === 'percent'}
            onPress={() => setMode('percent')}
          />
        </ThemedView>

        {mode === 'equal' && (
          <ThemedView style={styles.memberList}>
            {members.map((m) => {
              const included = !excluded.has(m.id);
              const share = preview?.find((s) => s.memberId === m.id)?.amountCents;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => {
                    const next = new Set(excluded);
                    if (included) next.add(m.id);
                    else next.delete(m.id);
                    setExcluded(next);
                  }}>
                  <ThemedView
                    type={included ? 'backgroundSelected' : 'backgroundElement'}
                    style={styles.splitRow}>
                    <ThemedText themeColor={included ? 'text' : 'textSecondary'}>
                      {included ? '✓ ' : '  '}
                      {m.display_name}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {included && share !== undefined ? formatCents(share, currency) : ''}
                    </ThemedText>
                  </ThemedView>
                </Pressable>
              );
            })}
          </ThemedView>
        )}

        {mode === 'exact' && (
          <ThemedView style={styles.memberList}>
            {members.map((m) => (
              <ThemedView key={m.id} style={styles.inputRow}>
                <ThemedText style={styles.inputRowLabel}>{m.display_name}</ThemedText>
                <ThemedTextInput
                  placeholder="0.00"
                  value={exactText[m.id] ?? ''}
                  onChangeText={(t) => setExactText({ ...exactText, [m.id]: t })}
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                  style={styles.inputRowField}
                />
              </ThemedView>
            ))}
            {amountCents !== null && (
              <ThemedText type="small" themeColor="textSecondary" style={styles.remaining}>
                {(() => {
                  const entered = members.reduce(
                    (sum, m) => sum + (parseAmountToCents(exactText[m.id] || '0') ?? 0),
                    0
                  );
                  const left = amountCents - entered;
                  return left === 0
                    ? '✓ adds up'
                    : `${formatCents(Math.abs(left), currency)} ${left > 0 ? 'left to assign' : 'over'}`;
                })()}
              </ThemedText>
            )}
          </ThemedView>
        )}

        {mode === 'percent' && (
          <ThemedView style={styles.memberList}>
            {members.map((m) => (
              <ThemedView key={m.id} style={styles.inputRow}>
                <ThemedText style={styles.inputRowLabel}>{m.display_name}</ThemedText>
                <ThemedTextInput
                  placeholder="0%"
                  value={percentText[m.id] ?? ''}
                  onChangeText={(t) => setPercentText({ ...percentText, [m.id]: t })}
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                  style={styles.inputRowField}
                />
              </ThemedView>
            ))}
            <ThemedText type="small" themeColor="textSecondary" style={styles.remaining}>
              {(() => {
                const total = members.reduce(
                  (sum, m) => sum + (parseFloat(percentText[m.id] || '0') || 0),
                  0
                );
                return total === 100 ? '✓ adds up to 100%' : `${total}% of 100%`;
              })()}
            </ThemedText>
          </ThemedView>
        )}

        <FormError message={formError} />

        <PrimaryButton
          title={
            amountCents !== null && preview
              ? `${submitLabel} — ${formatCents(amountCents, currency)}`
              : submitLabel
          }
          loading={pending}
          disabled={!description.trim() || amountCents === null || !payer || !preview}
          onPress={handleSave}
        />
      </ScrollView>
    </ThemedView>
  );
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress}>
      <ThemedView type={selected ? 'backgroundSelected' : 'backgroundElement'} style={styles.chip}>
        <ThemedText type="small" themeColor={selected ? 'text' : 'textSecondary'}>
          {label}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  form: {
    flexGrow: 1,
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.three,
    alignSelf: 'center',
    width: '100%',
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
  memberList: {
    gap: Spacing.two,
  },
  splitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  inputRowLabel: {
    flex: 1,
  },
  inputRowField: {
    flexBasis: 120,
    flexGrow: 0,
    alignSelf: 'auto',
  },
  remaining: {
    textAlign: 'right',
  },
});
