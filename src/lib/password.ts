export type PasswordScore = 0 | 1 | 2 | 3 | 4;
export type PasswordStrength = { score: PasswordScore; label: string };

const LABELS = ['Very weak', 'Weak', 'Fair', 'Good', 'Strong'] as const;

/** Cheap, dependency-free strength estimate for a password-change UI. */
export function passwordStrength(pw: string): PasswordStrength {
  if (!pw) return { score: 0, label: LABELS[0] };
  let points = 0;
  if (pw.length >= 8) points++;
  if (pw.length >= 12) points++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) points++;
  if (/\d/.test(pw)) points++;
  if (/[^A-Za-z0-9]/.test(pw)) points++;
  const score = Math.min(points, 4) as PasswordScore;
  return { score, label: LABELS[score] };
}

/** Minimum bar we accept for a new password: at least 8 chars and "Fair". */
export function isAcceptablePassword(pw: string): boolean {
  return pw.length >= 8 && passwordStrength(pw).score >= 2;
}
