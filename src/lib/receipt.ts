import * as ImagePicker from 'expo-image-picker';

import { supabase } from '@/lib/supabase';

export type ScannedLineItem = { description: string; amount_cents: number };

export type ScannedReceipt = {
  merchant: string;
  expense_date: string;
  currency: string;
  total_cents: number;
  category: string;
  line_items: ScannedLineItem[];
};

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
  if (error) throw error;
  if (data?.error) throw new Error(data.error);

  return data.receipt as ScannedReceipt;
}
