import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { FormError, PrimaryButton } from '@/components/form';
import { ReceiptReview } from '@/components/receipt-review';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { StatusPill } from '@/components/ui/status-pill';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { billStatus, shareState } from '@/lib/bill-status';
import { confirmAsync } from '@/lib/confirm';
import { formatCents } from '@/lib/money';
import type { ScannedReceipt } from '@/lib/receipt';
import { useBalances, useDeleteExpense, useExpense } from '@/lib/queries/expenses';
import { useGroup } from '@/lib/queries/groups';

export default function ExpenseDetailScreen() {
  const { id, expenseId } = useLocalSearchParams<{ id: string; expenseId: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { data: group } = useGroup(id);
  const { data: expense, isLoading } = useExpense(expenseId);
  const { data: balances } = useBalances(id);
  const { session } = useSession();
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
      if (router.canGoBack()) router.back();
      else router.replace(`/group/${id}`);
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'Could not delete');
    }
  }

  if (isLoading || !expense || !group) {
    return (
      <ThemedView style={styles.loading}>
        <ActivityIndicator color={theme.accent} />
      </ThemedView>
    );
  }

  const memberName = (memberId: string | null) =>
    group.members.find((m) => m.id === memberId)?.display_name ?? 'former member';

  const balancesByMember: Record<string, number> = {};
  for (const b of balances ?? []) {
    if (b.member_id) balancesByMember[b.member_id] = b.balance_cents ?? 0;
  }
  const status = billStatus(
    expense.expense_splits.map((s) => ({ memberId: s.member_id, amountCents: s.amount_cents })),
    expense.paid_by,
    balancesByMember
  );
  const isHost =
    group.members.find((m) => m.linked_user_id === session?.user.id)?.role === 'admin';

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: expense.description }} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <ThemedText type="title" style={styles.amount}>
          {formatCents(expense.amount_cents, expense.currency)}
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.meta}>
          {memberName(expense.paid_by)} paid · {expense.expense_date}
        </ThemedText>
        {status.allSettled ? (
          <View style={styles.headerPill}>
            <StatusPill label="Settled up" tone="settled" />
          </View>
        ) : null}

        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
          SPLIT
        </ThemedText>
        <Card style={styles.splitCard}>
          {expense.expense_splits.map((s) => {
            const state = shareState(
              { memberId: s.member_id, amountCents: s.amount_cents },
              expense.paid_by,
              balancesByMember
            );
            return (
              <View key={s.member_id} style={styles.splitRow}>
                <Avatar name={memberName(s.member_id)} size={32} />
                <View style={styles.splitInfo}>
                  <ThemedText numberOfLines={1}>{memberName(s.member_id)}</ThemedText>
                  <ThemedText
                    type="small"
                    themeColor={state === 'settled' ? undefined : 'textSecondary'}
                    style={state === 'settled' ? { color: theme.positive } : undefined}>
                    {state === 'paid' ? 'paid' : state === 'settled' ? 'settled up ✓' : 'still owes'}
                  </ThemedText>
                </View>
                <ThemedText type="smallBold">
                  {formatCents(s.amount_cents, expense.currency)}
                </ThemedText>
              </View>
            );
          })}
        </Card>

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
          <Card style={styles.notesCard}>
            <ThemedText type="small" themeColor="textSecondary">
              {expense.notes}
            </ThemedText>
          </Card>
        ) : null}

        {isHost && (
          <View style={styles.actions}>
            <PrimaryButton
              title="Edit"
              onPress={() => router.push(`/group/${id}/expense/${expenseId}/edit`)}
            />
            <Pressable
              onPress={handleDelete}
              disabled={deleteExpense.isPending}
              style={({ pressed }) => [
                styles.deleteBtn,
                { borderColor: theme.negative },
                pressed && styles.pressed,
              ]}>
              <ThemedText type="smallBold" style={{ color: theme.negative }}>
                {deleteExpense.isPending ? 'Deleting…' : 'Delete expense'}
              </ThemedText>
            </Pressable>
            <FormError message={deleteError} />
          </View>
        )}
      </ScrollView>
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
  scroll: {
    flex: 1,
    width: '100%',
  },
  content: {
    maxWidth: MaxContentWidth,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.two,
  },
  amount: {
    textAlign: 'center',
  },
  meta: {
    textAlign: 'center',
  },
  sectionLabel: {
    letterSpacing: 1,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.one,
  },
  splitCard: {
    gap: Spacing.three,
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  splitInfo: {
    flex: 1,
    gap: Spacing.half,
  },
  headerPill: {
    alignItems: 'center',
    paddingTop: Spacing.one,
  },
  notesCard: {
    marginTop: Spacing.two,
  },
  actions: {
    paddingTop: Spacing.four,
    gap: Spacing.two,
  },
  deleteBtn: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.pill,
    borderWidth: 1,
    paddingVertical: 16,
  },
  pressed: {
    opacity: 0.6,
  },
});
