/**
 * Payment deep links: we never move money ourselves. These build prefilled
 * links into the user's payment app; the payment happens there and we record
 * the settlement afterwards.
 */

export type PaymentHandles = {
  venmo_username: string | null;
  paypal_username: string | null;
  cashapp_cashtag: string | null;
};

export type PaymentLink = { label: string; url: string };

export function buildPaymentLinks(
  handles: PaymentHandles | null | undefined,
  amountCents: number,
  note: string
): PaymentLink[] {
  if (!handles) return [];
  const amount = (amountCents / 100).toFixed(2);
  const links: PaymentLink[] = [];

  if (handles.venmo_username) {
    const user = handles.venmo_username.replace(/^@/, '');
    links.push({
      label: 'Venmo',
      url: `https://venmo.com/${encodeURIComponent(user)}?txn=pay&amount=${amount}&note=${encodeURIComponent(note)}`,
    });
  }
  if (handles.paypal_username) {
    links.push({
      label: 'PayPal',
      url: `https://paypal.me/${encodeURIComponent(handles.paypal_username)}/${amount}`,
    });
  }
  if (handles.cashapp_cashtag) {
    const tag = handles.cashapp_cashtag.replace(/^\$/, '');
    links.push({
      label: 'Cash App',
      url: `https://cash.app/$${encodeURIComponent(tag)}/${amount}`,
    });
  }
  return links;
}
