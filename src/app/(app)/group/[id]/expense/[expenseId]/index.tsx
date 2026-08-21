import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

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
import { buildPaymentLinks } from '@/lib/payments';
import { useCreateBillShare } from '@/lib/queries/bill-share';
import { shareLink } from '@/lib/share';
import { useBalances, useDeleteExpense, useExpense } from '@/lib/queries/expenses';
import { useGroup } from '@/lib/queries/groups';
import { useCreateSettlement } from '@/lib/queries/settlements';

export default function ExpenseDetailScreen() {
  const { id, expenseId } = useLocalSearchParams<{ id: string; expenseId: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { data: group } = useGroup(id);
  const { data: expense, isLoading } = useExpense(expenseId);
  const { data: balances } = useBalances(id);
  const { session } = useSession();
  const deleteExpense = useDeleteExpense(id!);
  const createSettlement = useCreateSettlement(id!);
  const createShare = useCreateBillShare(expenseId!);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [settleError, setSettleError] = useState<string | null>(null);
  const [shareMessage, setShareMessage] = useState<string | null>(null);
  /** Set when the clipboard write was blocked — the link is shown to copy. */
  const [shareUrl, setShareUrl] = useState<string | null>(null);

  /**
   * A quick split has no "trip" to go back to — its group is bookkeeping. So
   * for hidden groups every exit from this bill leads Home instead.
   */
  const isQuickSplit = !!group?.is_hidden;

  function leave() {
    if (isQuickSplit) return router.replace('/');
    if (router.canGoBack()) router.back();
    else router.replace(`/group/${id}`);
  }

  async function recordPayment(fromMemberId: string, toMemberId: string, amountCents: number) {
    setSettleError(null);
    const from = group?.members.find((m) => m.id === fromMemberId)?.display_name ?? 'They';
    const to = group?.members.find((m) => m.id === toMemberId)?.display_name ?? 'them';
    const ok = await confirmAsync(
      'Record payment',
      `${from} paid ${to} ${formatCents(amountCents, expense?.currency ?? 'USD')}?`
    );
    if (!ok) return;
    try {
      await createSettlement.mutateAsync({
        fromMemberId,
        toMemberId,
        amountCents,
        currency: expense?.currency ?? 'USD',
      });
    } catch (e) {
      setSettleError(e instanceof Error ? e.message : 'Could not record payment');
    }
  }

  async function handleShare() {
    setShareMessage(null);
    setShareUrl(null);
    try {
      const url = await createShare.mutateAsync();
      const result = await shareLink(url, `${expense?.description} — who owes what`);
      setShareMessage(result.message);
      // Copying can be refused because minting the link outlived the tap that
      // asked for it; the link is fine, so show it rather than reporting failure.
      if (!result.copied) setShareUrl(result.url);
    } catch (e) {
      setShareMessage(e instanceof Error ? e.message : 'Could not create a link');
    }
  }

  async function handleDelete() {
    setDeleteError(null);
    const ok = await confirmAsync(
      'Delete expense',
      `Delete "${expense?.description}"? Balances will update.`
    );
    if (!ok) return;
    try {
      await deleteExpense.mutateAsync(expenseId!);
      leave();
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

  const myMemberId = group.members.find((m) => m.linked_user_id === session?.user.id)?.id;
  const iAmPayer = !!myMemberId && myMemberId === expense.paid_by;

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

  /**
   * What's worth recording right now for one share: this bill's amount, but
   * never more than the person still owes the group on net.
   *
   * Settlements are recorded between people, not against a bill, so someone
   * who has already paid down most of what they owe shouldn't be offered this
   * bill's full share — that would push them into credit.
   */
  function settleableCents(memberId: string, shareCents: number): number {
    const net = balancesByMember[memberId] ?? 0;
    if (net >= 0) return 0; // square with the group already
    return Math.min(shareCents, -net);
  }

  /** Whose debt this screen can act on: mine if I owe, everyone's if I'm owed. */
  const settleTargets = expense.expense_splits
    .filter((s) => s.member_id !== expense.paid_by)
    .filter((s) => (iAmPayer ? true : s.member_id === myMemberId))
    .map((s) => ({
      memberId: s.member_id,
      amountCents: settleableCents(s.member_id, s.amount_cents),
    }))
    .filter((t) => t.amountCents > 0);

  const payerProfile = group.members.find((m) => m.id === expense.paid_by)?.profile ?? null;
  const payLinks =
    !iAmPayer && settleTargets.length > 0
      ? buildPaymentLinks(payerProfile, settleTargets[0].amountCents, `TapSplit: ${expense.description}`)
      : [];

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{
          title: expense.description,
          // Default back would pop into the hidden group; send them Home.
          ...(isQuickSplit
            ? {
                headerBackVisible: false,
                headerLeft: () => (
                  <Pressable
                    onPress={() => router.replace('/')}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Back to your bills">
                    <ThemedText type="linkPrimary">‹ Bills</ThemedText>
                  </Pressable>
                ),
              }
            : null),
        }}
      />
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

        {settleTargets.length > 0 && (
          <>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
              SETTLE UP
            </ThemedText>

            {iAmPayer ? (
              settleTargets.map((t) => (
                <Card key={t.memberId} style={styles.settleCard}>
                  <View style={styles.settleTop}>
                    <Avatar name={memberName(t.memberId)} size={40} />
                    <View style={styles.settleInfo}>
                      <ThemedText numberOfLines={1}>{memberName(t.memberId)} owes you</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        mark it once the money reaches you
                      </ThemedText>
                    </View>
                    <ThemedText type="smallBold">
                      {formatCents(t.amountCents, expense.currency)}
                    </ThemedText>
                  </View>
                  <PrimaryButton
                    title="Mark as received"
                    loading={createSettlement.isPending}
                    onPress={() => recordPayment(t.memberId, expense.paid_by, t.amountCents)}
                  />
                </Card>
              ))
            ) : (
              <Card style={styles.settleCard}>
                <View style={styles.settleTop}>
                  <Avatar name={memberName(expense.paid_by)} size={40} />
                  <View style={styles.settleInfo}>
                    <ThemedText numberOfLines={1}>Pay {memberName(expense.paid_by)}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      your share of this bill
                    </ThemedText>
                  </View>
                  <ThemedText type="smallBold">
                    {formatCents(settleTargets[0].amountCents, expense.currency)}
                  </ThemedText>
                </View>

                {payLinks.length > 0 ? (
                  <View style={styles.payRow}>
                    {payLinks.map((link) => (
                      <Pressable key={link.label} onPress={() => Linking.openURL(link.url)}>
                        <View style={[styles.payChip, { borderColor: theme.accent }]}>
                          <ThemedText type="small" style={{ color: theme.accent }}>
                            Pay with {link.label}
                          </ThemedText>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <ThemedText type="small" themeColor="textSecondary">
                    Ask {memberName(expense.paid_by)} how they&apos;d like to be paid.
                  </ThemedText>
                )}

                <PrimaryButton
                  title="I've paid"
                  loading={createSettlement.isPending}
                  onPress={() =>
                    recordPayment(myMemberId!, expense.paid_by, settleTargets[0].amountCents)
                  }
                />
              </Card>
            )}

            <ThemedText type="small" themeColor="textSecondary" style={styles.settleNote}>
              Payments are recorded between people, not against one bill — so this counts toward
              everything you owe each other.
            </ThemedText>
            <FormError message={settleError} />
          </>
        )}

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

        {/* Anyone on the bill can hand out the summary — it grants nothing. */}
        <View style={styles.actions}>
          <Pressable
            onPress={handleShare}
            disabled={createShare.isPending}
            style={({ pressed }) => [
              styles.shareBtn,
              { borderColor: theme.border, backgroundColor: theme.backgroundElement },
              pressed && styles.pressed,
            ]}>
            <ThemedText type="smallBold">
              {createShare.isPending ? 'Creating link…' : 'Share who owes what'}
            </ThemedText>
          </Pressable>
          {shareMessage ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.shareNote}>
              {shareMessage}
            </ThemedText>
          ) : null}
          {shareUrl ? (
            <ThemedText
              selectable
              type="small"
              style={[styles.shareUrl, { color: theme.accent, borderColor: theme.border }]}>
              {shareUrl}
            </ThemedText>
          ) : null}
          <ThemedText type="small" themeColor="textSecondary" style={styles.shareNote}>
            A read-only summary of this bill. It doesn&apos;t let anyone join the group or change
            anything.
          </ThemedText>
        </View>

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
  settleCard: {
    gap: Spacing.three,
  },
  settleTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  settleInfo: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.half,
  },
  payRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  payChip: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  settleNote: {
    paddingHorizontal: Spacing.one,
  },
  shareBtn: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
  },
  shareNote: {
    paddingHorizontal: Spacing.one,
  },
  shareUrl: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.item,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  pressed: {
    opacity: 0.6,
  },
});
