import { Stack, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ExpenseForm, type ExpenseFormInitial } from '@/components/expense-form';
import { FormError, TextButton } from '@/components/form';
import { ReceiptReview } from '@/components/receipt-review';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { useCreateQuickBill } from '@/lib/queries/expenses';
import { useGroups } from '@/lib/queries/groups';
import { useMyProfile } from '@/lib/queries/profile';
import { knownPeople, type Person } from '@/lib/quick-group';
import { pickAndScanReceipt, type ScannedReceipt } from '@/lib/receipt';

const CURRENCY = 'USD';

export default function NewBillScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { session } = useSession();
  const { data: profile } = useMyProfile();
  const { data: groups } = useGroups();
  const createBill = useCreateQuickBill();

  const [selected, setSelected] = useState<Map<string, Person>>(new Map());
  const [initial, setInitial] = useState<ExpenseFormInitial | undefined>(undefined);
  const [scanned, setScanned] = useState<ScannedReceipt | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const myName = profile?.display_name ?? 'You';
  const known = useMemo(
    () => (groups && session ? knownPeople(groups, session.user.id) : []),
    [groups, session]
  );
  const others = [...selected.values()];

  // Everyone the form splits across: me + whoever's been picked.
  const participants = [
    { key: 'me', displayName: myName, isSelf: true },
    ...others.map((p) => ({ key: p.key, displayName: p.name, isSelf: false })),
  ];
  // Known people not yet added, offered as tappable suggestions.
  const suggestions = known
    .filter((p) => !selected.has(p.key))
    .map((p) => ({ key: p.key, displayName: p.name }));

  function toggle(key: string) {
    const person = known.find((p) => p.key === key) ?? selected.get(key);
    if (!person) return;
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(key)) next.delete(key);
      else next.set(key, person);
      return next;
    });
  }

  function addByName(name: string) {
    const key = name.toLowerCase();
    setSelected((prev) => new Map(prev).set(key, { key, name, userId: null }));
  }

  async function handleScan(source: 'camera' | 'library') {
    setScanError(null);
    setScanning(true);
    try {
      const receipt = await pickAndScanReceipt(source);
      if (!receipt) return; // cancelled
      setScanned(receipt);
      setInitial({
        description: receipt.merchant || 'Receipt',
        amountText: (receipt.total_cents / 100).toFixed(2),
        paidBy: 'me',
      });
      setFormKey((k) => k + 1); // remount the form with the scanned values
    } catch (e) {
      setScanError(e instanceof Error ? e.message : 'Could not scan the receipt');
    } finally {
      setScanning(false);
    }
  }

  const topSlot = (
    <>
      <Card style={styles.scanCard}>
        <ThemedText type="smallBold">📷 Scan a receipt</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Let AI read the total from a photo — or just type it below.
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
        <FormError message={scanError} />
      </Card>

      {scanned && (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            AI filled this in — check it, choose how to split, and save.
          </ThemedText>
          <ReceiptReview receipt={scanned} currency={CURRENCY} />
        </>
      )}
    </>
  );

  const footerSlot = (
    <>
      <TextButton
        title="Lots of items? Split by item →"
        onPress={() => router.push('/itemized-bill')}
        style={styles.byItemLink}
      />
      <ThemedText type="small" themeColor="textSecondary" style={styles.footNote}>
        People you add don&apos;t need an account — invite them from the group anytime.
      </ThemedText>
    </>
  );

  return (
    <>
      <Stack.Screen options={{ title: 'New bill' }} />
      <ExpenseForm
        key={formKey}
        participants={participants}
        currency={CURRENCY}
        initial={initial}
        submitLabel="Save bill"
        pending={createBill.isPending || createBill.isSuccess}
        topSlot={topSlot}
        footerSlot={footerSlot}
        peoplePicker={{ suggestions, onToggle: toggle, onAddByName: addByName }}
        onSubmit={async (values) => {
          if (others.length === 0) throw new Error('Add at least one person to split with');
          const { groupId } = await createBill.mutateAsync({
            people: others,
            description: values.description,
            amountCents: values.amountCents,
            currency: CURRENCY,
            paidByKey: values.paidByKey,
            splits: values.splits.map((s) => ({ key: s.memberId, amountCents: s.amountCents })),
            receipt: scanned,
          });
          router.replace(`/group/${groupId}`);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  scanCard: {
    gap: Spacing.two,
  },
  scanButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexWrap: 'wrap',
    paddingTop: Spacing.one,
  },
  scanButton: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  byItemLink: {
    alignSelf: 'center',
  },
  footNote: {
    textAlign: 'center',
  },
});
