import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ExpenseForm, type ExpenseFormInitial } from '@/components/expense-form';
import { FormError, TextButton } from '@/components/form';
import { ReceiptReview } from '@/components/receipt-review';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { useCreateExpense } from '@/lib/queries/expenses';
import { useGroup } from '@/lib/queries/groups';
import { pickAndScanReceipt, type ScannedReceipt } from '@/lib/receipt';

export default function AddExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { session } = useSession();
  const { data: group } = useGroup(id);
  const createExpense = useCreateExpense(id!);

  const [initial, setInitial] = useState<ExpenseFormInitial | undefined>(undefined);
  const [scanned, setScanned] = useState<ScannedReceipt | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  if (!group) return null;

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
        paidBy: group!.members.find((m) => m.linked_user_id === session?.user.id)?.id ?? '',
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
        <FormError message={scanError} />
      </Card>

      {scanned && (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            AI filled this in — check it, choose how to split, and save.
          </ThemedText>
          <ReceiptReview receipt={scanned} currency={group.default_currency} />
        </>
      )}
    </>
  );

  return (
    <ExpenseForm
      key={formKey}
      topSlot={topSlot}
      initial={initial}
      participants={group.members.map((m) => ({
        key: m.id,
        displayName: m.display_name,
        isSelf: m.linked_user_id === session?.user.id,
      }))}
      currency={group.default_currency}
      submitLabel="Save"
      pending={createExpense.isPending || createExpense.isSuccess}
      footerSlot={
        <TextButton
          title="Lots of items? Split by item →"
          onPress={() => router.push(`/itemized-bill?groupId=${group.id}`)}
          style={styles.byItemLink}
        />
      }
      onSubmit={async (values) => {
        await createExpense.mutateAsync({
          description: values.description,
          amountCents: values.amountCents,
          paidByMemberId: values.paidByKey,
          splits: values.splits,
          currency: group.default_currency,
          receipt: scanned,
        });
        if (router.canGoBack()) router.back();
        else router.replace(`/group/${group.id}`);
      }}
    />
  );
}

const styles = StyleSheet.create({
  byItemLink: {
    alignSelf: 'center',
  },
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
});
