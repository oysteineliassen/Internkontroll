/**
 * Innlesing fra sentralfil (Beta): felles resultat for alle formatene.
 * Leses lokalt i nettleseren – filen sendes ingen steder. Tilgangskoder leses aldri.
 */
export interface PanelInfo {
  fabrikat?: string;
  sentraltype?: string;
  programvareversjon?: string;
  antall_sloyfer?: string;
  antall_detektorer?: string;
  antall_manuelle?: string;
}
/** Rad i detektorlisten (samme nøkler som malen: sløyfe, adresse, type, sone, plassering). */
export interface ImportedDetector { sloyfe: string; adresse: string; type: string; sone: string; plassering: string }
/** Rad i «Styringer» (styring, adresse, utløses av). */
export interface ImportedControl { styring: string; adresse: string; utlost_av: string }

export interface PanelImport {
  /** Formatet som ble gjenkjent, f.eks. «AutroPrime (Config.xml)». */
  format: string;
  /** Anleggsnavn fra filen (bare til visning). */
  site?: string;
  panel: PanelInfo;
  detectors: ImportedDetector[];
  controls: ImportedControl[];
  /** Ting brukeren bør vite (f.eks. «typer mangler i filen»). */
  notes: string[];
}

/** Typer i detektorlisten (samme valg som malen). */
export type DetType = 'Røyk' | 'Varme' | 'Multi' | 'Flamme' | 'Linjedetektor' | 'Aspirasjon' | 'Manuell melder' | 'Annet' | '';

export const pad3 = (n: number | string) => String(n).padStart(3, '0');
export const addr = (loop: number | string, a: number | string) => `${loop}.${pad3(a)}`;
export const clean = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Teller detektorer og manuelle meldere for skjemaet «Brannalarmsentral». */
export function withCounts(p: PanelImport): PanelImport {
  const manual = p.detectors.filter((d) => d.type === 'Manuell melder').length;
  const loops = new Set(p.detectors.map((d) => d.sloyfe).filter(Boolean)).size;
  return {
    ...p,
    panel: {
      ...p.panel,
      antall_sloyfer: p.panel.antall_sloyfer ?? (loops ? String(loops) : undefined),
      antall_detektorer: p.panel.antall_detektorer ?? (p.detectors.length ? String(p.detectors.length - manual) : undefined),
      antall_manuelle: p.panel.antall_manuelle ?? (p.detectors.length ? String(manual) : undefined),
    },
  };
}
