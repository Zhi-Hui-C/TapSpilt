import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/lib/auth-context';
import { confirmAsync } from '@/lib/confirm';
import { formatCents } from '@/lib/money';
import { useBalances, useExpenses } from '@/lib/queries/expenses';
import { useAddMember, useAddSeats, useGroup, useRemoveMember } from '@/lib/queries/groups';
import { useCreateInvite } from '@/lib/queries/invites';
import { shareLink } from '@/lib/share';

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useSession();
  const { data: group, isLoading } = useGroup(id);
  const { data: expenses } = useExpenses(id);
  const { data: balances } = useBalances(id);
  const addMember = useAddMember(id!);
  const addSeats = useAddSeats(id!);
  const removeMember = useRemoveMember(id!);
  const createInvite = useCreateInvite(id!);
  const [newMemberName, setNewMemberName] = useState('');
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [inviteMessage, setInviteMessage] = useState<string | null>(null);

  async function handleInvite(memberId?: string) {
    setInviteMessage(null);
    try {
      const url = await createInvite.mutateAsync({ memberId });
      const result = await shareLink(url, `Join "${group?.name}" on BillSplitter`);
      setInviteMessage(result);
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

  async function handleAddMember() {
    const name = newMemberName.trim();
    if (!name) return;
    try {
      await addMember.mutateAsync({ displayName: name });
      setNewMemberName('');
    } catch {
      // shown via addMember.error
    }
  }

  if (isLoading || !group) {
    return (
      <ThemedView style={styles.loading}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  const memberName = (memberId: string | null) =>
    group.members.find((m) => m.id === memberId)?.display_name ?? '?';

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: `${group.emoji ?? '💸'} ${group.name}` }} />
      <ThemedView style={styles.content}>
        <FlatList
          data={expenses ?? []}
          keyExtractor={(e) => e.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <>
              {balances && balances.length > 0 && (
                <>
                  <ThemedText
                    type="smallBold"
                    themeColor="textSecondary"
                    style={styles.sectionLabel}>
                    BALANCES
                  </ThemedText>
                  <ThemedView type="backgroundElement" style={styles.balanceCard}>
                    {balances.map((b) => (
                      <ThemedView
                        key={b.member_id}
                        type="backgroundElement"
                        style={styles.balanceRow}>
                        <ThemedText>{b.display_name}</ThemedText>
                        <ThemedText
                          style={
                            (b.balance_cents ?? 0) > 0
                              ? styles.positive
                              : (b.balance_cents ?? 0) < 0
                                ? styles.negative
                                : undefined
                          }
                          themeColor={(b.balance_cents ?? 0) === 0 ? 'textSecondary' : undefined}>
                          {(b.balance_cents ?? 0) === 0
                            ? 'settled up'
                            : formatCents(b.balance_cents ?? 0, group.default_currency)}
                        </ThemedText>
                      </ThemedView>
                    ))}
                  </ThemedView>
                </>
              )}

              <ThemedView style={styles.actionRow}>
                <PrimaryButton
                  title="Add expense"
                  onPress={() => router.push(`/group/${group.id}/add-expense`)}
                  style={styles.actionButton}
                />
                <PrimaryButton
                  title="Settle up"
                  onPress={() => router.push(`/group/${group.id}/settle`)}
                  style={[styles.actionButton, styles.settleButton]}
                />
              </ThemedView>

              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
                EXPENSES
              </ThemedText>
              {(expenses?.length ?? 0) === 0 && (
                <ThemedText themeColor="textSecondary">
                  No expenses yet — add the first one.
                </ThemedText>
              )}
            </>
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push(`/group/${group.id}/expense/${item.id}`)}>
              {({ pressed }) => (
                <ThemedView
                  type={pressed ? 'backgroundSelected' : 'backgroundElement'}
                  style={styles.expenseRow}>
                  <ThemedView
                    type={pressed ? 'backgroundSelected' : 'backgroundElement'}
                    style={styles.expenseInfo}>
                    <ThemedText>{item.description}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {memberName(item.paid_by)} paid · {item.expense_date}
                    </ThemedText>
                  </ThemedView>
                  <ThemedText>{formatCents(item.amount_cents, item.currency)}</ThemedText>
                </ThemedView>
              )}
            </Pressable>
          )}
          ListFooterComponent={
            <>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
                MEMBERS
              </ThemedText>
              <ThemedView style={styles.membersList}>
                {group.members.map((m) => (
                  <ThemedView key={m.id} type="backgroundElement" style={styles.memberRow}>
                    <ThemedText>{m.display_name}</ThemedText>
                    <ThemedView type="backgroundElement" style={styles.memberRowRight}>
                      {!m.linked_user_id && (
                        <Pressable
                          onPress={() => handleInvite(m.id)}
                          hitSlop={Spacing.two}
                          accessibilityLabel={`Invite ${m.display_name}`}>
                          <ThemedText type="linkPrimary">invite</ThemedText>
                        </Pressable>
                      )}
                      <ThemedText type="small" themeColor="textSecondary">
                        {m.linked_user_id === session?.user.id ? 'you' : ''}
                      </ThemedText>
                      {m.linked_user_id !== session?.user.id && (
                        <Pressable
                          onPress={() => handleRemoveMember(m.id, m.display_name)}
                          hitSlop={Spacing.two}
                          accessibilityLabel={`Remove ${m.display_name}`}>
                          {({ pressed }) => (
                            <ThemedText
                              type="smallBold"
                              themeColor="textSecondary"
                              style={pressed && styles.removePressed}>
                              ✕
                            </ThemedText>
                          )}
                        </Pressable>
                      )}
                    </ThemedView>
                  </ThemedView>
                ))}
              </ThemedView>
              <FormError message={removeError} />
              <ThemedView style={styles.addMember}>
                {/* Fast path: add empty seats now, let people name themselves on join */}
                <ThemedText type="small" themeColor="textSecondary">
                  Add people to split with — no names needed. They&apos;ll name themselves from the
                  invite link.
                </ThemedText>
                <ThemedView style={styles.seatButtons}>
                  {[1, 2, 3].map((n) => (
                    <Pressable key={n} onPress={() => addSeats.mutate(n)} disabled={addSeats.isPending}>
                      {({ pressed }) => (
                        <ThemedView
                          type={pressed ? 'backgroundSelected' : 'backgroundElement'}
                          style={styles.seatButton}>
                          <ThemedText type="small">+{n} seat{n === 1 ? '' : 's'}</ThemedText>
                        </ThemedView>
                      )}
                    </Pressable>
                  ))}
                  {addSeats.isPending && <ActivityIndicator />}
                </ThemedView>
                <FormError message={addSeats.error ? addSeats.error.message : null} />

                <PrimaryButton
                  title="Share invite link"
                  loading={createInvite.isPending}
                  onPress={() => handleInvite()}
                  style={styles.inviteButton}
                />
                {inviteMessage && (
                  <ThemedText type="small" themeColor="textSecondary" style={styles.inviteMessage}>
                    {inviteMessage}
                  </ThemedText>
                )}

                {/* Secondary: name someone yourself */}
                <ThemedText type="small" themeColor="textSecondary" style={styles.orNameLabel}>
                  Or add someone by name:
                </ThemedText>
                <ThemedTextInput
                  placeholder="Name (optional)"
                  value={newMemberName}
                  onChangeText={setNewMemberName}
                  onSubmitEditing={handleAddMember}
                />
                <PrimaryButton
                  title="Add named member"
                  loading={addMember.isPending}
                  disabled={!newMemberName.trim()}
                  onPress={handleAddMember}
                />
                <FormError message={addMember.error ? addMember.error.message : null} />
              </ThemedView>
            </>
          }
        />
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
  },
  list: {
    gap: Spacing.two,
    paddingBottom: Spacing.six,
  },
  sectionLabel: {
    paddingTop: Spacing.four,
    paddingBottom: Spacing.one,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  actionButton: {
    flex: 1,
    alignSelf: 'auto',
  },
  settleButton: {
    backgroundColor: '#2f9e44',
  },
  balanceCard: {
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.two,
    marginBottom: Spacing.three,
  },
  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  positive: {
    color: '#2f9e44',
  },
  negative: {
    color: '#e5484d',
  },
  expenseRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  expenseInfo: {
    gap: Spacing.half,
    flexShrink: 1,
  },
  membersList: {
    gap: Spacing.two,
  },
  memberRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  memberRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  removePressed: {
    opacity: 0.5,
  },
  addMember: {
    gap: Spacing.two,
    paddingTop: Spacing.three,
  },
  seatButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  seatButton: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.four,
  },
  orNameLabel: {
    paddingTop: Spacing.three,
  },
  inviteButton: {
    backgroundColor: '#6741d9',
  },
  inviteMessage: {
    textAlign: 'center',
  },
});
