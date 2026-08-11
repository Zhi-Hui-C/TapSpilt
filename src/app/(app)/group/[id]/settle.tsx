import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { confirmAsync } from '@/lib/confirm';
import { formatCents, parseAmountToCents } from '@/lib/money';
import { buildPaymentLinks } from '@/lib/payments';
import { useBalances } from '@/lib/queries/expenses';
import { useGroup } from '@/lib/queries/groups';
import { useCreateSettlement, useSettlements } from '@/lib/queries/settlements';
import { simplifyDebts } from '@/lib/simplify';

export default function SettleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const { session } = useSession();
  const { data: group } = useGroup(id);
  const { data: balances } = useBalances(id);
  const { data: settlements } = useSettlements(id);
  const createSettlement = useCreateSettlement(id!);

  const [fromMember, setFromMember] = useState<string | null>(null);
  const [toMember, setToMember] = useState<string | null>(null);
  const [amountText, setAmountText] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suggestions = useMemo(() => {
    if (!balances) return [];
    try {
      return simplifyDebts(
        balances.map((b) => ({ memberId: b.member_id!, balanceCents: b.balance_cents ?? 0 }))
      );
    } catch {
      return [];
    }
  }, [balances]);

  if (!group) {
    return (
      <ThemedView style={styles.loading}>
        <ActivityIndicator color={theme.accent} />
      </ThemedView>
    );
  }

  const myMemberId = group.members.find((m) => m.linked_user_id === session?.user.id)?.id;
  const isHost =
    group.members.find((m) => m.linked_user_id === session?.user.id)?.role === 'admin';
  // Guests pay what THEY owe, and confirm what's paid back TO them.
  const myDebts = suggestions.filter((s) => s.fromMemberId === myMemberId);
  const myCredits = suggestions.filter((s) => s.toMemberId === myMemberId);
  const memberName = (memberId: string | null) =>
    group.members.find((m) => m.id === memberId)?.display_name ?? '?';

  async function record(from: string, to: string, amountCents: number) {
    setError(null);
    const ok = await confirmAsync(
      'Record payment',
      `${memberName(from)} paid ${memberName(to)} ${formatCents(amountCents, group!.default_currency)}?`
    );
    if (!ok) return;
    try {
      await createSettlement.mutateAsync({
        fromMemberId: from,
        toMemberId: to,
        amountCents,
        currency: group!.default_currency,
      });
      setAmountText('');
      setFromMember(null);
      setToMember(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record payment');
    }
  }

  async function payAndRecord(url: string, from: string, to: string, amountCents: number) {
    await Linking.openURL(url);
    // when they come back from the payment app, offer to record it
    await record(from, to, amountCents);
  }

  const manualAmount = parseAmountToCents(amountText);

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!isHost && (
          <>
            {myDebts.length === 0 && myCredits.length === 0 && (
              <Card style={styles.settledCard}>
                <ThemedText style={styles.settledEmoji}>🎉</ThemedText>
                <ThemedText themeColor="textSecondary" style={styles.center}>
                  You&apos;re all settled up.
                </ThemedText>
              </Card>
            )}

            {myDebts.length > 0 && (
              <>
                <ThemedText type="smallBold" themeColor="textSecondary" style={styles.eyebrow}>
                  YOU OWE
                </ThemedText>
                {myDebts.map((s, idx) => {
                  const receiver = group.members.find((m) => m.id === s.toMemberId);
                  const toName = memberName(s.toMemberId);
                  const payLinks = buildPaymentLinks(
                    receiver?.profile ?? null,
                    s.amountCents,
                    `BillSplitter: ${group.name}`
                  );
                  return (
                    <Card key={idx} style={styles.suggestion}>
                      <View style={styles.suggestionTop}>
                        <Avatar name={toName} size={40} />
                        <View style={styles.suggestionInfo}>
                          <ThemedText numberOfLines={1}>Pay {toName}</ThemedText>
                          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                            you owe {formatCents(s.amountCents, group.default_currency)}
                          </ThemedText>
                        </View>
                        <ThemedText type="smallBold">
                          {formatCents(s.amountCents, group.default_currency)}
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
                          Ask {toName} how they&apos;d like to be paid.
                        </ThemedText>
                      )}
                    </Card>
                  );
                })}
                <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
                  Sent it? They confirm it once it arrives.
                </ThemedText>
              </>
            )}

            {myCredits.length > 0 && (
              <>
                <ThemedText type="smallBold" themeColor="textSecondary" style={styles.eyebrow}>
                  OWED TO YOU
                </ThemedText>
                {myCredits.map((s, idx) => {
                  const fromName = memberName(s.fromMemberId);
                  return (
                    <Card key={idx} style={styles.suggestion}>
                      <View style={styles.suggestionTop}>
                        <Avatar name={fromName} size={40} />
                        <View style={styles.suggestionInfo}>
                          <ThemedText numberOfLines={1}>{fromName} owes you</ThemedText>
                          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                            mark it once they&apos;ve paid you
                          </ThemedText>
                        </View>
                        <ThemedText type="smallBold">
                          {formatCents(s.amountCents, group.default_currency)}
                        </ThemedText>
                      </View>
                      <PrimaryButton
                        title="Mark as received"
                        loading={createSettlement.isPending}
                        onPress={() => record(s.fromMemberId, s.toMemberId, s.amountCents)}
                      />
                    </Card>
                  );
                })}
              </>
            )}

            <FormError message={error} />
          </>
        )}

        {isHost && (
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.eyebrow}>
            SUGGESTED PAYMENTS
          </ThemedText>
        )}

        {isHost &&
          (suggestions.length === 0 ? (
            <Card style={styles.settledCard}>
              <ThemedText style={styles.settledEmoji}>🎉</ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.center}>
                Everyone&apos;s settled up — nothing owed.
              </ThemedText>
            </Card>
          ) : (
            suggestions.map((s, idx) => {
            const iAmPayer = s.fromMemberId === myMemberId;
            const iAmReceiver = s.toMemberId === myMemberId;
            const receiver = group.members.find((m) => m.id === s.toMemberId);
            const fromName = memberName(s.fromMemberId);
            const toName = memberName(s.toMemberId);
            const payLinks = iAmPayer
              ? buildPaymentLinks(receiver?.profile ?? null, s.amountCents, `BillSplitter: ${group.name}`)
              : [];
            const title = iAmPayer ? `Pay ${toName}` : iAmReceiver ? `${fromName} owes you` : `${fromName} → ${toName}`;
            return (
              <Card key={idx} style={styles.suggestion}>
                <View style={styles.suggestionTop}>
                  <Avatar name={iAmPayer ? toName : fromName} size={40} />
                  <View style={styles.suggestionInfo}>
                    <ThemedText numberOfLines={1}>{title}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                      {fromName} → {toName}
                    </ThemedText>
                  </View>
                  <ThemedText type="smallBold">
                    {formatCents(s.amountCents, group.default_currency)}
                  </ThemedText>
                </View>

                {payLinks.length > 0 && (
                  <View style={styles.payRow}>
                    {payLinks.map((link) => (
                      <Pressable
                        key={link.label}
                        onPress={() =>
                          payAndRecord(link.url, s.fromMemberId, s.toMemberId, s.amountCents)
                        }>
                        <View style={[styles.payChip, { borderColor: theme.accent }]}>
                          <ThemedText type="small" style={{ color: theme.accent }}>
                            Pay with {link.label}
                          </ThemedText>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                )}

                <PrimaryButton
                  title={iAmReceiver ? 'Record payment' : 'Mark as paid'}
                  loading={createSettlement.isPending}
                  onPress={() => record(s.fromMemberId, s.toMemberId, s.amountCents)}
                />
              </Card>
            );
          })
          ))}

        {isHost && (
          <>
            <FormError message={error} />

            <Pressable onPress={() => setShowCustom((v) => !v)} style={styles.customToggle}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.eyebrow}>
            RECORD A CUSTOM PAYMENT
          </ThemedText>
          <ThemedText type="small" style={{ color: theme.accent }}>
            {showCustom ? 'Hide' : 'Add'}
          </ThemedText>
        </Pressable>

        {showCustom && (
          <Card style={styles.customCard}>
            <ThemedText type="small" themeColor="textSecondary">
              Who paid?
            </ThemedText>
            <View style={styles.chipRow}>
              {group.members.map((m) => (
                <MemberChip
                  key={m.id}
                  name={m.display_name}
                  selected={fromMember === m.id}
                  onPress={() => setFromMember(m.id)}
                />
              ))}
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              Who received?
            </ThemedText>
            <View style={styles.chipRow}>
              {group.members.map((m) => (
                <MemberChip
                  key={m.id}
                  name={m.display_name}
                  selected={toMember === m.id}
                  onPress={() => setToMember(m.id)}
                />
              ))}
            </View>
            <ThemedTextInput
              placeholder={`Amount (${group.default_currency})`}
              value={amountText}
              onChangeText={setAmountText}
              keyboardType="decimal-pad"
              inputMode="decimal"
            />
            {fromMember && toMember && fromMember === toMember && (
              <ThemedText type="small" themeColor="textSecondary">
                Payer and receiver must be different people.
              </ThemedText>
            )}
            <PrimaryButton
              title="Record payment"
              loading={createSettlement.isPending}
              disabled={!fromMember || !toMember || fromMember === toMember || manualAmount === null}
              onPress={() => record(fromMember!, toMember!, manualAmount!)}
            />
          </Card>
        )}
          </>
        )}

        {settlements && settlements.length > 0 && (
          <>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.eyebrow}>
              PAST PAYMENTS
            </ThemedText>
            {settlements.map((s) => (
              <Card key={s.id} style={styles.historyRow}>
                <View style={styles.historyInner}>
                  <Avatar name={memberName(s.from_member)} size={32} />
                  <ThemedText type="small" style={styles.historyText} numberOfLines={1}>
                    {memberName(s.from_member)} paid {memberName(s.to_member)}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {formatCents(s.amount_cents, s.currency)}
                  </ThemedText>
                </View>
              </Card>
            ))}
          </>
        )}
      </ScrollView>
    </ThemedView>
  );
}

function MemberChip({
  name,
  selected,
  onPress,
}: {
  name: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress}>
      <View
        style={[
          styles.memberChip,
          {
            borderColor: selected ? theme.accent : theme.border,
            backgroundColor: selected ? theme.backgroundSelected : theme.backgroundElement,
          },
        ]}>
        <Avatar name={name} size={22} />
        <ThemedText type="small" themeColor={selected ? 'text' : 'textSecondary'}>
          {name}
        </ThemedText>
      </View>
    </Pressable>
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
    flexGrow: 1,
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    width: '100%',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.two,
  },
  eyebrow: {
    letterSpacing: 1,
    paddingTop: Spacing.two,
  },
  settledCard: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.five,
  },
  settledEmoji: {
    fontSize: 34,
  },
  center: {
    textAlign: 'center',
  },
  suggestion: {
    gap: Spacing.three,
  },
  suggestionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  suggestionInfo: {
    flex: 1,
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
  customToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  customCard: {
    gap: Spacing.two,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  memberChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  historyRow: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  historyInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  historyText: {
    flex: 1,
  },
});
