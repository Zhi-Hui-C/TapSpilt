import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { BottomTabInset, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/auth-context';
import { useMyProfile, useUpdateDisplayName, useUpdateMyProfile } from '@/lib/queries/profile';
import { supabase } from '@/lib/supabase';

export default function AccountScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { session } = useSession();
  const { data: profile } = useMyProfile();
  const updateProfile = useUpdateMyProfile();
  const updateName = useUpdateDisplayName();

  const [venmo, setVenmo] = useState('');
  const [paypal, setPaypal] = useState('');
  const [cashapp, setCashapp] = useState('');
  const [saved, setSaved] = useState(false);

  const [name, setName] = useState('');
  const [nameSaved, setNameSaved] = useState(false);

  async function handleSaveName() {
    setNameSaved(false);
    await updateName.mutateAsync(name.trim());
    setNameSaved(true);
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

  const avatarName = profile?.display_name || session?.user.email || 'You';

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Avatar name={avatarName} size={56} />
            <View style={styles.headerText}>
              <ThemedText type="subtitle">Me</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {isGuest ? 'Guest — no login yet' : session?.user.email}
              </ThemedText>
            </View>
          </View>

          {isGuest && (
            <>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
                CREATE A LOGIN
              </ThemedText>
              <Card style={styles.section}>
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
              </Card>
            </>
          )}

          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
            YOUR NAME
          </ThemedText>
          <Card style={styles.section}>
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
          </Card>

          {!isGuest && (
            <>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
                SECURITY
              </ThemedText>
              <Card style={styles.section}>
                <PrimaryButton
                  title="Change password"
                  onPress={() => router.push('/change-password')}
                />
              </Card>
            </>
          )}

          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
            PAYMENT HANDLES
          </ThemedText>
          <Card style={styles.section}>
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
          </Card>

          <Pressable
            onPress={() => supabase.auth.signOut()}
            style={({ pressed }) => [
              styles.signOut,
              { borderColor: theme.border },
              pressed && styles.pressed,
            ]}>
            <ThemedText type="smallBold" style={{ color: theme.negative }}>
              Sign out
            </ThemedText>
          </Pressable>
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
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.two,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingBottom: Spacing.two,
  },
  headerText: {
    flex: 1,
    gap: Spacing.half,
  },
  label: {
    letterSpacing: 1,
    paddingTop: Spacing.three,
  },
  section: {
    gap: Spacing.two,
  },
  signOut: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
    marginTop: Spacing.five,
  },
  pressed: {
    opacity: 0.6,
  },
});
