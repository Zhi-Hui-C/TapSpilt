import { Platform, Share } from 'react-native';

export type ShareResult = {
  url: string;
  /** Short human message describing what happened. */
  message: string;
  /** False when the URL still needs to be copied by hand. */
  copied: boolean;
};

/**
 * Share a link: native share sheet on mobile, clipboard on web.
 *
 * Never throws. Both `navigator.clipboard.writeText` and the native share
 * sheet require a live user gesture, but minting a link costs a network
 * round-trip that outlives that activation — so these calls fail with
 * NotAllowedError even though the user did tap. When that happens the link
 * itself is still perfectly good, so hand it back for the caller to display
 * rather than reporting a failure.
 */
export async function shareLink(url: string, message: string): Promise<ShareResult> {
  if (Platform.OS === 'web') {
    try {
      await navigator.clipboard.writeText(url);
      return { url, message: 'Link copied to clipboard', copied: true };
    } catch {
      return { url, message: 'Copy this link:', copied: false };
    }
  }
  try {
    await Share.share({ message: `${message}\n${url}` });
    return { url, message: 'Share sheet opened', copied: true };
  } catch {
    return { url, message: 'Copy this link:', copied: false };
  }
}
