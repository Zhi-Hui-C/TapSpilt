import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { formatCents } from '@/lib/money';
import { useClaimInvite, useInvitePreview, useInviteSeats } from '@/lib/queries/invites';
import { supabase } from '@/lib/supabase';

const NEW_SEAT = '__new__';

export default function JoinScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { session, isLoading } = useSession();
  const preview = useInvitePreview(token);
  const seats = useInviteSeats(token);
  const claim = useClaimInvite();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [joining, setJoining] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);

  const isSeatInvite = !!preview.data?.seat_name;
  const currency = preview.data?.group_currency ?? 'USD';
  const openSeats = seats.data ?? [];

  useEffect(() => {
    if (preview.data?.seat_name) {
      setName((current) => current || preview.data!.seat_name!);
    }
  }, [preview.data?.seat_name]);

  async function handleAccept() {
    setError(null);
    setJoining(true);
    try {
      // Guests join without an account: create an anonymous session on the fly.
      if (!session) {
        const { error: anonError } = await supabase.auth.signInAnonymously({
          options: { data: { display_name: name.trim() } },
        });
        if (anonError) {
          throw new Error(
            anonError.message.includes('disabled')
              ? 'Guest joining is not enabled yet. (Enable Anonymous sign-ins in Supabase.)'
              : anonError.message
          );
        }
      }
      const memberId = !isSeatInvite && choice && choice !== NEW_SEAT ? choice : undefined;
      const groupId = await claim.mutateAsync({ token: token!, displayName: name, memberId });
      router.replace(`/group/${groupId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join the group');
    } finally {
      setJoining(false);
    }
  }

  if (isLoading || preview.isLoading) {
    return (
      <ThemedView style={styles.loading}>
        <ActivityIndicator color={theme.accent} />
      </ThemedView>
    );
  }

  if (preview.error) {
    return (
      <ThemedView style={styles.container}>
        <ThemedView style={styles.centerContent}>
          <ThemedText style={styles.bigEmoji}>😕</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.center}>
            {preview.error.message}
          </ThemedText>
          <PrimaryButton title="Go home" onPress={() => router.replace('/')} />
        </ThemedView>
      </ThemedView>
    );
  }

  const needsChoice = !isSeatInvite && openSeats.length > 0;
  const isNewChoice = choice === NEW_SEAT;
  // Once a real seat is picked we join AS that seat (its name) — the name box is
  // only for a seat invite or a genuinely new person, so seat vs name can't clash.
  const showNameInput = isSeatInvite || !needsChoice || isNewChoice;
  // Steer a "new" joiner back to their existing seat instead of duplicating it.
  const duplicateSeat = isNewChoice
    ? openSeats.find(
        (s) => s.display_name.trim().toLowerCase() === name.trim().toLowerCase() && !!name.trim()
      )
    : undefined;
  const canJoin = needsChoice
    ? choice !== null && (!isNewChoice || !!name.trim())
    : !!name.trim();

  const seatStatus = (balanceCents: number): { text: string; color: string } =>
    balanceCents < 0
      ? { text: `owes ${formatCents(-balanceCents, currency)}`, color: theme.negative }
      : balanceCents > 0
        ? { text: `is owed ${formatCents(balanceCents, currency)}`, color: theme.positive }
        : { text: 'all settled', color: theme.textSecondary };

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <Avatar emoji={preview.data?.group_emoji ?? '💸'} size={64} />
          <ThemedText type="subtitle" style={styles.center}>
            {preview.data?.group_name}
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.center}>
            {preview.data?.inviter_name} invited you
            {isSeatInvite ? ` to take over "${preview.data?.seat_name}"` : ''}.
          </ThemedText>
        </View>

        {needsChoice && (
          <>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
              WHICH ONE IS YOU?
            </ThemedText>
            {openSeats.map((seat) => {
              const selected = choice === seat.member_id;
              const status = seatStatus(seat.balance_cents ?? 0);
              return (
                <Card
                  key={seat.member_id}
                  onPress={() => {
                    setChoice(seat.member_id);
                    setName(seat.display_name);
                  }}
                  style={StyleSheet.flatten([styles.seat, selected && { borderColor: theme.accent }])}>
                  <View style={styles.seatInner}>
                    <Avatar name={seat.display_name} size={40} />
                    <View style={styles.seatInfo}>
                      <ThemedText numberOfLines={1}>{seat.display_name}</ThemedText>
                      <ThemedText type="small" style={{ color: status.color }}>
                        {status.text}
                      </ThemedText>
                    </View>
                    {selected && (
                      <ThemedText type="smallBold" style={{ color: theme.accent }}>
                        ✓
                      </ThemedText>
                    )}
                  </View>
                </Card>
              );
            })}

            <ThemedText type="small" themeColor="textSecondary" style={styles.orLine}>
              Not one of them?
            </ThemedText>
            <Card
              onPress={() => {
                setChoice(NEW_SEAT);
                setName('');
              }}
              style={StyleSheet.flatten([
                styles.seat,
                isNewChoice && { borderColor: theme.accent },
              ])}>
              <View style={styles.seatInner}>
                <Avatar name={name || '+'} size={40} />
                <View style={styles.seatInfo}>
                  <ThemedText>I&apos;m not on the list</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    join as a new person
                  </ThemedText>
                </View>
                {isNewChoice && (
                  <ThemedText type="smallBold" style={{ color: theme.accent }}>
                    ✓
                  </ThemedText>
                )}
              </View>
            </Card>
          </>
        )}

        {showNameInput && (
          <>
            <ThemedTextInput
              placeholder={isNewChoice ? 'Your name' : 'Your name (how the group sees you)'}
              autoComplete="name"
              value={name}
              onChangeText={setName}
            />
            {duplicateSeat && (
              <ThemedText type="small" style={{ color: theme.negative }}>
                There&apos;s already a spot for “{duplicateSeat.display_name}” above — pick it
                instead of adding a duplicate.
              </ThemedText>
            )}
          </>
        )}

        <FormError message={error} />
        <PrimaryButton
          title={needsChoice && choice && !isNewChoice ? `Join as ${name}` : 'Join group'}
          loading={joining || claim.isPending}
          disabled={!canJoin}
          onPress={handleAccept}
        />
        {!session && (
          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            No account needed — join as a guest now, add a login later to keep your history.
          </ThemedText>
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
  centerContent: {
    flex: 1,
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  hero: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingBottom: Spacing.two,
  },
  center: {
    textAlign: 'center',
  },
  bigEmoji: {
    fontSize: 40,
    textAlign: 'center',
  },
  label: {
    letterSpacing: 1,
    paddingTop: Spacing.one,
  },
  orLine: {
    paddingTop: Spacing.two,
  },
  seat: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderWidth: 1,
  },
  seatInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  seatInfo: {
    flex: 1,
    gap: Spacing.half,
  },
});
