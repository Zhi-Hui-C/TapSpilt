import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FormError, PrimaryButton, TextButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { formatCents, parseAmountToCents } from '@/lib/money';
import {
  useCreateExpense,
  useCreateItemizedBill,
  useExpense,
  useUpdateExpense,
} from '@/lib/queries/expenses';
import { useGroup, useGroups } from '@/lib/queries/groups';
import { useMyProfile } from '@/lib/queries/profile';
import { pickAndScanReceipt, type ScannedReceipt } from '@/lib/receipt';
import { knownPeople, type Person } from '@/lib/quick-group';
import { splitEqually } from '@/lib/split';
import { splitByItems } from '@/lib/split-items';

const CURRENCY = 'USD';
const STEPS = 4;

type ItemRow = { id: string; description: string; amountText: string };

export default function ItemizedBillScreen() {
  const { groupId, expenseId } = useLocalSearchParams<{ groupId?: string; expenseId?: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { session } = useSession();
  const { data: profile } = useMyProfile();
  const { data: groups } = useGroups();
  const { data: group } = useGroup(groupId);
  const { data: expense } = useExpense(expenseId);
  const createBill = useCreateItemizedBill();
  const createInGroup = useCreateExpense(groupId ?? '');
  const updateExpense = useUpdateExpense(groupId ?? '', expenseId ?? '');
  const editing = !!expenseId;
  const groupMode = !!groupId && !!group;

  const [step, setStep] = useState(1);
  const [description, setDescription] = useState('');
  const nextId = useRef(1);
  const [items, setItems] = useState<ItemRow[]>([{ id: 'i0', description: '', amountText: '' }]);
  const [taxText, setTaxText] = useState('');
  const [tipText, setTipText] = useState('');
  const [selected, setSelected] = useState<Map<string, Person>>(new Map());
  const [newName, setNewName] = useState('');
  const [assignments, setAssignments] = useState<Record<string, string[]>>({});
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [paidByKey, setPaidByKey] = useState('me');
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [seeded, setSeeded] = useState(false);

  // Edit mode: prefill items + tax/tip from the stored receipt so people can
  // (re)assign who had what, then save back onto the same expense.
  useEffect(() => {
    if (!editing || seeded || !expense) return;
    const receipt = expense.receipt as unknown as ScannedReceipt | null;
    if (!receipt) return;
    setDescription(expense.description);
    setPaidByKey(expense.paid_by);
    const rows = (receipt.line_items ?? []).map((li, i) => ({
      id: `s${i}`,
      description: li.description,
      amountText: (li.amount_cents / 100).toFixed(2),
    }));
    setItems(rows.length ? rows : [{ id: 'i0', description: '', amountText: '' }]);
    setTaxText(receipt.tax_cents ? (receipt.tax_cents / 100).toFixed(2) : '');
    setTipText(receipt.tip_cents ? (receipt.tip_cents / 100).toFixed(2) : '');
    setSeeded(true);
  }, [editing, seeded, expense]);

  const suggestions = useMemo(
    () => (groups && session ? knownPeople(groups, session.user.id) : []),
    [groups, session]
  );
  const myName = profile?.display_name ?? 'You';
  const others = [...selected.values()];
  const myUserId = session?.user.id;
  const selfKey = groupMode
    ? (group!.members.find((m) => m.linked_user_id === myUserId)?.id ?? 'me')
    : 'me';
  // In a group we split across its members; otherwise across me + picked people.
  const participants = groupMode
    ? group!.members.map((m) => ({
        key: m.id,
        name: m.linked_user_id === myUserId ? 'You' : m.display_name,
        avatarName: m.display_name,
      }))
    : [
        { key: 'me', name: 'You', avatarName: myName },
        ...others.map((p) => ({ key: p.key, name: p.name, avatarName: p.name })),
      ];
  const effectivePaidByKey = participants.some((p) => p.key === paidByKey) ? paidByKey : selfKey;
  const totalSteps = groupMode ? STEPS - 1 : STEPS;
  const displayStep = groupMode && step > 2 ? step - 1 : step;

  const validItems = items
    .map((i) => ({ id: i.id, description: i.description, amountCents: parseAmountToCents(i.amountText) }))
    .filter((i): i is { id: string; description: string; amountCents: number } => i.amountCents !== null && i.amountCents > 0);
  const taxCents = parseAmountToCents(taxText) ?? 0;
  const tipCents = parseAmountToCents(tipText) ?? 0;
  const itemsTotal = validItems.reduce((s, i) => s + i.amountCents, 0);
  const total = itemsTotal + taxCents + tipCents;

  // Live per-person subtotals (pre tax/tip) from current assignments.
  const subtotalByKey: Record<string, number> = {};
  for (const it of validItems) {
    const keys = assignments[it.id] ?? [];
    if (keys.length === 0) continue;
    for (const s of splitEqually(it.amountCents, keys)) {
      subtotalByKey[s.memberId] = (subtotalByKey[s.memberId] ?? 0) + s.amountCents;
    }
  }

  const reviewSplits =
    step === 4
      ? safeSplit(
          validItems.map((i) => ({ amountCents: i.amountCents, memberIds: assignments[i.id] ?? [] })),
          taxCents,
          tipCents
        )
      : [];
  const nameForKey = (key: string) => participants.find((p) => p.key === key)?.name ?? key;

  function updateItem(id: string, field: 'description' | 'amountText', val: string) {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, [field]: val } : i)));
  }
  function addItem() {
    setItems((prev) => [...prev, { id: `i${nextId.current++}`, description: '', amountText: '' }]);
  }
  function removeItem(id: string) {
    setItems((prev) => prev.filter((i) => i.id !== id));
  }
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
  }

  async function handleScan(source: 'camera' | 'library') {
    setScanError(null);
    setScanNote(null);
    setScanning(true);
    try {
      const receipt = await pickAndScanReceipt(source);
      if (!receipt) return; // cancelled
      setDescription(receipt.merchant || 'Receipt');
      const scanned = (receipt.line_items ?? []).map((li, i) => ({
        id: `s${i}`,
        description: li.description,
        amountText: (li.amount_cents / 100).toFixed(2),
      }));
      setItems(scanned.length ? scanned : [{ id: 'i0', description: '', amountText: '' }]);
      setTaxText(receipt.tax_cents ? (receipt.tax_cents / 100).toFixed(2) : '');
      setTipText(receipt.tip_cents ? (receipt.tip_cents / 100).toFixed(2) : '');
      setAssignments({}); // items changed — clear stale assignments
      setScanNote(
        `Scanned ${receipt.merchant || 'receipt'} · ${receipt.line_items.length} item${
          receipt.line_items.length === 1 ? '' : 's'
        }. Check them before continuing.`
      );
    } catch (e) {
      setScanError(e instanceof Error ? e.message : 'Could not scan the receipt');
    } finally {
      setScanning(false);
    }
  }
  function toggleAssign(itemId: string, key: string) {
    setAssignments((prev) => {
      const cur = new Set(prev[itemId] ?? []);
      if (cur.has(key)) cur.delete(key);
      else cur.add(key);
      return { ...prev, [itemId]: [...cur] };
    });
  }

  function goNext() {
    setError(null);
    if (step === 1) {
      if (validItems.length === 0) return setError('Add at least one item with a price');
      if (groupMode) {
        // No people step in a group — its members are the split.
        setSelectedItemId((cur) => cur ?? validItems[0]?.id ?? null);
        setStep(3);
        } else {
        setStep(2);
      }
    } else if (step === 2) {
      if (others.length === 0) return setError('Add at least one person to split with');
      setSelectedItemId((cur) => cur ?? validItems[0]?.id ?? null);
      setStep(3);
    } else if (step === 3) {
      const unassigned = validItems.some((i) => (assignments[i.id]?.length ?? 0) === 0);
      if (unassigned) return setError('Assign every item to at least one person');
      setStep(4);
    }
  }
  function goBack() {
    setError(null);
    if (step > 1) {
      setStep(groupMode && step === 3 ? 1 : step - 1);
    } else if (router.canGoBack()) {
      router.back();
    } else {
      // opened directly (e.g. via URL) with no history to pop
      router.replace('/');
    }
  }

  async function handleSave() {
    setError(null);
    try {
      if (editing) {
        // Re-assigning an existing scanned bill: overwrite its splits in place.
        await updateExpense.mutateAsync({
          description: description.trim() || 'Receipt',
          amountCents: total,
          currency: group!.default_currency,
          paidByMemberId: effectivePaidByKey,
          splits: reviewSplits,
        });
        router.replace(`/group/${groupId}`);
        return;
      }
      if (groupMode) {
        // Items are already split into per-member shares (keys = member ids) —
        // save straight into this group like any other expense.
        await createInGroup.mutateAsync({
          description: description.trim() || 'Receipt',
          amountCents: total,
          currency: group!.default_currency,
          paidByMemberId: effectivePaidByKey,
          splits: reviewSplits,
          receipt: null,
        });
        router.replace(`/group/${groupId}`);
        return;
      }
      const res = await createBill.mutateAsync({
        people: others,
        description: description.trim() || 'Receipt',
        currency: CURRENCY,
        paidByKey,
        taxCents,
        tipCents,
        items: validItems.map((i) => ({
          amountCents: i.amountCents,
          memberKeys: assignments[i.id] ?? [],
        })),
      });
      router.replace(`/group/${res.groupId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the bill');
    }
  }

  if ((groupId && !group) || (editing && !expense)) {
    return (
      <ThemedView style={styles.loadingScreen}>
        <ActivityIndicator color={theme.accent} />
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: 'Split by item' }} />
      <SafeAreaView style={styles.frame} edges={['bottom']}>
        <View style={[styles.progressTrack, { backgroundColor: theme.backgroundSelected }]}>
          <View
            style={[
              styles.progressFill,
              { backgroundColor: theme.accent, width: `${(displayStep / totalSteps) * 100}%` },
            ]}
          />
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled">
          {step === 1 && (
            <>
              <ThemedText type="subtitle">Add the items</ThemedText>
              <ThemedText themeColor="textSecondary">Scan a receipt, or type them in.</ThemedText>

              <Card style={styles.scanCard}>
                <ThemedText type="smallBold">📷 Scan a receipt</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Let AI read the items, tax and tip from a photo.
                </ThemedText>
                <View style={styles.scanButtons}>
                  <Pressable
                    onPress={() => handleScan('camera')}
                    disabled={scanning}
                    style={[styles.scanButton, { borderColor: theme.border }]}>
                    <ThemedText type="small">Take photo</ThemedText>
                  </Pressable>
                  <Pressable
                    onPress={() => handleScan('library')}
                    disabled={scanning}
                    style={[styles.scanButton, { borderColor: theme.border }]}>
                    <ThemedText type="small">Choose photo</ThemedText>
                  </Pressable>
                  {scanning && <ActivityIndicator color={theme.accent} />}
                </View>
                {scanNote && (
                  <ThemedText type="small" themeColor="textSecondary">
                    {scanNote}
                  </ThemedText>
                )}
                <FormError message={scanError} />
              </Card>

              <ThemedTextInput
                placeholder="Bill name (e.g. Maki)"
                value={description}
                onChangeText={setDescription}
              />
              {items.map((it, idx) => (
                <View key={it.id} style={styles.itemRow}>
                  <ThemedTextInput
                    placeholder={`Item ${idx + 1}`}
                    value={it.description}
                    onChangeText={(t) => updateItem(it.id, 'description', t)}
                    style={styles.itemDesc}
                  />
                  <ThemedTextInput
                    placeholder="0.00"
                    value={it.amountText}
                    onChangeText={(t) => updateItem(it.id, 'amountText', t)}
                    keyboardType="decimal-pad"
                    inputMode="decimal"
                    style={styles.itemAmount}
                  />
                  {items.length > 1 && (
                    <Pressable onPress={() => removeItem(it.id)} hitSlop={8}>
                      <ThemedText themeColor="textSecondary">✕</ThemedText>
                    </Pressable>
                  )}
                </View>
              ))}
              <TextButton title="+ Add item" onPress={addItem} />

              <View style={styles.taxRow}>
                <ThemedTextInput
                  placeholder="Tax"
                  value={taxText}
                  onChangeText={setTaxText}
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                  style={styles.taxInput}
                />
                <ThemedTextInput
                  placeholder="Tip"
                  value={tipText}
                  onChangeText={setTipText}
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                  style={styles.taxInput}
                />
              </View>
              <View style={styles.totalRow}>
                <ThemedText type="smallBold" themeColor="textSecondary">
                  TOTAL
                </ThemedText>
                <ThemedText type="subtitle">{formatCents(total, CURRENCY)}</ThemedText>
              </View>
            </>
          )}

          {step === 2 && (
            <>
              <ThemedText type="subtitle">Who&apos;s splitting?</ThemedText>
              <ThemedText themeColor="textSecondary">
                You&apos;re already in — tap everyone else who was there.
              </ThemedText>
              <View style={styles.peopleWrap}>
                <PersonAvatar label="You" avatarName={myName} selected locked />
                {suggestions.map((p) => (
                  <PersonAvatar
                    key={p.key}
                    label={p.name}
                    avatarName={p.name}
                    selected={selected.has(p.key)}
                    onPress={() => togglePerson(p)}
                  />
                ))}
                {others
                  .filter((p) => !suggestions.some((s) => s.key === p.key))
                  .map((p) => (
                    <PersonAvatar
                      key={p.key}
                      label={p.name}
                      avatarName={p.name}
                      selected
                      onPress={() => togglePerson(p)}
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
                <PrimaryButton title="Add" disabled={!newName.trim()} onPress={addByName} style={styles.addBtn} />
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                No sign-up needed for friends.
              </ThemedText>
            </>
          )}

          {step === 3 && (
            <>
              <ThemedText type="subtitle">Tap who had it</ThemedText>
              <ThemedText themeColor="textSecondary">
                Pick an item, then tap the people who shared it.
              </ThemedText>
              {validItems.map((it) => {
                const on = selectedItemId === it.id;
                const assignees = assignments[it.id] ?? [];
                return (
                  <Card
                    key={it.id}
                    onPress={() => setSelectedItemId(it.id)}
                    style={StyleSheet.flatten([styles.assignRow, on && { borderColor: theme.accent }])}>
                    <View style={styles.assignInner}>
                      <View style={styles.assignInfo}>
                        <ThemedText numberOfLines={1}>{it.description || 'Item'}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {formatCents(it.amountCents, CURRENCY)}
                        </ThemedText>
                      </View>
                      <View style={styles.assignAvatars}>
                        {assignees.map((k) => (
                          <Avatar key={k} name={nameForKey(k)} size={22} />
                        ))}
                      </View>
                    </View>
                  </Card>
                );
              })}

              <ThemedText type="small" themeColor="textSecondary" style={styles.assignHint}>
                Tap a person to assign the selected item
              </ThemedText>
              <View style={styles.assignPeople}>
                {participants.map((p) => (
                  <Pressable
                    key={p.key}
                    onPress={() => selectedItemId && toggleAssign(selectedItemId, p.key)}
                    disabled={!selectedItemId}
                    style={styles.assignPerson}>
                    <Avatar name={p.avatarName} size={44} />
                    <ThemedText type="small" numberOfLines={1}>
                      {p.name}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {formatCents(subtotalByKey[p.key] ?? 0, CURRENCY)}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {step === 4 && (
            <>
              <ThemedText type="subtitle" style={styles.reviewTotal}>
                {formatCents(total, CURRENCY)}
              </ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.reviewNote}>
                Tax and tip split by how much each person ordered.
              </ThemedText>

              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
                PAID BY
              </ThemedText>
              <View style={styles.peopleWrap}>
                {participants.map((p) => (
                  <Pressable key={p.key} onPress={() => setPaidByKey(p.key)}>
                    <View
                      style={[
                        styles.payChip,
                        {
                          borderColor: effectivePaidByKey === p.key ? theme.accent : theme.border,
                          backgroundColor:
                            effectivePaidByKey === p.key
                              ? theme.backgroundSelected
                              : theme.backgroundElement,
                        },
                      ]}>
                      <ThemedText
                        type="small"
                        themeColor={effectivePaidByKey === p.key ? 'text' : 'textSecondary'}>
                        {p.name}
                      </ThemedText>
                    </View>
                  </Pressable>
                ))}
              </View>

              <View style={styles.reviewList}>
                {reviewSplits.map((s) => (
                  <Card key={s.memberId} style={styles.reviewRow}>
                    <View style={styles.reviewInner}>
                      <Avatar name={nameForKey(s.memberId)} size={40} />
                      <ThemedText style={styles.reviewName} numberOfLines={1}>
                        {nameForKey(s.memberId)}
                      </ThemedText>
                      <ThemedText type="smallBold">{formatCents(s.amountCents, CURRENCY)}</ThemedText>
                    </View>
                  </Card>
                ))}
              </View>
            </>
          )}

          <FormError message={error} />
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: theme.border }]}>
          <TextButton title={step === 1 ? 'Cancel' : 'Back'} tone="muted" onPress={goBack} />
          {step < STEPS ? (
            <PrimaryButton title="Continue" onPress={goNext} style={styles.footerBtn} />
          ) : (
            <PrimaryButton
              title={`Save — ${formatCents(total, CURRENCY)}`}
              loading={
                editing
                  ? updateExpense.isPending || updateExpense.isSuccess
                  : groupMode
                    ? createInGroup.isPending || createInGroup.isSuccess
                    : createBill.isPending || createBill.isSuccess
              }
              onPress={handleSave}
              style={styles.footerBtn}
            />
          )}
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

function safeSplit(
  items: { amountCents: number; memberIds: string[] }[],
  taxCents: number,
  tipCents: number
) {
  try {
    return splitByItems(items, taxCents, tipCents);
  } catch {
    return [];
  }
}

function PersonAvatar({
  label,
  avatarName,
  selected,
  onPress,
  locked,
}: {
  label: string;
  avatarName: string;
  selected: boolean;
  onPress?: () => void;
  locked?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={locked ? undefined : onPress} disabled={locked} style={styles.personAvatar}>
      <View style={[styles.personRing, selected && { borderColor: theme.accent }]}>
        <Avatar name={avatarName} size={52} />
      </View>
      <ThemedText type="small" numberOfLines={1}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  loadingScreen: {
    flex: 1,
    justifyContent: 'center',
  },
  frame: {
    flex: 1,
    maxWidth: MaxContentWidth,
    width: '100%',
  },
  scroll: {
    flex: 1,
  },
  progressTrack: {
    height: 3,
    borderRadius: 3,
    marginHorizontal: Spacing.four,
    marginTop: Spacing.two,
    overflow: 'hidden',
  },
  progressFill: {
    height: 3,
    borderRadius: 3,
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.three,
  },
  scanCard: {
    gap: Spacing.two,
  },
  scanButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
    paddingTop: Spacing.one,
  },
  scanButton: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  itemDesc: {
    flex: 1,
    minWidth: 0, // let it shrink so the amount box never gets pushed off-screen
    alignSelf: 'auto',
  },
  itemAmount: {
    width: 96,
    flexGrow: 0,
    flexShrink: 0,
    alignSelf: 'auto',
    textAlign: 'left',
    paddingHorizontal: Spacing.two,
  },
  taxRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  taxInput: {
    flex: 1,
    alignSelf: 'auto',
    textAlign: 'left',
    paddingHorizontal: Spacing.two,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: Spacing.two,
  },
  peopleWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.four,
    rowGap: Spacing.three,
  },
  personAvatar: {
    alignItems: 'center',
    gap: Spacing.one,
    width: 64,
  },
  personRing: {
    borderRadius: Radius.avatar,
    borderWidth: 2,
    borderColor: 'transparent',
    padding: 2,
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
  label: {
    letterSpacing: 1,
  },
  assignRow: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  assignInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  assignInfo: {
    flex: 1,
    gap: Spacing.half,
  },
  assignAvatars: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
  assignHint: {
    textAlign: 'center',
    paddingTop: Spacing.two,
  },
  assignPeople: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: Spacing.four,
  },
  assignPerson: {
    alignItems: 'center',
    gap: Spacing.half,
    width: 64,
  },
  reviewTotal: {
    textAlign: 'center',
    paddingTop: Spacing.two,
  },
  reviewNote: {
    textAlign: 'center',
  },
  reviewList: {
    gap: Spacing.two,
  },
  reviewRow: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  reviewInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  reviewName: {
    flex: 1,
  },
  payChip: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerBtn: {
    flex: 1,
    alignSelf: 'auto',
  },
});
