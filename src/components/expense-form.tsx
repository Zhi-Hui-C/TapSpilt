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

/**
 * A row in the split. `key` is whatever the caller uses to identify a person:
 * a member id inside a real group, or 'me'/a person-key for a quick bill that
 * hasn't been turned into a group yet. The form never interprets it — it just
 * hands the same keys back on submit.
 */
export type ExpenseParticipant = {
  key: string;
  displayName: string;
  isSelf: boolean;
};

export type ExpenseFormValues = {
  description: string;
  amountCents: number;
  /** participant key of the payer */
  paidByKey: string;
  /** splits keyed by participant key (Split.memberId holds the key) */
  splits: Split[];
};

export type ExpenseFormInitial = {
  description: string;
  amountText: string;
  /** participant key of the payer */
  paidBy: string;
  /** participant key → amount text; when present the form opens in "exact" mode */
  exactAmounts?: Record<string, string>;
};

/** Present only in quick (group-less) mode: lets the user build the split set. */
export type ExpensePeoplePicker = {
  /** known people not yet in the split */
  suggestions: { key: string; displayName: string }[];
  /** add or remove a suggested/added person */
  onToggle: (key: string) => void;
  /** add a brand-new person by name */
  onAddByName: (name: string) => void;
};

type Props = {
  participants: ExpenseParticipant[];
  currency: string;
  initial?: ExpenseFormInitial;
  submitLabel: string;
  pending: boolean;
  onSubmit: (values: ExpenseFormValues) => Promise<void>;
  /** Optional content rendered above the form fields (e.g. a receipt scanner). */
  topSlot?: ReactNode;
  /** Optional content rendered below the submit button (e.g. a "split by item" link). */
  footerSlot?: ReactNode;
  /** When present, renders a "Split with" people picker (quick, group-less mode). */
  peoplePicker?: ExpensePeoplePicker;
  /** Hide the paid-by / split-mode options (e.g. a solo bill you'll split later). */
  hideOptions?: boolean;
};

export function ExpenseForm({
  participants,
  currency,
  initial,
  submitLabel,
  pending,
  onSubmit,
  topSlot,
  footerSlot,
  peoplePicker,
  hideOptions,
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
  const [newName, setNewName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const selfKey = participants.find((p) => p.isSelf)?.key ?? null;
  // Keep the payer valid even if they get removed from the split.
  const payer = paidBy && participants.some((p) => p.key === paidBy) ? paidBy : selfKey;
  const amountCents = parseAmountToCents(amountText);

  /** Build splits from current form state; throws with a friendly message. */
  function buildSplits(): Split[] {
    if (amountCents === null) throw new Error('Enter a valid amount, like 12.50');
    if (mode === 'equal') {
      const included = participants.filter((p) => !excluded.has(p.key)).map((p) => p.key);
      return splitEqually(amountCents, included);
    }
    if (mode === 'percent') {
      const entries = participants
        .map((p) => ({ memberId: p.key, percent: parseFloat(percentText[p.key] || '0') || 0 }))
        .filter((e) => e.percent > 0);
      return splitByPercent(amountCents, entries);
    }
    const entries = participants
      .map((p) => ({ memberId: p.key, amountCents: parseAmountToCents(exactText[p.key] || '0') }))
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
  }, [participants, amountCents, mode, excluded, exactText, percentText]);

  async function handleSave() {
    setFormError(null);
    try {
      if (!description.trim()) throw new Error('Enter a description');
      if (!payer) throw new Error('Choose who paid');
      const splits = buildSplits();
      await onSubmit({
        description: description.trim(),
        amountCents: amountCents!,
        paidByKey: payer,
        splits,
      });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Something went wrong');
    }
  }

  function submitNewName() {
    const name = newName.trim();
    if (!name) return;
    peoplePicker?.onAddByName(name);
    setNewName('');
  }

  const payerParticipant = participants.find((p) => p.key === payer);
  const paidByLabel = payerParticipant?.isSelf
    ? 'You paid'
    : `${payerParticipant?.displayName ?? 'Someone'} paid`;
  const includedCount = participants.filter((p) => !excluded.has(p.key)).length;
  const modeLabel =
    mode === 'equal'
      ? `split evenly${includedCount < participants.length ? ` (${includedCount})` : ''}`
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

        {peoplePicker && (
          <>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
              SPLIT WITH
            </ThemedText>
            <View style={styles.chips}>
              {participants.map((p) => (
                <PersonChip
                  key={p.key}
                  label={p.isSelf ? 'You' : p.displayName}
                  avatarName={p.displayName}
                  selected
                  locked={p.isSelf}
                  removable={!p.isSelf}
                  onPress={() => peoplePicker.onToggle(p.key)}
                />
              ))}
              {peoplePicker.suggestions.map((s) => (
                <PersonChip
                  key={s.key}
                  label={s.displayName}
                  avatarName={s.displayName}
                  selected={false}
                  onPress={() => peoplePicker.onToggle(s.key)}
                />
              ))}
            </View>
            <View style={styles.addRow}>
              <ThemedTextInput
                placeholder="Add someone by name"
                value={newName}
                onChangeText={setNewName}
                onSubmitEditing={submitNewName}
                returnKeyType="done"
                style={styles.addInput}
              />
              <PrimaryButton
                title="Add"
                disabled={!newName.trim()}
                onPress={submitNewName}
                style={styles.addBtn}
              />
            </View>
          </>
        )}

        {!hideOptions && (
          <>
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
                <Pressable key={p.key} onPress={() => setPaidBy(p.key)}>
                  <View
                    style={[
                      styles.memberChip,
                      {
                        borderColor: payer === p.key ? theme.accent : theme.border,
                        backgroundColor:
                          payer === p.key ? theme.backgroundSelected : theme.backgroundElement,
                      },
                    ]}>
                    <Avatar name={p.displayName} size={22} />
                    <ThemedText type="small">{p.isSelf ? 'You' : p.displayName}</ThemedText>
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
                {participants.map((p) => {
                  const included = !excluded.has(p.key);
                  const share = preview?.find((s) => s.memberId === p.key)?.amountCents;
                  return (
                    <Pressable
                      key={p.key}
                      onPress={() => {
                        const next = new Set(excluded);
                        if (included) next.add(p.key);
                        else next.delete(p.key);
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
                        <Avatar name={p.displayName} size={28} />
                        <ThemedText
                          style={styles.splitName}
                          themeColor={included ? 'text' : 'textSecondary'}
                          numberOfLines={1}>
                          {p.displayName}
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
                {participants.map((p) => (
                  <View key={p.key} style={styles.inputRow}>
                    <Avatar name={p.displayName} size={28} />
                    <ThemedText style={styles.inputRowLabel} numberOfLines={1}>
                      {p.displayName}
                    </ThemedText>
                    <ThemedTextInput
                      placeholder="0.00"
                      value={exactText[p.key] ?? ''}
                      onChangeText={(t) => setExactText({ ...exactText, [p.key]: t })}
                      keyboardType="decimal-pad"
                      inputMode="decimal"
                      style={styles.inputRowField}
                    />
                  </View>
                ))}
                {amountCents !== null && (
                  <ThemedText type="small" themeColor="textSecondary" style={styles.remaining}>
                    {(() => {
                      const entered = participants.reduce(
                        (sum, p) => sum + (parseAmountToCents(exactText[p.key] || '0') ?? 0),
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
                {participants.map((p) => (
                  <View key={p.key} style={styles.inputRow}>
                    <Avatar name={p.displayName} size={28} />
                    <ThemedText style={styles.inputRowLabel} numberOfLines={1}>
                      {p.displayName}
                    </ThemedText>
                    <ThemedTextInput
                      placeholder="0%"
                      value={percentText[p.key] ?? ''}
                      onChangeText={(t) => setPercentText({ ...percentText, [p.key]: t })}
                      keyboardType="decimal-pad"
                      inputMode="decimal"
                      style={styles.inputRowField}
                    />
                  </View>
                ))}
                <ThemedText type="small" themeColor="textSecondary" style={styles.remaining}>
                  {(() => {
                    const total = participants.reduce(
                      (sum, p) => sum + (parseFloat(percentText[p.key] || '0') || 0),
                      0
                    );
                    return total === 100 ? '✓ adds up to 100%' : `${total}% of 100%`;
                  })()}
                </ThemedText>
              </View>
            )}
          </View>
            )}
          </>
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

        {footerSlot}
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
