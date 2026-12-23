import { tr } from "./i18n";

/**
 * Poruke za greške prijave i registracije. Identity vraća kodove na engleskom (ValidationProblem ključevi,
 * ili `detail` kod prijave), a UI ima svoj jezik, pa se prevodi po kodu, ne po tekstu poruke.
 */
const MESSAGES: Record<string, string> = {
  Failed: tr("Pogrešan email ili lozinka.", "Wrong email or password."),
  LockedOut: tr("Nalog je privremeno zaključan posle više pogrešnih pokušaja. Pokušaj ponovo za nekoliko minuta.", "The account is temporarily locked after several failed attempts. Try again in a few minutes."),
  NotAllowed: tr("Prijava trenutno nije dozvoljena za ovaj nalog.", "Sign-in is currently not allowed for this account."),
  DuplicateUserName: tr("Nalog sa ovim email-om već postoji.", "An account with this email already exists."),
  DuplicateEmail: tr("Nalog sa ovim email-om već postoji.", "An account with this email already exists."),
  InvalidEmail: tr("Email nije ispravan.", "The email address isn't valid."),
  InvalidUserName: tr("Email nije ispravan.", "The email address isn't valid."),
  PasswordTooShort: tr("Lozinka mora imati bar 8 znakova.", "The password must be at least 8 characters long."),
  // Javna instanca (faza 4, AuthGuards u API-ju)
  RegistrationClosed: tr("Registracija novih naloga je trenutno zatvorena.", "Registration is currently closed."),
  TooManyRequests: tr("Previše pokušaja sa ove adrese. Sačekaj malo pa pokušaj ponovo.", "Too many attempts from this address. Wait a moment, then try again."),
};

export function authErrorMessage(status: number, codes: string[]): string {
  for (const code of codes) {
    // DuplicateUserName i DuplicateEmail stižu zajedno; dovoljna je jedna poruka.
    if (MESSAGES[code]) return MESSAGES[code];
  }
  if (status === 401) return MESSAGES.Failed;
  if (status === 429) return MESSAGES.TooManyRequests;
  return tr("Sistem nije odgovorio. Pokušaj ponovo.", "The system didn't respond. Try again.");
}
