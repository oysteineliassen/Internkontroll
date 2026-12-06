/**
 * Én CSV-celle. Verdier som starter med = + - @ tab eller CR får en ' foran,
 * slik at Excel ikke tolker fritekst (f.eks. et avvik) som en formel.
 */
export function csvCell(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
