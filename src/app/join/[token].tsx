import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/lib/auth-context';
import { formatCents } from '@/lib/money';
import { useClaimInvite, useInvitePreview, useInviteSeats } from '@/lib/queries/invites';

export const PENDING_INVITE_KEY = 'pendingInviteToken';

const NEW_SEAT = '__new__';

export default function JoinScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const { session, isLoading } = useSession();
  const preview = useInvitePreview(token);
  const seats = useInviteSeats(token);
  const claim = useClaimInvite();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  // which seat is "me": a member id, or NEW_SEAT for "someone new"
  const [choice, setChoice] = useState<string | null>(null);

  // Not signed in: stash the token, send them through auth; (app) layout
  // brings them back here once a session exists.
  useEffect(() => {
    if (!isLoading && !session && token) {
      AsyncStorage.setItem(PENDING_INVITE_KEY, token).then(() => router.replace('/sign-in'));
    }
  }, [isLoading, session, token, router]);

  // A seat-specific invite (offering one named seat) skips the picker.
  const isSeatInvite = !!preview.data?.seat_name;
  const currency = preview.data?.group_currency ?? 'USD';
  const openSeats = seats.data ?? [];

  async function handleAccept() {
    setError(null);
    try {
      const memberId = !isSeatInvite && choice && choice !== NEW_SEAT ? choice : undefined;
      const groupId = await claim.mutateAsync({ token: token!, displayName: name, memberId });
      router.replace(`/group/${groupId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join the group');
    }
  }

  if (isLoading || !session || preview.isLoading) {
    return (
      <ThemedView style={styles.loading}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  if (preview.error) {
    return (
      <ThemedView style={styles.container}>
        <ThemedView style={styles.content}>
          <ThemedText type="subtitle" style={styles.center}>
            😕
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.center}>
            {preview.error.message}
          </ThemedText>
          <PrimaryButton title="Go home" onPress={() => router.replace('/')} />
        </ThemedView>
      </ThemedView>
    );
  }

  // Must pick a seat when the picker is shown (generic invite with open seats).
  const needsChoice = !isSeatInvite && openSeats.length > 0;
  const canJoin = !!name.trim() && (!needsChoice || choice !== null);

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ThemedText type="subtitle" style={styles.center}>
          {preview.data?.group_emoji ?? '💸'} {preview.data?.group_name}
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.center}>
          {preview.data?.inviter_name} invited you
          {isSeatInvite ? ` to take over "${preview.data?.seat_name}"` : ''}.
        </ThemedText>

        <ThemedTextInput
          placeholder="Your name (how the group sees you)"
          autoComplete="name"
          value={name}
          onChangeText={setName}
        />

        {needsChoice && (
          <>
            <ThemedText type="smallBold" themeColor="textSecondary">
              WHICH ONE IS YOU?
            </ThemedText>
            {openSeats.map((seat) => {
              const selected = choice === seat.member_id;
              const owes = (seat.balance_cents ?? 0) < 0;
              const owed = (seat.balance_cents ?? 0) > 0;
              return (
                <Pressable key={seat.member_id} onPress={() => setChoice(seat.member_id)}>
                  <ThemedView
                    type={selected ? 'backgroundSelected' : 'backgroundElement'}
                    style={styles.seatRow}>
                    <ThemedText>
                      {selected ? '✓ ' : ''}
                      {seat.display_name}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {owes
                        ? `owes ${formatCents(-(seat.balance_cents ?? 0), currency)}`
                        : owed
                          ? `is owed ${formatCents(seat.balance_cents ?? 0, currency)}`
                          : 'no expenses yet'}
                    </ThemedText>
                  </ThemedView>
                </Pressable>
              );
            })}
            <Pressable onPress={() => setChoice(NEW_SEAT)}>
              <ThemedView
                type={choice === NEW_SEAT ? 'backgroundSelected' : 'backgroundElement'}
                style={styles.seatRow}>
                <ThemedText>
                  {choice === NEW_SEAT ? '✓ ' : ''}I&apos;m someone new
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  not one of these
                </ThemedText>
              </ThemedView>
            </Pressable>
          </>
        )}

        <FormError message={error} />
        <PrimaryButton
          title="Join group"
          loading={claim.isPending}
          disabled={!canJoin}
          onPress={handleAccept}
        />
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
  content: {
    flexGrow: 1,
    maxWidth: MaxContentWidth,
    width: '100%',
    alignSelf: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.three,
  },
  center: {
    textAlign: 'center',
  },
  seatRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
});
