/**
 * Poruke za greške prijave i registracije. Identity vraća kodove na engleskom (ValidationProblem ključevi,
 * ili `detail` kod prijave), a UI je na srpskom, pa se prevodi po kodu, ne po tekstu poruke.
 */
const MESSAGES: Record<string, string> = {
  Failed: "Pogrešan email ili lozinka.",
  LockedOut: "Nalog je privremeno zaključan posle više pogrešnih pokušaja. Pokušaj ponovo za nekoliko minuta.",
  NotAllowed: "Prijava trenutno nije dozvoljena za ovaj nalog.",
  DuplicateUserName: "Nalog sa ovim email-om već postoji.",
  DuplicateEmail: "Nalog sa ovim email-om već postoji.",
  InvalidEmail: "Email nije ispravan.",
  InvalidUserName: "Email nije ispravan.",
  PasswordTooShort: "Lozinka mora imati bar 8 znakova.",
  // Javna instanca (faza 4, AuthGuards u API-ju)
  RegistrationClosed: "Registracija novih naloga je trenutno zatvorena.",
  TooManyRequests: "Previše pokušaja sa ove adrese. Sačekaj malo pa pokušaj ponovo.",
};

export function authErrorMessage(status: number, codes: string[]): string {
  for (const code of codes) {
    // DuplicateUserName i DuplicateEmail stižu zajedno; dovoljna je jedna poruka.
    if (MESSAGES[code]) return MESSAGES[code];
  }
  if (status === 401) return MESSAGES.Failed;
  if (status === 429) return MESSAGES.TooManyRequests;
  return "Sistem nije odgovorio. Pokušaj ponovo.";
}
