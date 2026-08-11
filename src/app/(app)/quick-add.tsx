import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ExpenseForm, type ExpenseFormInitial } from '@/components/expense-form';
import { FormError } from '@/components/form';
import { ReceiptReview } from '@/components/receipt-review';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useCreateBill } from '@/lib/queries/expenses';
import { useMyProfile } from '@/lib/queries/profile';
import { pickAndScanReceipt, type ScannedReceipt } from '@/lib/receipt';

const CURRENCY = 'USD';

export default function NewBillScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { data: profile } = useMyProfile();
  const createBill = useCreateBill();

  const [initial, setInitial] = useState<ExpenseFormInitial | undefined>(undefined);
  const [scanned, setScanned] = useState<ScannedReceipt | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const myName = profile?.display_name ?? 'You';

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
            Check the total, then save — you&apos;ll add people and split it in the group.
          </ThemedText>
          <ReceiptReview receipt={scanned} currency={CURRENCY} />
        </>
      )}
    </>
  );

  const footerSlot = (
    <ThemedText type="small" themeColor="textSecondary" style={styles.footNote}>
      Saved to a new group — add people there, then split it from the bill&apos;s Edit.
    </ThemedText>
  );

  return (
    <>
      <Stack.Screen options={{ title: 'New bill' }} />
      <ExpenseForm
        key={formKey}
        participants={[{ key: 'me', displayName: myName, isSelf: true }]}
        currency={CURRENCY}
        initial={initial}
        submitLabel="Save bill"
        pending={createBill.isPending || createBill.isSuccess}
        hideOptions
        topSlot={topSlot}
        footerSlot={footerSlot}
        onSubmit={async (values) => {
          const { groupId } = await createBill.mutateAsync({
            name: values.description,
            description: values.description,
            amountCents: values.amountCents,
            currency: CURRENCY,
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
  footNote: {
    textAlign: 'center',
  },
});
