import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useMyProfile, useUpdateMyProfile } from '@/lib/queries/profile';

export default function PaymentMethodsScreen() {
  const { data: profile } = useMyProfile();
  const updateProfile = useUpdateMyProfile();

  const [venmo, setVenmo] = useState('');
  const [paypal, setPaypal] = useState('');
  const [cashapp, setCashapp] = useState('');
  const [saved, setSaved] = useState(false);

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
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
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
    paddingBottom: Spacing.five,
    gap: Spacing.three,
  },
});
