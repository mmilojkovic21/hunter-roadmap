/** Rangovi lozinke, kao rangovi lovca: E je najslabiji, S najjači. */
export const PASSWORD_RANKS = ["E", "D", "C", "B", "A", "S"] as const;
export type PasswordRank = (typeof PASSWORD_RANKS)[number];

/**
 * Rang lozinke za traku na registraciji (samo savet korisniku; server proverava samo dužinu ≥ 8, po NIST-u).
 * Dužina vredi najviše (8, 12, 16 znakova), a raznovrsnost znakova dodaje po stepen.
 * Kraća od 8 nema rang, jer je server odbija. Vraća broj osvetljenih segmenata (0–6) i slovo.
 */
export function passwordRank(password: string): { segments: number; rank: PasswordRank | null } {
  if (password.length < 8) return { segments: 0, rank: null };
  let score = 1;
  if (password.length >= 12) score++;
  if (password.length >= 16) score++;
  if (/[a-zšđčćž]/.test(password) && /[A-ZŠĐČĆŽ]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^\p{L}\p{N}]/u.test(password)) score++;
  const segments = Math.min(score, PASSWORD_RANKS.length);
  return { segments, rank: PASSWORD_RANKS[segments - 1] };
}
