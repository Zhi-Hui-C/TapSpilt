import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FormError, PrimaryButton, TextButton } from '@/components/form';
import { MembersSection } from '@/components/members-section';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { StatusPill } from '@/components/ui/status-pill';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { billStatus, groupSettled, shareState } from '@/lib/bill-status';
import { confirmAsync } from '@/lib/confirm';
import { formatCents } from '@/lib/money';
import { useBalances, useExpenses } from '@/lib/queries/expenses';
import { useAddMember, useDeleteGroup, useGroup, useRemoveMember } from '@/lib/queries/groups';
import { useCreateInvite } from '@/lib/queries/invites';
import { shareLink } from '@/lib/share';

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { session } = useSession();
  const { data: group, isLoading } = useGroup(id);
  const { data: expenses } = useExpenses(id);
  const { data: balances } = useBalances(id);
  const addMember = useAddMember(id!);
  const removeMember = useRemoveMember(id!);
  const createInvite = useCreateInvite(id!);
  const deleteGroup = useDeleteGroup();
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [inviteMessage, setInviteMessage] = useState<string | null>(null);
  const [deleteGroupError, setDeleteGroupError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  function toggleExpanded(expenseId: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(expenseId)) next.delete(expenseId);
      else next.add(expenseId);
      return next;
    });
  }

  async function handleInvite(memberId?: string) {
    setInviteMessage(null);
    try {
      const url = await createInvite.mutateAsync({ memberId });
      const result = await shareLink(url, `Join "${group?.name}" on TapSplit`);
      // A blocked clipboard write doesn't mean a bad link — show it to copy.
      setInviteMessage(result.copied ? result.message : `${result.message} ${result.url}`);
    } catch (e) {
      setInviteMessage(e instanceof Error ? e.message : 'Could not create invite');
    }
  }

  async function handleRemoveMember(memberId: string, name: string) {
    setRemoveError(null);
    const ok = await confirmAsync('Remove member', `Remove ${name} from this group?`);
    if (!ok) return;
    try {
      await removeMember.mutateAsync(memberId);
    } catch (e) {
      setRemoveError(e instanceof Error ? e.message : 'Could not remove member');
    }
  }

  async function handleAddMember(name: string) {
    try {
      await addMember.mutateAsync({ displayName: name });
    } catch {
      // surfaced via addMember.error → MembersSection addError
    }
  }

  async function handleDeleteGroup() {
    if (!group) return;
    setDeleteGroupError(null);
    const ok = await confirmAsync(
      'Delete group',
      `Delete "${group.name}"? This permanently removes all its expenses, settlements, and balances for everyone. This can't be undone.`
    );
    if (!ok) return;
    try {
      await deleteGroup.mutateAsync(group.id);
      router.replace('/friends');
    } catch (e) {
      setDeleteGroupError(e instanceof Error ? e.message : 'Could not delete the group');
    }
  }

  if (isLoading || !group) {
    return (
      <ThemedView style={styles.loading}>
        <ActivityIndicator color={theme.accent} />
      </ThemedView>
    );
  }

  // A quick split's group is bookkeeping, not a place — it only exists to hold
  // the seats the split is attributed to. Reaching it (deep link, back button)
  // sends you Home rather than showing a "trip" the user never made.
  if (group.is_hidden) {
    return <Redirect href="/" />;
  }

  const balancesByMember: Record<string, number> = {};
  for (const b of balances ?? []) {
    if (b.member_id) balancesByMember[b.member_id] = b.balance_cents ?? 0;
  }

  const myMember = group.members.find((m) => m.linked_user_id === session?.user.id);
  const myMemberId = myMember?.id ?? null;
  const isHost = myMember?.role === 'admin';
  const isCreator = group.created_by === session?.user.id;
  const memberName = (memberId: string | null) =>
    group.members.find((m) => m.id === memberId)?.display_name ?? '?';
  const hasExpenses = (expenses?.length ?? 0) > 0;
  const groupIsSettled = hasExpenses && groupSettled(Object.values(balancesByMember));
  const addExpense = () => router.push(`/group/${group.id}/add-expense`);

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: `${group.emoji ?? '💸'} ${group.name}` }} />
      <ThemedView style={styles.content}>
        <FlatList
          data={expenses ?? []}
          keyExtractor={(e) => e.id}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 96 }]}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <>
              {session?.user.is_anonymous && (
                <Card onPress={() => router.push('/account')} style={styles.guestBanner}>
                  <ThemedText type="smallBold">Save your spot 🔐</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    You&apos;re a guest on this device. Add a login so you can get back to this
                    group from any device — and never lose your history.
                  </ThemedText>
                </Card>
              )}
              <MembersSection
                members={group.members}
                balancesByMember={balancesByMember}
                currency={group.default_currency}
                currentUserId={session?.user.id}
                onAddPerson={handleAddMember}
                addPending={addMember.isPending}
                addError={addMember.error ? addMember.error.message : null}
                onInvite={handleInvite}
                invitePending={createInvite.isPending}
                inviteMessage={inviteMessage}
                onRemove={handleRemoveMember}
                removeError={removeError}
                canManage={isHost}
              />

              {hasExpenses &&
                (groupIsSettled ? (
                  <Card style={styles.settledBanner}>
                    <StatusPill label="All settled up 🎉" tone="settled" />
                    <ThemedText type="small" themeColor="textSecondary">
                      Nobody owes anyone right now.
                    </ThemedText>
                  </Card>
                ) : (
                  <View style={styles.actionRow}>
                    <PrimaryButton
                      title="Settle up"
                      onPress={() => router.push(`/group/${group.id}/settle`)}
                      style={[styles.actionButton, { backgroundColor: theme.positive }]}
                    />
                  </View>
                ))}

              {hasExpenses && (
                <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
                  EXPENSES
                </ThemedText>
              )}
            </>
          }
          ListEmptyComponent={
            <Card style={styles.emptyCard}>
              <View style={[styles.emptyIcon, { backgroundColor: theme.backgroundSelected }]}>
                <Text style={styles.emptyIconGlyph}>🧾</Text>
              </View>
              <ThemedText type="subtitle" style={styles.center}>
                No expenses yet
              </ThemedText>
              <ThemedText themeColor="textSecondary" style={[styles.center, styles.emptySub]}>
                Add an expense, scan a receipt, and split it with this group.
              </ThemedText>
              <Pressable
                onPress={addExpense}
                accessibilityLabel="Add expense"
                style={({ pressed }) => [
                  styles.plusCircle,
                  { backgroundColor: theme.ink },
                  pressed && styles.pressed,
                ]}>
                <Text style={[styles.plusGlyph, { color: theme.onInk }]}>+</Text>
              </Pressable>
            </Card>
          }
          ListFooterComponent={
            <>
              {hasExpenses && (
                <Pressable
                  onPress={addExpense}
                  accessibilityLabel="Add another expense"
                  style={styles.addMore}>
                  <View style={[styles.addMoreCircle, { borderColor: theme.border }]}>
                    <Text style={[styles.addMorePlus, { color: theme.accent }]}>+</Text>
                  </View>
                </Pressable>
              )}
              {isCreator && (
                <View style={styles.dangerZone}>
                  <Pressable
                    onPress={handleDeleteGroup}
                    disabled={deleteGroup.isPending}
                    style={({ pressed }) => [
                      styles.deleteGroupBtn,
                      { borderColor: theme.negative },
                      pressed && styles.pressed,
                    ]}>
                    <ThemedText type="smallBold" style={{ color: theme.negative }}>
                      {deleteGroup.isPending ? 'Deleting…' : 'Delete group'}
                    </ThemedText>
                  </Pressable>
                  <FormError message={deleteGroupError} />
                </View>
              )}
            </>
          }
          renderItem={({ item }) => {
            const isOpen = expanded.has(item.id);
            const payerName = memberName(item.paid_by);
            const payerFirst = payerName.split(/\s+/)[0];
            const myShare = myMemberId
              ? item.expense_splits.find((s) => s.member_id === myMemberId)?.amount_cents ?? 0
              : 0;
            const iPaid = myMemberId != null && item.paid_by === myMemberId;
            let stake: { text: string; color: string } | null = null;
            if (iPaid && item.amount_cents - myShare > 0) {
              stake = {
                text: `you lent ${formatCents(item.amount_cents - myShare, item.currency)}`,
                color: theme.positive,
              };
            } else if (!iPaid && myShare > 0) {
              stake = { text: `you owe ${formatCents(myShare, item.currency)}`, color: theme.negative };
            }
            const status = billStatus(
              item.expense_splits.map((s) => ({ memberId: s.member_id, amountCents: s.amount_cents })),
              item.paid_by,
              balancesByMember
            );
            return (
              <Card onPress={() => toggleExpanded(item.id)} style={styles.expenseRow}>
                <View style={styles.expenseInner}>
                  <Avatar name={payerName} size={40} />
                  <View style={styles.expenseInfo}>
                    <ThemedText numberOfLines={1}>{item.description}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {payerFirst} paid · {item.expense_date}
                    </ThemedText>
                  </View>
                  <View style={styles.expenseRight}>
                    <ThemedText type="smallBold">
                      {formatCents(item.amount_cents, item.currency)}
                    </ThemedText>
                    {status.allSettled ? (
                      <StatusPill label="Settled" tone="settled" />
                    ) : stake ? (
                      <ThemedText type="small" style={{ color: stake.color }}>
                        {stake.text}
                      </ThemedText>
                    ) : status.settled > 0 ? (
                      <ThemedText type="small" themeColor="textSecondary">
                        {status.settled}/{status.owers} settled
                      </ThemedText>
                    ) : null}
                  </View>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.chevron}>
                    {isOpen ? '▴' : '▾'}
                  </ThemedText>
                </View>

                {isOpen && (
                  <View style={[styles.splitBox, { borderTopColor: theme.border }]}>
                    {item.expense_splits.map((s) => {
                      const state = shareState(
                        { memberId: s.member_id, amountCents: s.amount_cents },
                        item.paid_by,
                        balancesByMember
                      );
                      const isMe = myMemberId != null && s.member_id === myMemberId;
                      return (
                        <View key={s.member_id} style={styles.splitLine}>
                          <ThemedText type="small" numberOfLines={1} style={styles.splitName}>
                            {memberName(s.member_id)}
                            {isMe ? ' · you' : ''}
                          </ThemedText>
                          <ThemedText
                            type="small"
                            themeColor={state === 'settled' ? undefined : 'textSecondary'}
                            style={state === 'settled' ? { color: theme.positive } : undefined}>
                            {state === 'paid'
                              ? 'paid'
                              : state === 'settled'
                                ? 'settled up ✓'
                                : `owes ${payerFirst}`}
                          </ThemedText>
                          <ThemedText type="smallBold" style={styles.splitAmount}>
                            {formatCents(s.amount_cents, item.currency)}
                          </ThemedText>
                        </View>
                      );
                    })}
                    <TextButton
                      title="View full details"
                      onPress={() => router.push(`/group/${group.id}/expense/${item.id}`)}
                      style={styles.detailsLink}
                    />
                  </View>
                )}
              </Card>
            );
          }}
        />
      </ThemedView>

      <Pressable
        onPress={addExpense}
        accessibilityLabel="Add expense"
        style={({ pressed }) => [
          styles.fab,
          { backgroundColor: theme.ink, bottom: insets.bottom + Spacing.four },
          pressed && styles.pressed,
        ]}>
        <Text style={[styles.fabPlus, { color: theme.onInk }]}>+</Text>
        <ThemedText style={[styles.fabText, { color: theme.onInk }]}>Add Expense</ThemedText>
      </Pressable>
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
    width: '100%',
    paddingHorizontal: Spacing.four,
  },
  list: {
    gap: Spacing.two,
    paddingBottom: Spacing.six,
  },
  guestBanner: {
    gap: Spacing.one,
    marginBottom: Spacing.three,
  },
  sectionLabel: {
    paddingTop: Spacing.four,
    paddingBottom: Spacing.one,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingTop: Spacing.three,
  },
  actionButton: {
    flex: 1,
    alignSelf: 'auto',
  },
  settledBanner: {
    marginTop: Spacing.three,
    gap: Spacing.two,
  },
  expenseRow: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  expenseInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  expenseInfo: {
    flex: 1,
    gap: Spacing.half,
  },
  expenseRight: {
    alignItems: 'flex-end',
    gap: Spacing.half,
  },
  chevron: {
    marginLeft: Spacing.one,
  },
  splitBox: {
    marginTop: Spacing.two,
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: Spacing.one,
  },
  splitLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  splitName: {
    flex: 1,
  },
  splitAmount: {
    minWidth: 64,
    textAlign: 'right',
  },
  detailsLink: {
    paddingTop: Spacing.one,
    alignSelf: 'flex-start',
  },
  fab: {
    position: 'absolute',
    right: Spacing.four,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: 14,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.pill,
    shadowColor: '#1C1A17',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  fabPlus: {
    fontSize: 20,
    lineHeight: 22,
    fontWeight: '700',
  },
  fabText: {
    fontSize: 16,
    fontWeight: '600',
  },
  emptyCard: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.five,
    marginTop: Spacing.three,
  },
  emptyIcon: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.two,
  },
  emptyIconGlyph: {
    fontSize: 36,
  },
  center: {
    textAlign: 'center',
  },
  emptySub: {
    maxWidth: 280,
    marginBottom: Spacing.two,
  },
  plusCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.two,
  },
  plusGlyph: {
    fontSize: 28,
    lineHeight: 30,
    fontWeight: '400',
  },
  addMore: {
    alignItems: 'center',
    paddingTop: Spacing.three,
  },
  dangerZone: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingTop: Spacing.six,
  },
  deleteGroupBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    paddingHorizontal: Spacing.five,
  },
  addMoreCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addMorePlus: {
    fontSize: 24,
    lineHeight: 26,
    fontWeight: '400',
  },
  pressed: {
    opacity: 0.85,
  },
});
