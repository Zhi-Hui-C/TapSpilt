/** Parse user-typed amount text ("12.34", "$1,200.5") into integer cents. */
export function parseAmountToCents(text: string): number | null {
  const cleaned = text.trim().replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  return parseInt(whole, 10) * 100 + parseInt((frac + '00').slice(0, 2), 10);
}

/** Format integer cents as a currency string, e.g. 1234 → "$12.34". */
export function formatCents(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
    }).format(cents / 100);
  } catch {
    // Unknown currency code — fall back to a plain rendering.
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}
