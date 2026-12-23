/**
 * Koliko je zategnuta tetiva logoa na prijavi (0–1): prati koliko je forma popunjena, pola email, pola lozinka.
 * Gleda se samo dužina unosa, i to do granice, da zategnutost ne odaje dužinu dugačke lozinke.
 */
export function bowPull(email: string, password: string): number {
  const part = (s: string, full: number) => Math.min(s.trim().length / full, 1) / 2;
  return part(email, 14) + part(password, 8);
}
