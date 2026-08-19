import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FormError, PrimaryButton, TextButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { Money } from '@/components/ui/money';
import { Segmented } from '@/components/ui/segmented';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { formatCents, parseAmountToCents } from '@/lib/money';
import {
  useCreateExpense,
  useCreateSplitBill,
  useExpense,
  useUpdateExpense,
} from '@/lib/queries/expenses';
import { useGroup, useGroups } from '@/lib/queries/groups';
import { useMyProfile } from '@/lib/queries/profile';
import { pickAndScanReceipt, takeScannedReceipt, type ScannedReceipt } from '@/lib/receipt';
import { knownPeople, type Person } from '@/lib/quick-group';
import { splitEqually, splitExact } from '@/lib/split';
import { splitByItems } from '@/lib/split-items';

const CURRENCY = 'USD';
const STEPS = 4;

type ItemRow = { id: string; description: string; amountText: string };

/** How the bill's total is divided among the people splitting it. */
type SplitMode = 'evenly' | 'exact' | 'byItem';

const SPLIT_MODES = [
  { value: 'evenly', label: 'Evenly' },
  { value: 'exact', label: 'Exact' },
  { value: 'byItem', label: 'By item' },
] as const;

/** Receipt line items → editable rows; always leaves at least one blank row. */
function itemsFromReceipt(receipt: ScannedReceipt | null): ItemRow[] {
  const rows = (receipt?.line_items ?? []).map((li, i) => ({
    id: `s${i}`,
    description: li.description,
    amountText: (li.amount_cents / 100).toFixed(2),
  }));
  return rows.length ? rows : [{ id: 'i0', description: '', amountText: '' }];
}

function centsToText(cents: number | undefined | null): string {
  return cents ? (cents / 100).toFixed(2) : '';
}

function scanNoteFor(receipt: ScannedReceipt | null): string | null {
  if (!receipt) return null;
  const count = receipt.line_items?.length ?? 0;
  return `Scanned ${receipt.merchant || 'receipt'} · ${count} item${
    count === 1 ? '' : 's'
  }. Check them before continuing.`;
}

export default function ItemizedBillScreen() {
  const { groupId, expenseId } = useLocalSearchParams<{ groupId?: string; expenseId?: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { session } = useSession();
  const { data: profile } = useMyProfile();
  const { data: groups } = useGroups();
  const { data: group } = useGroup(groupId);
  const { data: expense } = useExpense(expenseId);
  const createBill = useCreateSplitBill();
  const createInGroup = useCreateExpense(groupId ?? '');
  const updateExpense = useUpdateExpense(groupId ?? '', expenseId ?? '');
  const editing = !!expenseId;
  const groupMode = !!groupId && !!group;

  /**
   * A receipt scanned on the "Add an expense" chooser is parked in a module
   * slot rather than serialised through route params — collect it as we
   * initialise, so the wizard opens already filled in. Lazy initialisers run
   * once, and `takeScannedReceipt` clears the slot, so a remount can't reapply.
   */
  const [scannedOnEntry] = useState(() => (expenseId ? null : takeScannedReceipt()));

  const [step, setStep] = useState(1);
  /**
   * Step 1 has two faces: a read-only `check` of what the scan produced, and
   * the `edit` form behind "Edit manually". Typing a bill in from scratch has
   * nothing to confirm, so that path starts in `edit`.
   */
  const [receiptMode, setReceiptMode] = useState<'check' | 'edit'>(() =>
    scannedOnEntry ? 'check' : 'edit'
  );
  /**
   * How the total gets divided. Scanning a receipt gives us items, but that
   * doesn't mean the table wants to split by them — the host picks. `evenly`
   * needs no per-person step at all, so it skips step 3.
   */
  const [splitMode, setSplitMode] = useState<SplitMode>('evenly');
  const [exactText, setExactText] = useState<Record<string, string>>({});
  const [description, setDescription] = useState(() => scannedOnEntry?.merchant || '');
  const nextId = useRef(1);
  const [items, setItems] = useState<ItemRow[]>(() => itemsFromReceipt(scannedOnEntry));
  const [taxText, setTaxText] = useState(() => centsToText(scannedOnEntry?.tax_cents));
  const [tipText, setTipText] = useState(() => centsToText(scannedOnEntry?.tip_cents));
  const [selected, setSelected] = useState<Map<string, Person>>(new Map());
  const [newName, setNewName] = useState('');
  const [assignments, setAssignments] = useState<Record<string, string[]>>({});
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [paidByKey, setPaidByKey] = useState('me');
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(() => scanNoteFor(scannedOnEntry));
  const [seeded, setSeeded] = useState(false);

  // Edit mode: prefill items + tax/tip from the stored receipt so people can
  // (re)assign who had what, then save back onto the same expense.
  useEffect(() => {
    if (!editing || seeded || !expense) return;
    const receipt = expense.receipt as unknown as ScannedReceipt | null;
    if (!receipt) return;
    setDescription(expense.description);
    setPaidByKey(expense.paid_by);
    setItems(itemsFromReceipt(receipt));
    setTaxText(centsToText(receipt.tax_cents));
    setTipText(centsToText(receipt.tip_cents));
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
  // An even split needs no per-person step — everyone pays the same share.
  const skipsDetail = splitMode === 'evenly';
  const totalSteps = (groupMode ? STEPS - 1 : STEPS) - (skipsDetail ? 1 : 0);
  const displayStep = Math.min(
    (groupMode && step > 2 ? step - 1 : step) - (skipsDetail && step === 4 ? 1 : 0),
    totalSteps
  );

  const validItems = items
    .map((i) => ({ id: i.id, description: i.description, amountCents: parseAmountToCents(i.amountText) }))
    .filter((i): i is { id: string; description: string; amountCents: number } => i.amountCents !== null && i.amountCents > 0);
  const taxCents = parseAmountToCents(taxText) ?? 0;
  const tipCents = parseAmountToCents(tipText) ?? 0;
  const itemsTotal = validItems.reduce((s, i) => s + i.amountCents, 0);
  const total = itemsTotal + taxCents + tipCents;

  /** "4 items · Aug 17" — the date only when a scan actually reported one. */
  const receiptMeta = [
    `${validItems.length} ${validItems.length === 1 ? 'item' : 'items'}`,
    scannedOnEntry?.expense_date
      ? new Date(`${scannedOnEntry.expense_date}T00:00:00`).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
        })
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  // Live per-person subtotals (pre tax/tip) from current assignments.
  const subtotalByKey: Record<string, number> = {};
  for (const it of validItems) {
    const keys = assignments[it.id] ?? [];
    if (keys.length === 0) continue;
    for (const s of splitEqually(it.amountCents, keys)) {
      subtotalByKey[s.memberId] = (subtotalByKey[s.memberId] ?? 0) + s.amountCents;
    }
  }

  /** Sum of what's been typed into the exact-amount fields. */
  const exactEnteredCents = participants.reduce(
    (sum, p) => sum + (parseAmountToCents(exactText[p.key] ?? '') ?? 0),
    0
  );
  const exactRemainingCents = total - exactEnteredCents;

  /**
   * The final per-person shares, from whichever method the host picked. Each
   * engine throws on inconsistent input (that's the point — the DB enforces
   * the same invariant), so this stays defensive and returns [] until valid.
   */
  const reviewSplits: { memberId: string; amountCents: number }[] =
    step !== 4
      ? []
      : splitMode === 'evenly'
        ? safeCall(() =>
            splitEqually(
              total,
              participants.map((p) => p.key)
            )
          )
        : splitMode === 'exact'
          ? safeCall(() =>
              splitExact(
                total,
                participants.map((p) => ({
                  memberId: p.key,
                  amountCents: parseAmountToCents(exactText[p.key] ?? '') ?? 0,
                }))
              )
            )
          : safeCall(() =>
              splitByItems(
                validItems.map((i) => ({
                  amountCents: i.amountCents,
                  memberIds: assignments[i.id] ?? [],
                })),
                taxCents,
                tipCents
              )
            );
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
      setItems(itemsFromReceipt(receipt));
      setTaxText(centsToText(receipt.tax_cents));
      setTipText(centsToText(receipt.tip_cents));
      setAssignments({}); // items changed — clear stale assignments
      setScanNote(scanNoteFor(receipt));
      setReceiptMode('check'); // a fresh scan is something to confirm, not author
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
        setStep(skipsDetail ? 4 : 3);
      } else {
        setStep(2);
      }
    } else if (step === 2) {
      if (others.length === 0) return setError('Add at least one person to split with');
      setSelectedItemId((cur) => cur ?? validItems[0]?.id ?? null);
      setStep(skipsDetail ? 4 : 3);
    } else if (step === 3) {
      if (splitMode === 'exact') {
        if (exactRemainingCents !== 0) {
          return setError(
            exactRemainingCents > 0
              ? `${formatCents(exactRemainingCents, CURRENCY)} still unassigned`
              : `${formatCents(-exactRemainingCents, CURRENCY)} over the total`
          );
        }
      } else {
        const unassigned = validItems.some((i) => (assignments[i.id]?.length ?? 0) === 0);
        if (unassigned) return setError('Assign every item to at least one person');
      }
      setStep(4);
    }
  }
  function goBack() {
    setError(null);
    // Editing a scanned receipt is a detour off the confirmation, not a step of
    // its own — backing out returns there rather than leaving the flow.
    if (step === 1 && receiptMode === 'edit' && scannedOnEntry) {
      setReceiptMode('check');
      return;
    }
    if (step > 1) {
      // Mirror whatever goNext skipped on the way in.
      const previous = skipsDetail && step === 4 ? (groupMode ? 1 : 2) : step - 1;
      setStep(groupMode && previous === 2 ? 1 : previous);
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
        // Back to the bill — for a quick split there's no trip to return to.
        router.replace(`/group/${groupId}/expense/${expenseId}`);
        return;
      }
      if (groupMode) {
        // Items are already split into per-member shares (keys = member ids) —
        // save straight into this group like any other expense.
        const created = await createInGroup.mutateAsync({
          description: description.trim() || 'Receipt',
          amountCents: total,
          currency: group!.default_currency,
          paidByMemberId: effectivePaidByKey,
          splits: reviewSplits,
          receipt: null,
        });
        // Land on the bill; the group screen redirects Home if it's hidden.
        router.replace(created ? `/group/${groupId}/expense/${created}` : `/group/${groupId}`);
        return;
      }
      // Quick split: one-off bill, so land on the bill rather than its
      // (hidden) group — the group is only how participants are stored.
      const quick = await createBill.mutateAsync({
        people: others,
        description: description.trim() || 'Receipt',
        currency: CURRENCY,
        paidByKey,
        amountCents: total,
        // Already reduced to per-person shares by the chosen method; the hook
        // just maps these keys onto the seats the group ends up with.
        splits: reviewSplits.map((s) => ({ memberKey: s.memberId, amountCents: s.amountCents })),
      });
      router.replace(`/group/${quick.groupId}/expense/${quick.expenseId}`);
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
      <Stack.Screen options={{ title: 'Split the bill' }} />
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
          {step === 1 && receiptMode === 'check' && (
            <>
              <ThemedText type="subtitle">Check the receipt</ThemedText>
              <ThemedText themeColor="textSecondary">
                We filled this in — you&apos;re still in control.
              </ThemedText>

              <View
                style={[
                  styles.receiptCard,
                  { backgroundColor: theme.backgroundSelected, borderColor: theme.border },
                ]}>
                <ThemedText style={styles.billName}>{description || 'Receipt'}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {receiptMeta}
                </ThemedText>

                <View style={[styles.hr, { backgroundColor: theme.border }]} />

                {items.map((it, idx) => (
                  <View key={it.id} style={styles.readRow}>
                    <ThemedText style={styles.readLabel} numberOfLines={1}>
                      {it.description || `Item ${idx + 1}`}
                    </ThemedText>
                    <ThemedText>
                      {formatCents(parseAmountToCents(it.amountText) ?? 0, CURRENCY)}
                    </ThemedText>
                  </View>
                ))}

                <View style={[styles.hr, { backgroundColor: theme.border }]} />

                <View style={styles.readRow}>
                  <ThemedText themeColor="textSecondary" style={styles.readLabel}>
                    Tax
                  </ThemedText>
                  <ThemedText themeColor="textSecondary">
                    {formatCents(taxCents, CURRENCY)}
                  </ThemedText>
                </View>
                <View style={styles.readRow}>
                  <ThemedText themeColor="textSecondary" style={styles.readLabel}>
                    Tip
                  </ThemedText>
                  <ThemedText themeColor="textSecondary">
                    {formatCents(tipCents, CURRENCY)}
                  </ThemedText>
                </View>

                <View style={[styles.hr, { backgroundColor: theme.border }]} />

                <View style={styles.totalRow}>
                  <ThemedText type="smallBold">Total</ThemedText>
                  <Money cents={total} currency={CURRENCY} size="total" />
                </View>
              </View>
            </>
          )}

          {step === 1 && receiptMode === 'edit' && (
            <>
              <ThemedText type="subtitle">Edit the receipt</ThemedText>
              <ThemedText themeColor="textSecondary">
                Change any name or amount, then save.
              </ThemedText>

              {validItems.length === 0 && (
                <View style={styles.scanRow}>
                  <Pressable
                    onPress={() => handleScan('camera')}
                    disabled={scanning}
                    style={[styles.scanButton, { borderColor: theme.border }]}>
                    <ThemedText type="small">📷 Take photo</ThemedText>
                  </Pressable>
                  <Pressable
                    onPress={() => handleScan('library')}
                    disabled={scanning}
                    style={[styles.scanButton, { borderColor: theme.border }]}>
                    <ThemedText type="small">🖼️ Choose photo</ThemedText>
                  </Pressable>
                  {scanning && <ActivityIndicator color={theme.accent} />}
                </View>
              )}
              {scanNote && (
                <ThemedText type="small" themeColor="textSecondary">
                  {scanNote}
                </ThemedText>
              )}
              <FormError message={scanError} />

              <View
                style={[
                  styles.receiptCard,
                  { backgroundColor: theme.backgroundSelected, borderColor: theme.border },
                ]}>
                <TextInput
                  placeholder="Bill name (e.g. Maki)"
                  placeholderTextColor={theme.textSecondary}
                  value={description}
                  onChangeText={setDescription}
                  style={[styles.billName, { color: theme.text }]}
                />
                <ThemedText type="small" themeColor="textSecondary">
                  {receiptMeta}
                </ThemedText>

                <View style={[styles.hr, { backgroundColor: theme.border }]} />

                {items.map((it, idx) => (
                  <View key={it.id} style={styles.itemRow}>
                    <ThemedTextInput
                      placeholder={`Item ${idx + 1}`}
                      value={it.description}
                      onChangeText={(t) => updateItem(it.id, 'description', t)}
                      style={styles.itemDesc}
                    />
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
                        value={it.amountText}
                        onChangeText={(t) => updateItem(it.id, 'amountText', t)}
                        keyboardType="decimal-pad"
                        inputMode="decimal"
                        style={[styles.moneyInput, { color: theme.text }]}
                      />
                    </View>
                    {items.length > 1 && (
                      <Pressable
                        onPress={() => removeItem(it.id)}
                        hitSlop={8}
                        accessibilityLabel={`Remove item ${idx + 1}`}
                        style={styles.removeButton}>
                        <ThemedText type="small" style={{ color: theme.negative }}>
                          ✕
                        </ThemedText>
                      </Pressable>
                    )}
                  </View>
                ))}

                <Pressable
                  onPress={addItem}
                  accessibilityRole="button"
                  style={[styles.addItem, { borderColor: theme.textSecondary }]}>
                  <ThemedText type="small" themeColor="textSecondary">
                    + Add item
                  </ThemedText>
                </Pressable>

                <View style={[styles.hr, { backgroundColor: theme.border }]} />

                {(
                  [
                    ['Tax', taxText, setTaxText],
                    ['Tip', tipText, setTipText],
                  ] as const
                ).map(([label, value, setValue]) => (
                  <View key={label} style={styles.taxRow}>
                    <ThemedText themeColor="textSecondary">{label}</ThemedText>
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
                        value={value}
                        onChangeText={setValue}
                        keyboardType="decimal-pad"
                        inputMode="decimal"
                        style={[styles.moneyInput, { color: theme.text }]}
                      />
                    </View>
                  </View>
                ))}

                <View style={[styles.hr, { backgroundColor: theme.border }]} />

                <View style={styles.totalRow}>
                  <ThemedText type="smallBold">Total</ThemedText>
                  <Money cents={total} currency={CURRENCY} size="total" />
                </View>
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

              <ThemedText type="smallBold" style={styles.howLabel}>
                How to split
              </ThemedText>
              <Segmented options={SPLIT_MODES} value={splitMode} onChange={setSplitMode} />
              <ThemedText type="small" themeColor="textSecondary">
                {splitMode === 'evenly'
                  ? `Everyone pays the same share of ${formatCents(total, CURRENCY)}.`
                  : splitMode === 'exact'
                    ? "Next you'll type what each person owes."
                    : "Next you'll tap who had each item."}
              </ThemedText>
            </>
          )}

          {step === 3 && splitMode === 'exact' && (
            <>
              <ThemedText type="subtitle">Who owes what</ThemedText>
              <ThemedText themeColor="textSecondary">
                Type each person&apos;s share. They have to add up to the total.
              </ThemedText>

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

              <View
                style={[
                  styles.remainder,
                  {
                    backgroundColor: theme.backgroundSelected,
                    borderColor: exactRemainingCents === 0 ? theme.positive : theme.border,
                  },
                ]}>
                <ThemedText themeColor="textSecondary">
                  {exactRemainingCents === 0
                    ? 'Adds up ✓'
                    : exactRemainingCents > 0
                      ? 'Still to assign'
                      : 'Over the total by'}
                </ThemedText>
                <ThemedText
                  type="smallBold"
                  style={{
                    color: exactRemainingCents === 0 ? theme.positive : theme.text,
                  }}>
                  {formatCents(Math.abs(exactRemainingCents), CURRENCY)}
                </ThemedText>
              </View>
            </>
          )}

          {step === 3 && splitMode === 'byItem' && (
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

        {/* The check view gets its own pair: bail out to editing, or accept. */}
        {step === 1 && receiptMode === 'check' ? (
          <View style={[styles.footer, { borderTopColor: theme.border }]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setReceiptMode('edit')}
              style={({ pressed }) => [
                styles.outlineButton,
                { borderColor: theme.border, backgroundColor: theme.backgroundElement },
                pressed && styles.pressedDim,
              ]}>
              <ThemedText style={styles.outlineLabel}>Edit manually</ThemedText>
            </Pressable>
            <PrimaryButton
              title="Looks right  ›"
              onPress={goNext}
              style={[styles.footerBtn, styles.footerBtnWide]}
            />
          </View>
        ) : (
        <View style={[styles.footer, { borderTopColor: theme.border }]}>
          <TextButton
            title={step === 1 && !scannedOnEntry ? 'Cancel' : 'Back'}
            tone="muted"
            onPress={goBack}
          />
          {step < STEPS ? (
            <PrimaryButton
              title={step === 1 && scannedOnEntry ? 'Save changes' : 'Continue'}
              onPress={() => {
                // Coming back from "Edit manually": banking the edits returns
                // to the confirmation rather than skipping past it.
                if (step === 1 && scannedOnEntry) {
                  if (validItems.length === 0) return setError('Add at least one item with a price');
                  setError(null);
                  setReceiptMode('check');
                  return;
                }
                goNext();
              }}
              style={styles.footerBtn}
            />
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
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

/**
 * Split engines throw on inconsistent input (shares that don't sum, a zero
 * total, nobody selected) — all normal mid-edit states. Swallow those and
 * render nothing rather than crash the screen; `goNext` does the real
 * validation before letting anyone reach the review.
 */
function safeCall(compute: () => { memberId: string; amountCents: number }[]) {
  try {
    return compute();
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
  scanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  scanButton: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  /** The receipt itself, held on the quieter paper tint like a slip of paper. */
  receiptCard: {
    borderRadius: Radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  billName: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '600',
    paddingVertical: Spacing.one,
  },
  hr: {
    height: StyleSheet.hairlineWidth,
    marginVertical: Spacing.one,
  },
  /** Read-only line on the confirmation view. */
  readRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  readLabel: {
    flex: 1,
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
  /** "$ 18.00" — a bordered field with the symbol pinned outside the input. */
  moneyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    width: 104,
    flexGrow: 0,
    flexShrink: 0,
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
  removeButton: {
    width: 32,
    height: 32,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FBE7E4',
  },
  addItem: {
    alignSelf: 'flex-start',
    borderRadius: Radius.item,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  taxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: Spacing.two,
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
  remainder: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    borderRadius: Radius.item,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    marginTop: Spacing.two,
  },
  outlineButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 16,
  },
  outlineLabel: {
    fontSize: 16,
    fontWeight: '600',
  },
  pressedDim: {
    opacity: 0.6,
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
  /** The accept action carries more weight than the escape hatch beside it. */
  footerBtnWide: {
    flex: 1.4,
  },
});
