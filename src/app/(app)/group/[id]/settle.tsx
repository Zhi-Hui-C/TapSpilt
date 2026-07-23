import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { confirmAsync } from '@/lib/confirm';
import { formatCents, parseAmountToCents } from '@/lib/money';
import { useSession } from '@/lib/auth-context';
import { buildPaymentLinks } from '@/lib/payments';
import { useBalances } from '@/lib/queries/expenses';
import { useGroup } from '@/lib/queries/groups';
import { useCreateSettlement, useSettlements } from '@/lib/queries/settlements';
import { simplifyDebts } from '@/lib/simplify';

export default function SettleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useSession();
  const { data: group } = useGroup(id);
  const { data: balances } = useBalances(id);
  const { data: settlements } = useSettlements(id);
  const createSettlement = useCreateSettlement(id!);

  const [fromMember, setFromMember] = useState<string | null>(null);
  const [toMember, setToMember] = useState<string | null>(null);
  const [amountText, setAmountText] = useState('');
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
        <ActivityIndicator />
      </ThemedView>
    );
  }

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

  const manualAmount = parseAmountToCents(amountText);

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ThemedText type="smallBold" themeColor="textSecondary">
          SUGGESTED PAYMENTS
        </ThemedText>
        {suggestions.length === 0 && (
          <ThemedText themeColor="textSecondary">
            🎉 Everyone is settled up — nothing owed.
          </ThemedText>
        )}
        {suggestions.map((s, idx) => {
          const myMemberId = group.members.find((m) => m.linked_user_id === session?.user.id)?.id;
          const iAmPayer = s.fromMemberId === myMemberId;
          const receiver = group.members.find((m) => m.id === s.toMemberId);
          const payLinks = iAmPayer
            ? buildPaymentLinks(
                receiver?.profile ?? null,
                s.amountCents,
                `BillSplitter: ${group.name}`
              )
            : [];
          return (
            <ThemedView key={idx} type="backgroundElement" style={styles.suggestionCard}>
              <ThemedView type="backgroundElement" style={styles.suggestionRow}>
                <ThemedText style={styles.suggestionText}>
                  {memberName(s.fromMemberId)} → {memberName(s.toMemberId)}
                </ThemedText>
                <ThemedText>{formatCents(s.amountCents, group.default_currency)}</ThemedText>
                <PrimaryButton
                  title="Record"
                  loading={createSettlement.isPending}
                  onPress={() => record(s.fromMemberId, s.toMemberId, s.amountCents)}
                  style={styles.recordButton}
                />
              </ThemedView>
              {payLinks.length > 0 && (
                <ThemedView type="backgroundElement" style={styles.payRow}>
                  {payLinks.map((link) => (
                    <Pressable
                      key={link.label}
                      onPress={async () => {
                        await Linking.openURL(link.url);
                        // After they come back from the payment app, offer to record it.
                        await record(s.fromMemberId, s.toMemberId, s.amountCents);
                      }}>
                      <ThemedView type="backgroundSelected" style={styles.payChip}>
                        <ThemedText type="small">Pay with {link.label}</ThemedText>
                      </ThemedView>
                    </Pressable>
                  ))}
                </ThemedView>
              )}
            </ThemedView>
          );
        })}

        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
          RECORD A CUSTOM PAYMENT
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Who paid?
        </ThemedText>
        <ThemedView style={styles.chipRow}>
          {group.members.map((m) => (
            <Chip
              key={m.id}
              label={m.display_name}
              selected={fromMember === m.id}
              onPress={() => setFromMember(m.id)}
            />
          ))}
        </ThemedView>
        <ThemedText type="small" themeColor="textSecondary">
          Who received?
        </ThemedText>
        <ThemedView style={styles.chipRow}>
          {group.members.map((m) => (
            <Chip
              key={m.id}
              label={m.display_name}
              selected={toMember === m.id}
              onPress={() => setToMember(m.id)}
            />
          ))}
        </ThemedView>
        <ThemedTextInput
          placeholder={`Amount (${group.default_currency})`}
          value={amountText}
          onChangeText={setAmountText}
          keyboardType="decimal-pad"
          inputMode="decimal"
        />
        <FormError message={error} />
        <PrimaryButton
          title="Record payment"
          loading={createSettlement.isPending}
          disabled={
            !fromMember || !toMember || fromMember === toMember || manualAmount === null
          }
          onPress={() => record(fromMember!, toMember!, manualAmount!)}
        />
        {fromMember && toMember && fromMember === toMember && (
          <ThemedText type="small" themeColor="textSecondary">
            Payer and receiver must be different people.
          </ThemedText>
        )}

        {settlements && settlements.length > 0 && (
          <>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
              PAST PAYMENTS
            </ThemedText>
            {settlements.map((s) => (
              <ThemedView key={s.id} type="backgroundElement" style={styles.historyRow}>
                <ThemedText type="small">
                  {memberName(s.from_member)} paid {memberName(s.to_member)}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {formatCents(s.amount_cents, s.currency)}
                </ThemedText>
              </ThemedView>
            ))}
          </>
        )}
      </ScrollView>
    </ThemedView>
  );
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress}>
      <ThemedView type={selected ? 'backgroundSelected' : 'backgroundElement'} style={styles.chip}>
        <ThemedText type="small" themeColor={selected ? 'text' : 'textSecondary'}>
          {label}
        </ThemedText>
      </ThemedView>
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
  suggestionCard: {
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  payRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  payChip: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.four,
  },
  suggestionText: {
    flex: 1,
  },
  recordButton: {
    alignSelf: 'auto',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  sectionLabel: {
    paddingTop: Spacing.four,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.four,
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
});
