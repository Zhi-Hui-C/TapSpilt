import { Platform, Share } from 'react-native';

/**
 * Share a link: native share sheet on mobile, clipboard on web.
 * Returns a short human message describing what happened.
 */
export async function shareLink(url: string, message: string): Promise<string> {
  if (Platform.OS === 'web') {
    await navigator.clipboard.writeText(url);
    return 'Link copied to clipboard';
  }
  await Share.share({ message: `${message}\n${url}` });
  return 'Share sheet opened';
}
