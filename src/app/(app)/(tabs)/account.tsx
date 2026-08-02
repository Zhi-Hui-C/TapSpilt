import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/lib/auth-context';
import { useMyProfile, useUpdateDisplayName, useUpdateMyProfile } from '@/lib/queries/profile';
import { supabase } from '@/lib/supabase';

export default function AccountScreen() {
  const { session } = useSession();
  const { data: profile } = useMyProfile();
  const updateProfile = useUpdateMyProfile();
  const updateName = useUpdateDisplayName();

  const [venmo, setVenmo] = useState('');
  const [paypal, setPaypal] = useState('');
  const [cashapp, setCashapp] = useState('');
  const [saved, setSaved] = useState(false);

  // Display name
  const [name, setName] = useState('');
  const [nameSaved, setNameSaved] = useState(false);

  // Password change
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  async function handleSaveName() {
    setNameSaved(false);
    await updateName.mutateAsync(name.trim());
    setNameSaved(true);
  }

  async function handleChangePassword() {
    setPasswordError(null);
    setPasswordSaved(false);
    setChangingPassword(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setChangingPassword(false);
    if (error) {
      setPasswordError(error.message);
      return;
    }
    setNewPassword('');
    setPasswordSaved(true);
  }

  const isGuest = session?.user.is_anonymous ?? false;
  const [upgradeEmail, setUpgradeEmail] = useState('');
  const [upgradePassword, setUpgradePassword] = useState('');
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [upgradeDone, setUpgradeDone] = useState(false);
  const [upgrading, setUpgrading] = useState(false);

  async function handleUpgrade() {
    setUpgradeError(null);
    setUpgrading(true);
    // Converts the anonymous account to a permanent one, keeping all history.
    const { error } = await supabase.auth.updateUser({
      email: upgradeEmail.trim(),
      password: upgradePassword,
    });
    setUpgrading(false);
    if (error) {
      setUpgradeError(error.message);
      return;
    }
    setUpgradeDone(true);
  }

  // Prefill once the profile loads.
  useEffect(() => {
    if (profile) {
      setName(profile.display_name ?? '');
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
          <ThemedText themeColor="textSecondary">
            {isGuest ? 'Guest — no login yet' : session?.user.email}
          </ThemedText>

          {isGuest && (
            <>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
                CREATE A LOGIN
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                You&apos;re in as a guest on this device. Add an email + password to keep your
                groups and access them anywhere.
              </ThemedText>
              {upgradeDone ? (
                <ThemedText type="small" themeColor="textSecondary">
                  ✓ Login created. If asked, confirm via the email we sent.
                </ThemedText>
              ) : (
                <>
                  <ThemedTextInput
                    placeholder="Email"
                    autoCapitalize="none"
                    keyboardType="email-address"
                    autoComplete="email"
                    value={upgradeEmail}
                    onChangeText={setUpgradeEmail}
                  />
                  <ThemedTextInput
                    placeholder="Password (min 6 characters)"
                    secureTextEntry
                    autoComplete="new-password"
                    value={upgradePassword}
                    onChangeText={setUpgradePassword}
                  />
                  <FormError message={upgradeError} />
                  <PrimaryButton
                    title="Create login"
                    loading={upgrading}
                    disabled={!upgradeEmail.trim() || upgradePassword.length < 6}
                    onPress={handleUpgrade}
                  />
                </>
              )}
            </>
          )}

          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
            YOUR NAME
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            How you appear in every group you&apos;re in.
          </ThemedText>
          <ThemedTextInput placeholder="Display name" value={name} onChangeText={setName} />
          <FormError message={updateName.error ? updateName.error.message : null} />
          <PrimaryButton
            title={nameSaved ? 'Saved ✓' : 'Save name'}
            loading={updateName.isPending}
            disabled={!name.trim() || name.trim() === profile?.display_name}
            onPress={handleSaveName}
          />

          {!isGuest && (
            <>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
                CHANGE PASSWORD
              </ThemedText>
              <ThemedTextInput
                placeholder="New password (min 6 characters)"
                secureTextEntry
                autoComplete="new-password"
                value={newPassword}
                onChangeText={setNewPassword}
              />
              <FormError message={passwordError} />
              <PrimaryButton
                title={passwordSaved ? 'Password updated ✓' : 'Update password'}
                loading={changingPassword}
                disabled={newPassword.length < 6}
                onPress={handleChangePassword}
              />
            </>
          )}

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
