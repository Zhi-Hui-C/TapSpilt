import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/lib/auth-context';
import { isAcceptablePassword, passwordStrength } from '@/lib/password';
import { supabase } from '@/lib/supabase';

const STRENGTH_COLORS = ['#e5484d', '#e5484d', '#f5a623', '#2f9e44', '#2f9e44'];

export default function ChangePasswordScreen() {
  const router = useRouter();
  const { session } = useSession();

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const strength = passwordStrength(next);
  const matches = confirm.length > 0 && next === confirm;
  const canSubmit =
    !!current && isAcceptablePassword(next) && matches && next !== current;

  async function handleSubmit() {
    setError(null);
    setBusy(true);
    try {
      const email = session?.user.email;
      if (!email) throw new Error('No email on this account');

      // Re-authenticate: verify the CURRENT password before allowing a change.
      // (Supabase's updateUser alone doesn't require it.)
      const { error: reauthError } = await supabase.auth.signInWithPassword({
        email,
        password: current,
      });
      if (reauthError) {
        throw new Error('Your current password is incorrect');
      }

      const { error: updateError } = await supabase.auth.updateUser({ password: next });
      if (updateError) throw updateError;

      // Security: revoke sessions on other devices (keeps this one).
      await supabase.auth.signOut({ scope: 'others' });

      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change password');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <ThemedView style={styles.container}>
        <ThemedView style={styles.doneContent}>
          <ThemedText type="subtitle" style={styles.center}>
            ✓ Password changed
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.center}>
            You&apos;ve been signed out on any other devices. Use your new password next time.
          </ThemedText>
          <PrimaryButton title="Done" onPress={() => router.back()} />
        </ThemedView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ThemedTextInput
          placeholder="Current password"
          secureTextEntry={!show}
          autoComplete="current-password"
          value={current}
          onChangeText={setCurrent}
        />

        <ThemedTextInput
          placeholder="New password"
          secureTextEntry={!show}
          autoComplete="new-password"
          value={next}
          onChangeText={setNext}
        />

        {/* strength meter */}
        {next.length > 0 && (
          <ThemedView style={styles.meterRow}>
            <View style={styles.meterTrack}>
              {[0, 1, 2, 3].map((i) => (
                <View
                  key={i}
                  style={[
                    styles.meterSegment,
                    {
                      backgroundColor:
                        i < strength.score ? STRENGTH_COLORS[strength.score] : '#8883',
                    },
                  ]}
                />
              ))}
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              {strength.label}
            </ThemedText>
          </ThemedView>
        )}

        <ThemedTextInput
          placeholder="Confirm new password"
          secureTextEntry={!show}
          autoComplete="new-password"
          value={confirm}
          onChangeText={setConfirm}
        />

        {confirm.length > 0 && !matches && (
          <ThemedText type="small" style={styles.mismatch}>
            Passwords don&apos;t match
          </ThemedText>
        )}

        <Pressable onPress={() => setShow((s) => !s)} hitSlop={Spacing.two}>
          <ThemedText type="link" themeColor="textSecondary">
            {show ? 'Hide passwords' : 'Show passwords'}
          </ThemedText>
        </Pressable>

        <ThemedText type="small" themeColor="textSecondary">
          Use at least 8 characters. Mixing upper/lowercase, a number, and a symbol makes it
          stronger.
        </ThemedText>

        <FormError message={error} />
        <PrimaryButton
          title="Change password"
          loading={busy}
          disabled={!canSubmit}
          onPress={handleSubmit}
        />
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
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
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    gap: Spacing.three,
  },
  doneContent: {
    flex: 1,
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  center: {
    textAlign: 'center',
  },
  meterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  meterTrack: {
    flexDirection: 'row',
    gap: Spacing.half,
    flex: 1,
  },
  meterSegment: {
    flex: 1,
    height: 6,
    borderRadius: 3,
  },
  mismatch: {
    color: '#e5484d',
  },
});
