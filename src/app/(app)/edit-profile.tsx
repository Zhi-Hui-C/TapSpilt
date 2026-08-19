import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { FormError, PrimaryButton, ThemedTextInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SectionLabel } from '@/components/ui/list';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/lib/auth-context';
import { useMyProfile, useUpdateDisplayName } from '@/lib/queries/profile';
import { supabase } from '@/lib/supabase';

export default function EditProfileScreen() {
  const { session } = useSession();
  const { data: profile } = useMyProfile();
  const updateName = useUpdateDisplayName();

  const [name, setName] = useState('');
  const [nameSaved, setNameSaved] = useState(false);

  const isGuest = session?.user.is_anonymous ?? false;
  const [upgradeEmail, setUpgradeEmail] = useState('');
  const [upgradePassword, setUpgradePassword] = useState('');
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [upgradeDone, setUpgradeDone] = useState(false);
  const [upgrading, setUpgrading] = useState(false);

  useEffect(() => {
    if (profile) setName(profile.display_name ?? '');
  }, [profile]);

  async function handleSaveName() {
    setNameSaved(false);
    await updateName.mutateAsync(name.trim());
    setNameSaved(true);
  }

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

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <SectionLabel>Your name</SectionLabel>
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

        {isGuest && (
          <>
            <SectionLabel style={styles.laterSection}>Create a login</SectionLabel>
            <ThemedText type="small" themeColor="textSecondary">
              You&apos;re in as a guest on this device. Add an email + password to keep your groups
              and access them anywhere.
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
  laterSection: {
    paddingTop: Spacing.four,
  },
});
