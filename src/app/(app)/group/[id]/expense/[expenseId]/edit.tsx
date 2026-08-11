import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { ExpenseForm } from '@/components/expense-form';
import { TextButton } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useSession } from '@/lib/auth-context';
import { useExpense, useUpdateExpense } from '@/lib/queries/expenses';
import { useGroup } from '@/lib/queries/groups';
import { type ScannedReceipt } from '@/lib/receipt';

export default function EditExpenseScreen() {
  const { id, expenseId } = useLocalSearchParams<{ id: string; expenseId: string }>();
  const router = useRouter();
  const { session } = useSession();
  const { data: group } = useGroup(id);
  const { data: expense } = useExpense(expenseId);
  const updateExpense = useUpdateExpense(id!, expenseId!);

  if (!group || !expense) {
    return (
      <ThemedView style={styles.loading}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  const isHost =
    group.members.find((m) => m.linked_user_id === session?.user.id)?.role === 'admin';
  if (!isHost) {
    return (
      <ThemedView style={styles.loading}>
        <ThemedText themeColor="textSecondary">Only the host can edit expenses.</ThemedText>
      </ThemedView>
    );
  }

  // Prefill with the stored splits as exact amounts — an honest representation
  // of what's saved, whatever mode originally produced it.
  const exactAmounts = Object.fromEntries(
    expense.expense_splits.map((s) => [s.member_id, (s.amount_cents / 100).toFixed(2)])
  );

  // A scanned bill keeps its line items — offer to (re)assign them per person.
  const receipt = expense.receipt as unknown as ScannedReceipt | null;
  const hasItems = !!receipt?.line_items?.length;

  return (
    <ExpenseForm
      participants={group.members.map((m) => ({
        key: m.id,
        displayName: m.display_name,
        isSelf: m.linked_user_id === session?.user.id,
      }))}
      currency={expense.currency}
      initial={{
        description: expense.description,
        amountText: (expense.amount_cents / 100).toFixed(2),
        paidBy: expense.paid_by,
        exactAmounts,
      }}
      submitLabel="Save changes"
      pending={updateExpense.isPending}
      footerSlot={
        hasItems ? (
          <TextButton
            title="Split by item instead →"
            onPress={() => router.push(`/itemized-bill?groupId=${id}&expenseId=${expenseId}`)}
            style={styles.byItemLink}
          />
        ) : undefined
      }
      onSubmit={async (values) => {
        await updateExpense.mutateAsync({
          description: values.description,
          amountCents: values.amountCents,
          paidByMemberId: values.paidByKey,
          splits: values.splits,
          currency: expense.currency,
        });
        router.back();
      }}
    />
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
  },
  byItemLink: {
    alignSelf: 'center',
  },
});
