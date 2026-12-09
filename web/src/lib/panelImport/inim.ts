import { addr, clean, type DetType, type ImportedControl, type ImportedDetector, type PanelImport } from './types';

/**
 * Nortek (Inim Previdia) .bck = Access-database. Bare tabellene for punkter, soner, sløyfer og
 * sentral leses (COMMONLINE, ZONA, LOOP, PANELPRG, FIRMAROM) – ikke koder, brukere eller nettverk.
 *
 * Punkttyper (TYPE i COMMONLINE) er tolket ut fra filene vi har sett:
 *  4 = manuell melder (ligger i sonene «… MANUELL MELDE»), 7 = blitz/sirene, 8 = sprinkler,
 *  10 = inngang/utgang (utgang når den styres av grupper). 1 og 3 = detektor av ukjent type.
 */
type Row = Record<string, unknown>;
export type TableReader = (name: string) => Row[];

const isOutput = (r: Row) => Number(r.TYPE) === 10 && Number(r.INPUTGROUPS) !== 0;

function detType(t: number): DetType | null {
  if (t === 4) return 'Manuell melder';
  if (t === 7 || t === 0) return null;
  if (t === 8 || t === 10) return 'Annet';
  return ''; // detektor – typen står ikke i filen
}

/** «01.012 HOVEDTAVLE» / « A1.023 DISTRIBUSJO» → teksten uten adressen foran. */
const stripAddr = (s: string) => clean(s).replace(/^[A-Z]?\d{1,2}\.\d{2,4}\s*/i, '');

export function parseInim(read: TableReader): PanelImport {
  const points = read('COMMONLINE');
  const zones = new Map(read('ZONA').map((z) => [`${z.ID_NODO}|${z.ID_ZONA}`, clean(z.LABEL)]));
  const nodes = new Set(points.filter((p) => Number(p.TIPOCOMMONLINE) === 1).map((p) => p.ID_NODO));
  const loopLabel = (p: Row) => (nodes.size > 1 ? `${p.ID_NODO}.${Number(p.ID_LOOP) + 1}` : String(Number(p.ID_LOOP) + 1));

  const detectors: ImportedDetector[] = [];
  const controls: ImportedControl[] = [];
  for (const p of points) {
    const tipo = Number(p.TIPOCOMMONLINE);
    const label = clean(p.LABEL);
    if (tipo === 1) {
      const loop = loopLabel(p);
      const a = addr(loop, Number(p.ID_COMMONLINE));
      if (isOutput(p)) { controls.push({ styring: stripAddr(label) || label, adresse: a, utlost_av: '' }); continue; }
      const t = detType(Number(p.TYPE));
      if (t === null) continue;
      detectors.push({ sloyfe: loop, adresse: a, type: t, sone: zones.get(`${p.ID_NODO}|${p.ZONA}`) ?? '', plassering: stripAddr(label) });
    } else if (tipo === 3 && Number(p.TYPE) !== 0 && label && !/^Point \d+$/i.test(label)) {
      // Relé på sentralen (f.eks. «Brannvesen»)
      controls.push({ styring: label, adresse: `Sentral relé ${Number(p.ID_COMMONLINE) + 1}`, utlost_av: '' });
    }
  }
  const panels = read('PANELPRG');
  const fw = read('FIRMAROM').map((f) => clean(f.FIRMAHARDWARE)).filter(Boolean);
  const build = [...new Set(fw.map((f) => /BUILD:([\d.]+)/.exec(f)?.[1]).filter(Boolean))].join(', ');
  return {
    format: 'Nortek / Inim (.bck)',
    site: clean(panels[0]?.LABEL),
    panel: { fabrikat: 'Nortek (Inim)', programvareversjon: build ? `Build ${build}` : undefined, antall_sloyfer: String(read('LOOP').length || '') || undefined },
    detectors, controls,
    notes: [
      'Detektortypene står ikke i Nortek-filen (bare manuelle meldere kan leses). Fyll inn typene selv.',
      'Hvilke soner som styrer utgangene står i gruppe-/likningstabeller som ikke er tolket ennå – fyll inn «Utløses av» selv.',
      'Sentraltypen står ikke i filen.',
    ],
  };
}
