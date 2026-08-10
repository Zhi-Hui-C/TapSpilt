import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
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
  const theme = useTheme();
  const [description, setDescription] = useState(initial?.description ?? '');
  const [amountText, setAmountText] = useState(initial?.amountText ?? '');
  const [paidBy, setPaidBy] = useState<string | null>(initial?.paidBy ?? null);
  const [mode, setMode] = useState<Mode>(initial?.exactAmounts ? 'exact' : 'equal');
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [exactText, setExactText] = useState<Record<string, string>>(initial?.exactAmounts ?? {});
  const [percentText, setPercentText] = useState<Record<string, string>>({});
  const [showOptions, setShowOptions] = useState(!!initial?.exactAmounts);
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

  const payerMember = members.find((m) => m.id === payer);
  const paidByLabel = payerMember?.isSelf
    ? 'You paid'
    : `${payerMember?.display_name ?? 'Someone'} paid`;
  const includedCount = members.filter((m) => !excluded.has(m.id)).length;
  const modeLabel =
    mode === 'equal'
      ? `split evenly${includedCount < members.length ? ` (${includedCount})` : ''}`
      : mode === 'exact'
        ? 'exact amounts'
        : 'percentages';
  const currencyPrefix = currency === 'USD' ? '$' : `${currency} `;

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        {topSlot}

        <View style={styles.amountRow}>
          <Text style={[styles.currency, { color: theme.textSecondary }]}>{currencyPrefix}</Text>
          <TextInput
            value={amountText}
            onChangeText={setAmountText}
            placeholder="0.00"
            placeholderTextColor={theme.textSecondary}
            keyboardType="decimal-pad"
            inputMode="decimal"
            autoFocus={!initial}
            style={[styles.amountInput, { color: theme.text }]}
          />
        </View>

        <ThemedTextInput
          placeholder="What's it for? (e.g. Dinner at Luigi's)"
          value={description}
          onChangeText={setDescription}
        />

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
              {members.map((m) => (
                <Pressable key={m.id} onPress={() => setPaidBy(m.id)}>
                  <View
                    style={[
                      styles.memberChip,
                      {
                        borderColor: payer === m.id ? theme.accent : theme.border,
                        backgroundColor:
                          payer === m.id ? theme.backgroundSelected : theme.backgroundElement,
                      },
                    ]}>
                    <Avatar name={m.display_name} size={22} />
                    <ThemedText type="small">{m.isSelf ? 'You' : m.display_name}</ThemedText>
                  </View>
                </Pressable>
              ))}
            </View>

            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
              SPLIT
            </ThemedText>
            <View style={styles.chips}>
              <ModeChip label="Evenly" active={mode === 'equal'} onPress={() => setMode('equal')} />
              <ModeChip
                label="Exact amounts"
                active={mode === 'exact'}
                onPress={() => setMode('exact')}
              />
              <ModeChip
                label="Percentages"
                active={mode === 'percent'}
                onPress={() => setMode('percent')}
              />
            </View>

            {mode === 'equal' && (
              <View style={styles.memberList}>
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
                      <View style={styles.splitRow}>
                        <View
                          style={[
                            styles.check,
                            {
                              borderColor: included ? theme.accent : theme.border,
                              backgroundColor: included ? theme.accent : 'transparent',
                            },
                          ]}>
                          {included && <Text style={styles.checkMark}>✓</Text>}
                        </View>
                        <Avatar name={m.display_name} size={28} />
                        <ThemedText
                          style={styles.splitName}
                          themeColor={included ? 'text' : 'textSecondary'}
                          numberOfLines={1}>
                          {m.display_name}
                        </ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {included && share !== undefined ? formatCents(share, currency) : ''}
                        </ThemedText>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {mode === 'exact' && (
              <View style={styles.memberList}>
                {members.map((m) => (
                  <View key={m.id} style={styles.inputRow}>
                    <Avatar name={m.display_name} size={28} />
                    <ThemedText style={styles.inputRowLabel} numberOfLines={1}>
                      {m.display_name}
                    </ThemedText>
                    <ThemedTextInput
                      placeholder="0.00"
                      value={exactText[m.id] ?? ''}
                      onChangeText={(t) => setExactText({ ...exactText, [m.id]: t })}
                      keyboardType="decimal-pad"
                      inputMode="decimal"
                      style={styles.inputRowField}
                    />
                  </View>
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
              </View>
            )}

            {mode === 'percent' && (
              <View style={styles.memberList}>
                {members.map((m) => (
                  <View key={m.id} style={styles.inputRow}>
                    <Avatar name={m.display_name} size={28} />
                    <ThemedText style={styles.inputRowLabel} numberOfLines={1}>
                      {m.display_name}
                    </ThemedText>
                    <ThemedTextInput
                      placeholder="0%"
                      value={percentText[m.id] ?? ''}
                      onChangeText={(t) => setPercentText({ ...percentText, [m.id]: t })}
                      keyboardType="decimal-pad"
                      inputMode="decimal"
                      style={styles.inputRowField}
                    />
                  </View>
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
              </View>
            )}
          </View>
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

function ModeChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress}>
      <View
        style={[
          styles.modeChip,
          {
            borderColor: active ? theme.accent : theme.border,
            backgroundColor: active ? theme.backgroundSelected : theme.backgroundElement,
          },
        ]}>
        <ThemedText type="small" themeColor={active ? 'text' : 'textSecondary'}>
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
  form: {
    flexGrow: 1,
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.three,
    alignSelf: 'center',
    width: '100%',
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
  label: {
    letterSpacing: 1,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  memberChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  modeChip: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  memberList: {
    gap: Spacing.two,
    paddingTop: Spacing.one,
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.one,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: {
    color: '#ffffff',
    fontSize: 12,
    lineHeight: 14,
    fontWeight: '700',
  },
  splitName: {
    flex: 1,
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
    flexBasis: 110,
    flexGrow: 0,
    alignSelf: 'auto',
    textAlign: 'right',
  },
  remaining: {
    textAlign: 'right',
  },
});
