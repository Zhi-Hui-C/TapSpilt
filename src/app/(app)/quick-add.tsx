import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FormError } from '@/components/form';
import { ThemedView } from '@/components/themed-view';
import { ActionCard } from '@/components/ui/action-card';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { pickAndScanReceipt, stashScannedReceipt } from '@/lib/receipt';

/**
 * "How do you want to add it?" — the fork between the three composers.
 *
 * Scanning happens HERE, inside the tap, because the OS/browser only opens a
 * picker while the gesture is still live. The destination screen then collects
 * the result via `takeScannedReceipt`.
 */
export default function AddExpenseScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [scanning, setScanning] = useState<'camera' | 'library' | null>(null);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  async function handleScan(source: 'camera' | 'library') {
    setError(null);
    setScanning(source);
    try {
      const receipt = await pickAndScanReceipt(source);
      if (!receipt) return; // cancelled — stay on the chooser
      stashScannedReceipt(receipt);
      // Itemised: a scan gives us line items, so go straight to splitting them.
      router.replace('/itemized-bill');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not scan the receipt');
    } finally {
      setScanning(null);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <View style={[styles.grabber, { backgroundColor: theme.border }]} />

        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={[styles.title, { color: theme.text }]}>Add an expense</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              How do you want to add it?
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={close}
            hitSlop={8}
            style={({ pressed }) => [
              styles.close,
              { backgroundColor: theme.backgroundSelected },
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.closeGlyph, { color: theme.text }]}>✕</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <ActionCard
            glyph="📷"
            tint="peach"
            title={scanning === 'camera' ? 'Scanning…' : 'Scan a receipt'}
            subtitle="Point your camera at any receipt"
            chevron
            disabled={scanning !== null}
            onPress={() => handleScan('camera')}
          />
          <ActionCard
            glyph="🖼️"
            tint="lavender"
            title={scanning === 'library' ? 'Scanning…' : 'Upload a receipt'}
            subtitle="Pick from your photo library"
            chevron
            disabled={scanning !== null}
            onPress={() => handleScan('library')}
          />
          <ActionCard
            glyph="✏️"
            tint="green"
            title="Enter manually"
            subtitle="Type in the details yourself"
            chevron
            disabled={scanning !== null}
            onPress={() => router.replace('/new-bill')}
          />

          {scanning && <ActivityIndicator color={theme.accent} style={styles.loader} />}
          <FormError message={error} />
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
    paddingTop: Spacing.two,
  },
  grabber: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: Radius.pill,
    marginBottom: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 20,
  },
  close: {
    width: 40,
    height: 40,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeGlyph: {
    fontSize: 17,
    lineHeight: 20,
    fontWeight: '500',
  },
  body: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
    gap: Spacing.two,
  },
  loader: {
    paddingTop: Spacing.three,
  },
  pressed: {
    opacity: 0.6,
  },
});
