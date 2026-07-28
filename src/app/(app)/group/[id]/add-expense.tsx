import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { FormError } from '@/components/form';
import { ExpenseForm, type ExpenseFormInitial } from '@/components/expense-form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/lib/auth-context';
import { useCreateExpense } from '@/lib/queries/expenses';
import { useGroup } from '@/lib/queries/groups';
import { pickAndScanReceipt } from '@/lib/receipt';

export default function AddExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useSession();
  const { data: group } = useGroup(id);
  const createExpense = useCreateExpense(id!);

  const [initial, setInitial] = useState<ExpenseFormInitial | undefined>(undefined);
  const [formKey, setFormKey] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(null);

  if (!group) return null;

  async function handleScan(source: 'camera' | 'library') {
    setScanError(null);
    setScanNote(null);
    setScanning(true);
    try {
      const receipt = await pickAndScanReceipt(source);
      if (!receipt) return; // user cancelled
      setInitial({
        description: receipt.merchant || 'Receipt',
        amountText: (receipt.total_cents / 100).toFixed(2),
        paidBy: group!.members.find((m) => m.linked_user_id === session?.user.id)?.id ?? '',
      });
      setFormKey((k) => k + 1); // remount the form with the scanned values
      setScanNote(
        `Scanned ${receipt.merchant || 'receipt'} · ${receipt.line_items.length} item${
          receipt.line_items.length === 1 ? '' : 's'
        }. Check the amount before saving.`
      );
    } catch (e) {
      setScanError(e instanceof Error ? e.message : 'Could not scan the receipt');
    } finally {
      setScanning(false);
    }
  }

  const scanner = (
    <ThemedView type="backgroundElement" style={styles.scanCard}>
      <ThemedText type="smallBold">📷 Scan a receipt</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Let Claude read the total and items from a photo.
      </ThemedText>
      <ThemedView type="backgroundElement" style={styles.scanButtons}>
        <ScanButton label="Take photo" onPress={() => handleScan('camera')} disabled={scanning} />
        <ScanButton
          label="Choose photo"
          onPress={() => handleScan('library')}
          disabled={scanning}
        />
        {scanning && <ActivityIndicator />}
      </ThemedView>
      {scanNote && (
        <ThemedText type="small" themeColor="textSecondary">
          {scanNote}
        </ThemedText>
      )}
      <FormError message={scanError} />
    </ThemedView>
  );

  return (
    <ExpenseForm
      key={formKey}
      topSlot={scanner}
      initial={initial}
      members={group.members.map((m) => ({
        id: m.id,
        display_name: m.display_name,
        isSelf: m.linked_user_id === session?.user.id,
      }))}
      currency={group.default_currency}
      submitLabel="Save"
      pending={createExpense.isPending}
      onSubmit={async (values) => {
        await createExpense.mutateAsync({
          ...values,
          currency: group.default_currency,
        });
        router.back();
      }}
    />
  );
}

function ScanButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled}>
      {({ pressed }) => (
        <ThemedView
          type={pressed ? 'backgroundSelected' : 'background'}
          style={styles.scanButton}>
          <ThemedText type="small">{label}</ThemedText>
        </ThemedView>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scanCard: {
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  scanButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  scanButton: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.four,
  },
});
