import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/lib/auth-context';
import { useClaimInvite, useInvitePreview } from '@/lib/queries/invites';

export const PENDING_INVITE_KEY = 'pendingInviteToken';

export default function JoinScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const { session, isLoading } = useSession();
  const preview = useInvitePreview(token);
  const claim = useClaimInvite();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');

  // Not signed in: stash the token, send them through auth; (app) layout
  // brings them back here once a session exists.
  useEffect(() => {
    if (!isLoading && !session && token) {
      AsyncStorage.setItem(PENDING_INVITE_KEY, token).then(() => router.replace('/sign-in'));
    }
  }, [isLoading, session, token, router]);

  async function handleAccept() {
    setError(null);
    try {
      const groupId = await claim.mutateAsync({ token: token!, displayName: name });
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

  return (
    <ThemedView style={styles.container}>
      <ThemedView style={styles.content}>
        {preview.error ? (
          <>
            <ThemedText type="subtitle" style={styles.center}>
              😕
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.center}>
              {preview.error.message}
            </ThemedText>
            <PrimaryButton title="Go home" onPress={() => router.replace('/')} />
          </>
        ) : (
          <>
            <ThemedText type="subtitle" style={styles.center}>
              {preview.data?.group_emoji ?? '💸'} {preview.data?.group_name}
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.center}>
              {preview.data?.inviter_name} invited you
              {preview.data?.seat_name ? ` to take over "${preview.data.seat_name}"` : ''}.
            </ThemedText>
            <ThemedTextInput
              placeholder="Your name (how the group sees you)"
              autoComplete="name"
              value={name}
              onChangeText={setName}
            />
            <FormError message={error} />
            <PrimaryButton
              title="Join group"
              loading={claim.isPending}
              disabled={!name.trim()}
              onPress={handleAccept}
            />
            <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
              You&apos;ll take one of the open seats in this group.
            </ThemedText>
          </>
        )}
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
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  center: {
    textAlign: 'center',
  },
});
