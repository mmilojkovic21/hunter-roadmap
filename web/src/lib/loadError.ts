import { ApiError } from "../api";

/** Poruka za grešku upita. `retry`: ponovni pokušaj može da pomogne (pad servera ili mreže), pa ide i dugme. */
export interface LoadError { title: string; text: string; retry: boolean }

/**
 * Prevodi grešku API-ja u rečenicu korisniku. Pad servera (5xx) i mreže nema tekst za korisnika („Internal Server
 * Error”), pa dobija svoju poruku; ostale greške (npr. validacija paketa) već nose opis na srpskom sa servera.
 */
export function describeError(error: unknown): LoadError {
  if (error instanceof ApiError) {
    if (error.status >= 500) {
      return { title: "Server trenutno ne odgovara", text: "Do sada sačuvan napredak je na serveru i nije izgubljen. Pokušaj ponovo za koji trenutak.", retry: true };
    }
    if (error.status === 429) return { title: "Previše zahteva odjednom", text: "Sačekaj malo, pa pokušaj ponovo.", retry: true };
    return { title: "Nije uspelo", text: error.message, retry: false };
  }
  // fetch baca TypeError kad zahtev nije ni stigao do servera (nema interneta, server ugašen).
  if (error instanceof TypeError) return { title: "Nema veze sa serverom", text: "Proveri internet, pa pokušaj ponovo.", retry: true };
  return { title: "Nešto nije u redu", text: "Pokušaj ponovo. Ako se ponovi, osveži stranu.", retry: true };
}
