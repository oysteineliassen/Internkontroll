/** Dokumentkategorier (Dokumenter-fanen). */
export const DOC_CATEGORIES = ['Plantegning', 'Orienteringsplan', 'Brannkonsept', 'Styringsmatrise', 'Loggfil/konfig', 'FDV/datablad', 'Annet'];

/** Filtyper som er konfigurasjon/logg fra sentraler og verktøy. */
const CONFIG_EXT = /\.(xml|gfd|gfl|fepx|fep|bck|mdb|fsc|bz2|tar|ac|log|cfg|ini)$/i;

/**
 * Foreslår kategori ut fra filnavnet (rekkefølgen betyr noe: «orienteringsplan» før «plan»).
 * Returnerer null når ingenting passer – da velger brukeren selv.
 */
export function guessCategory(fileName: string): string | null {
  const n = fileName.toLowerCase().replace(/[_\-.]+/g, ' ');
  if (/orientering/.test(n)) return 'Orienteringsplan';
  if (/brann ?konsept|brannteknisk|brannstrategi|konsept/.test(n)) return 'Brannkonsept';
  if (/styrings? ?matrise|matrise|styring/.test(n)) return 'Styringsmatrise';
  if (/plantegning|tegning|plan\b|planløsning|etasjeplan/.test(n)) return 'Plantegning';
  if (/\bfdv\b|datablad|datasheet|produktblad|brukerveiledning|manual|monteringsanvisning|\bdokumentasjon\b/.test(n)) return 'FDV/datablad';
  if (/\blogg?\b|logg|hendelse|event|konfig|config|backup|sikkerhetskopi/.test(n) || CONFIG_EXT.test(fileName)) return 'Loggfil/konfig';
  return null;
}
