import { Link } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { supabase } from '@/lib/supabase';

export default function SignUpScreen() {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);

  async function handleSignUp() {
    setError(null);
    setSubmitting(true);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        // Lands in raw_user_meta_data — the DB trigger uses it for the profile.
        data: { display_name: displayName.trim() },
      },
    });
    setSubmitting(false);
    if (signUpError) {
      setError(signUpError.message);
      return;
    }
    // With email confirmation enabled, sign-up succeeds but there's no session
    // until the user clicks the link in their inbox.
    if (!data.session) {
      setAwaitingConfirmation(true);
    }
    // With a session, the route guard flips to the app automatically.
  }

  if (awaitingConfirmation) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          <ThemedView style={styles.form}>
            <ThemedText type="subtitle" style={styles.heading}>
              Check your email
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.heading}>
              We sent a confirmation link to {email.trim()}. Click it, then come back and sign in.
            </ThemedText>
            <Link href="/sign-in" style={styles.switchLink}>
              <ThemedText type="linkPrimary">Back to sign in</ThemedText>
            </Link>
          </ThemedView>
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.form}>
          <ThemedText type="subtitle" style={styles.heading}>
            Create account
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.heading}>
            Split bills, not friendships
          </ThemedText>

          <ThemedTextInput
            placeholder="Display name"
            autoComplete="name"
            value={displayName}
            onChangeText={setDisplayName}
          />
          <ThemedTextInput
            placeholder="Email"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
          <ThemedTextInput
            placeholder="Password (min 6 characters)"
            secureTextEntry
            autoComplete="new-password"
            value={password}
            onChangeText={setPassword}
            onSubmitEditing={handleSignUp}
          />

          <FormError message={error} />

          <PrimaryButton
            title="Create account"
            loading={submitting}
            disabled={!displayName.trim() || !email.trim() || password.length < 6}
            onPress={handleSignUp}
          />

          <Link href="/sign-in" style={styles.switchLink}>
            <ThemedText type="link" themeColor="textSecondary">
              Already have an account?{' '}
            </ThemedText>
            <ThemedText type="linkPrimary">Sign in</ThemedText>
          </Link>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  safeArea: {
    flex: 1,
    maxWidth: MaxContentWidth,
    justifyContent: 'center',
  },
  form: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
    justifyContent: 'center',
  },
  heading: {
    textAlign: 'center',
  },
  switchLink: {
    textAlign: 'center',
  },
});
