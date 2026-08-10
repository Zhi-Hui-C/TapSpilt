import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { FormError, PrimaryButton } from '@/components/form';
import { ReceiptReview } from '@/components/receipt-review';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { confirmAsync } from '@/lib/confirm';
import { formatCents } from '@/lib/money';
import type { ScannedReceipt } from '@/lib/receipt';
import { useDeleteExpense, useExpense } from '@/lib/queries/expenses';
import { useGroup } from '@/lib/queries/groups';

export default function ExpenseDetailScreen() {
  const { id, expenseId } = useLocalSearchParams<{ id: string; expenseId: string }>();
  const router = useRouter();
  const { data: group } = useGroup(id);
  const { data: expense, isLoading } = useExpense(expenseId);
  const deleteExpense = useDeleteExpense(id!);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDelete() {
    setDeleteError(null);
    const ok = await confirmAsync(
      'Delete expense',
      `Delete "${expense?.description}"? Balances will update.`
    );
    if (!ok) return;
    try {
      await deleteExpense.mutateAsync(expenseId!);
      router.back();
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'Could not delete');
    }
  }

  if (isLoading || !expense || !group) {
    return (
      <ThemedView style={styles.loading}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  const memberName = (memberId: string | null) =>
    group.members.find((m) => m.id === memberId)?.display_name ?? 'former member';

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: expense.description }} />
      <ThemedView style={styles.content}>
        <ThemedText type="title" style={styles.amount}>
          {formatCents(expense.amount_cents, expense.currency)}
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.meta}>
          Paid by {memberName(expense.paid_by)} · {expense.expense_date}
        </ThemedText>

        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
          SPLIT
        </ThemedText>
        <ThemedView type="backgroundElement" style={styles.splitCard}>
          {expense.expense_splits.map((s) => (
            <ThemedView key={s.member_id} type="backgroundElement" style={styles.splitRow}>
              <ThemedText>{memberName(s.member_id)}</ThemedText>
              <ThemedText themeColor="textSecondary">
                {formatCents(s.amount_cents, expense.currency)}
              </ThemedText>
            </ThemedView>
          ))}
        </ThemedView>

        {expense.receipt ? (
          <>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
              RECEIPT
            </ThemedText>
            <ReceiptReview
              receipt={expense.receipt as unknown as ScannedReceipt}
              currency={expense.currency}
            />
          </>
        ) : null}

        {expense.notes ? (
          <ThemedText themeColor="textSecondary" style={styles.notes}>
            {expense.notes}
          </ThemedText>
        ) : null}

        <ThemedView style={styles.actions}>
          <PrimaryButton
            title="Edit"
            onPress={() => router.push(`/group/${id}/expense/${expenseId}/edit`)}
          />
          <PrimaryButton
            title="Delete"
            loading={deleteExpense.isPending}
            onPress={handleDelete}
            style={styles.deleteButton}
          />
          <FormError message={deleteError} />
        </ThemedView>
      </ThemedView>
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
  content: {
    flex: 1,
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    gap: Spacing.two,
  },
  amount: {
    textAlign: 'center',
  },
  meta: {
    textAlign: 'center',
  },
  sectionLabel: {
    paddingTop: Spacing.four,
  },
  splitCard: {
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  splitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  notes: {
    paddingTop: Spacing.two,
  },
  actions: {
    paddingTop: Spacing.four,
    gap: Spacing.two,
  },
  deleteButton: {
    backgroundColor: '#e5484d',
  },
});
