import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/lib/auth-context';
import { useMyProfile, useUpdateMyProfile } from '@/lib/queries/profile';
import { supabase } from '@/lib/supabase';

export default function AccountScreen() {
  const { session } = useSession();
  const { data: profile } = useMyProfile();
  const updateProfile = useUpdateMyProfile();

  const [venmo, setVenmo] = useState('');
  const [paypal, setPaypal] = useState('');
  const [cashapp, setCashapp] = useState('');
  const [saved, setSaved] = useState(false);

  // Prefill once the profile loads.
  useEffect(() => {
    if (profile) {
      setVenmo(profile.venmo_username ?? '');
      setPaypal(profile.paypal_username ?? '');
      setCashapp(profile.cashapp_cashtag ?? '');
    }
  }, [profile]);

  async function handleSave() {
    setSaved(false);
    await updateProfile.mutateAsync({
      venmo_username: venmo.trim() || null,
      paypal_username: paypal.trim() || null,
      cashapp_cashtag: cashapp.trim() || null,
    });
    setSaved(true);
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">Account</ThemedText>
          <ThemedText themeColor="textSecondary">{session?.user.email}</ThemedText>

          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
            PAYMENT HANDLES
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Friends who owe you money will see one-tap pay buttons with these. Payments happen in
            those apps — we only record them.
          </ThemedText>
          <ThemedTextInput
            placeholder="Venmo username (without @)"
            autoCapitalize="none"
            value={venmo}
            onChangeText={setVenmo}
          />
          <ThemedTextInput
            placeholder="PayPal.Me username"
            autoCapitalize="none"
            value={paypal}
            onChangeText={setPaypal}
          />
          <ThemedTextInput
            placeholder="Cash App cashtag (without $)"
            autoCapitalize="none"
            value={cashapp}
            onChangeText={setCashapp}
          />
          <FormError message={updateProfile.error ? updateProfile.error.message : null} />
          <PrimaryButton
            title={saved ? 'Saved ✓' : 'Save'}
            loading={updateProfile.isPending}
            onPress={handleSave}
          />

          <ThemedView style={styles.signOut}>
            <PrimaryButton title="Sign out" onPress={() => supabase.auth.signOut()} />
          </ThemedView>
        </ScrollView>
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
    width: '100%',
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.three,
    gap: Spacing.two,
  },
  sectionLabel: {
    paddingTop: Spacing.four,
  },
  signOut: {
    marginTop: 'auto',
    paddingTop: Spacing.five,
  },
});
