/** Logo: luk raširen u krila, strela i romb ranga na vrhu. Boje su iz teme (--accent, --bright), a senke su ista boja
 *  sa manjom neprozirnošću, pa znak prati temu bez posebnih verzija. `small` je za 40px i manje: bez tetive i senki,
 *  jer se na toj veličini slivaju. Ukras je (aria-hidden); ime aplikacije daje okolni tekst ili aria-label linka.
 *  Isti crteži su u index.html (boot ekran), web/public (favicon, ikonice) i docs/logo.svg: menjaju se zajedno. */
export function Logo({ size, small = false }: { size: number; small?: boolean }) {
  return (
    <svg className="logo" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      {small ? (
        <>
          <path className="logo-a" d="M21.63 30.78L23.19 25.07L24.61 19.77L21.69 15.28L14.50 17.20L3.50 31.00L0.50 54.00L10.00 40.00L19.00 31.60ZM54.00 40.00L63.50 54.00L60.50 31.00L49.50 17.20L42.31 15.28L39.39 19.77L40.81 25.07L42.37 30.78L45.00 31.60ZM26.67 22.93L23.98 32.80L21.60 41.20L19.14 49.60L16.60 58.00L28.98 50.36L30.09 28.20ZM47.40 58.00L44.86 49.60L43.21 44.00L42.00 39.80L39.64 31.40L37.33 22.93L33.91 28.20L35.02 50.36Z" />
          <path className="logo-b" d="M32.00 2.00L39.80 14.00L32.00 26.00L24.20 14.00Z" />
        </>
      ) : (
        // Delovi su u grupama zbog animacije na prijavi: spoljna grupa je stanje (.lg-*, prati unos), unutrašnja ulaz (.lg-in).
        <>
          <g className="lg-wl"><g className="lg-in">
            <path className="logo-a" opacity="0.8" d="M18.40 29.20L9.60 36.40L1.00 47.00L4.00 30.00L15.00 17.20L24.67 14.52L26.06 16.88L24.54 22.27L22.90 27.89Z" />
            <path className="logo-a" d="M16.60 23.40L7.00 34.00L1.00 47.00L4.00 30.00L15.00 17.20L24.67 14.52L26.06 16.88L24.89 21.07Z" />
          </g></g>
          <g className="lg-wr"><g className="lg-in">
            <path className="logo-a" opacity="0.64" d="M45.60 29.20L54.40 36.40L63.00 47.00L60.00 30.00L49.00 17.20L39.33 14.52L37.94 16.88L39.46 22.27L41.10 27.89Z" />
            <path className="logo-a" d="M47.40 23.40L57.00 34.00L63.00 47.00L60.00 30.00L49.00 17.20L39.33 14.52L37.94 16.88L39.11 21.07Z" />
          </g></g>
          <g className="lg-string"><path className="logo-a lg-in" d="M60.34 45.79L32.00 58.57L3.66 45.79L1.96 47.88L32.00 61.43L62.04 47.88Z" /></g>
          <g className="lg-arrow">
            <g className="lg-blades lg-in">
              <path className="logo-a" d="M26.11 24.05L25.04 27.72L23.94 31.40L22.04 37.53L20.07 43.65L18.85 47.33L17.60 51.00L29.44 44.92L30.53 24.44L27.47 19.27Z" />
              <path className="logo-a" opacity="0.64" d="M46.40 51.00L44.74 46.10L43.53 42.42L42.35 38.75L41.19 35.08L40.06 31.40L38.96 27.72L37.89 24.05L36.53 19.27L33.47 24.44L34.56 44.92Z" />
            </g>
            <g className="lg-gem lg-in">
              <path className="logo-b" d="M32.00 2.00L38.20 12.50L32.00 23.00L25.80 12.50Z" />
              <path className="logo-a" opacity="0.38" d="M38.20 12.50L32.00 2.00L32.00 23.00Z" />
            </g>
          </g>
        </>
      )}
    </svg>
  );
}
