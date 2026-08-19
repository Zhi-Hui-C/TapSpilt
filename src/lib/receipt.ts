import * as ImagePicker from 'expo-image-picker';

import { supabase } from '@/lib/supabase';

export type ScannedLineItem = { description: string; amount_cents: number };

export type ScannedReceipt = {
  merchant: string;
  expense_date: string;
  currency: string;
  subtotal_cents: number;
  tax_cents: number;
  tip_cents: number;
  total_cents: number;
  category: string;
  line_items: ScannedLineItem[];
};

/**
 * Hand a freshly scanned receipt to the next screen.
 *
 * The picker has to open from inside the tap that asked for it — browsers only
 * allow a file dialog while a user gesture is live, and code that runs after a
 * route change no longer qualifies. So the chooser scans first and parks the
 * result here, rather than serialising a whole receipt through route params.
 */
let stashed: ScannedReceipt | null = null;

export function stashScannedReceipt(receipt: ScannedReceipt): void {
  stashed = receipt;
}

/** Reads once — a second call returns null, so a remount can't re-apply it. */
export function takeScannedReceipt(): ScannedReceipt | null {
  const receipt = stashed;
  stashed = null;
  return receipt;
}

/**
 * Let the user pick/take a receipt photo and send it to the scan-receipt
 * Edge Function. Returns null if the user cancels.
 */
export async function pickAndScanReceipt(
  source: 'camera' | 'library'
): Promise<ScannedReceipt | null> {
  const permission =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Permission to access the camera/photos was denied');
  }

  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync({ base64: true, quality: 0.4 })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          base64: true,
          quality: 0.4,
        });

  if (result.canceled || !result.assets?.[0]?.base64) {
    return null;
  }

  const asset = result.assets[0];
  const { data, error } = await supabase.functions.invoke('scan-receipt', {
    body: { image: asset.base64, mediaType: asset.mimeType ?? 'image/jpeg' },
  });
  if (error) {
    // supabase-js reports a non-2xx as a generic "non-2xx status code" error;
    // dig out the function's own { error } message so the user sees the real cause.
    const ctx = (error as { context?: Response }).context;
    let detail: string | null = null;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = await ctx.json();
        detail = typeof body?.error === 'string' ? body.error : null;
      } catch {
        // body unreadable — fall back to the generic message
      }
    }
    throw new Error(detail ?? error.message);
  }
  if (data?.error) throw new Error(data.error);

  return data.receipt as ScannedReceipt;
}
