import { ApiError } from "../api";
import { tr } from "./i18n";

/** Poruka za grešku upita. `retry`: ponovni pokušaj može da pomogne (pad servera ili mreže), pa ide i dugme. */
export interface LoadError { title: string; text: string; retry: boolean }

/**
 * Prevodi grešku API-ja u rečenicu korisniku. Pad servera (5xx) i mreže nema tekst za korisnika („Internal Server
 * Error”), pa dobija svoju poruku; ostale greške (npr. validacija paketa) već nose opis na srpskom sa servera.
 */
export function describeError(error: unknown): LoadError {
  if (error instanceof ApiError) {
    if (error.status >= 500) {
      return { title: tr("Server trenutno ne odgovara", "The server isn't responding"), text: tr("Do sada sačuvan napredak je na serveru i nije izgubljen. Pokušaj ponovo za koji trenutak.", "Your saved progress is on the server and isn't lost. Try again in a moment."), retry: true };
    }
    if (error.status === 429) return { title: tr("Previše zahteva odjednom", "Too many requests"), text: tr("Sačekaj malo, pa pokušaj ponovo.", "Wait a moment, then try again."), retry: true };
    return { title: tr("Nije uspelo", "That didn't work"), text: error.message, retry: false };
  }
  // fetch baca TypeError kad zahtev nije ni stigao do servera (nema interneta, server ugašen).
  if (error instanceof TypeError) return { title: tr("Nema veze sa serverom", "No connection to the server"), text: tr("Proveri internet, pa pokušaj ponovo.", "Check your internet connection, then try again."), retry: true };
  return { title: tr("Nešto nije u redu", "Something went wrong"), text: tr("Pokušaj ponovo. Ako se ponovi, osveži stranu.", "Try again. If it keeps happening, refresh the page."), retry: true };
}
