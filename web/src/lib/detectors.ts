import type { DetectorData, DetectorRow, FormField } from './types';
import { newId } from './db';
import type { Sheet } from './sheet';

/*
 * Detektorliste: alle detektorer og manuelle meldere på anlegget.
 *  - «Testet» krysses av i kontrollen; dato sist testet settes automatisk og følger med videre.
 *  - Mål per kontroll: manuelle meldere 100 %, detektorer 10 % (25 % når sløyfen ikke kan skannes).
 *  - Sortering etter adresse (naturlig: 1.002 før 1.010), sone eller sist testet (uten registrert dato først).
 *  - Noen leverandører gir hver detektor sin egen sone og samme adresse. Da er sonen det som skiller dem.
 */

/** Standardkolonner (samme som migrasjon 22). */
export const DETECTOR_COLUMNS: FormField[] = [
  { key: 'sloyfe', label: 'Sløyfe', type: 'text' },
  { key: 'adresse', label: 'Adresse', type: 'text' },
  { key: 'type', label: 'Type', type: 'select', options: ['Røyk', 'Varme', 'Multi', 'Flamme', 'Linjedetektor', 'Aspirasjon', 'Manuell melder', 'Sirene/klokke', 'Annet'] },
  { key: 'sone', label: 'Sone', type: 'text' },
  { key: 'plassering', label: 'Plassering', type: 'text' },
];

export const isManual = (r: DetectorRow) => /manuell/i.test(r.values.type ?? '');
/** Detektorer = alt som ikke er manuell melder eller sirene/klokke. */
export const isDetector = (r: DetectorRow) => !isManual(r) && !/sirene|klokke|alarmorgan/i.test(r.values.type ?? '');

/** need = antall som må testes for å nå målet (rundet opp: 10 % av 66 = 7). */
export interface Coverage { tested: number; total: number; pct: number; target: number; need: number; ok: boolean }
const cover = (rows: DetectorRow[], target: number): Coverage => {
  const tested = rows.filter((r) => r.tested).length;
  const pct = rows.length ? (tested * 100) / rows.length : 0;
  const need = Math.ceil((rows.length * target) / 100 - 1e-9);
  return { tested, total: rows.length, pct, target, need, ok: tested >= need };
};
export function coverage(d: DetectorData) {
  return { manual: cover(d.rows.filter(isManual), 100), detectors: cover(d.rows.filter(isDetector), d.cannot_scan ? 25 : 10) };
}

/** Naturlig sortering: tall i teksten sammenlignes som tall (1.2 < 1.10, sløyfe 2 < sløyfe 10). */
export const naturalCompare = (a: string, b: string) => a.localeCompare(b, 'nb', { numeric: true, sensitivity: 'base' });

export type DetectorSort = 'adresse' | 'sone' | 'sist_testet';
const val = (r: DetectorRow, k: string) => (r.values[k] ?? '').trim();
/** Hva som skiller detektorene på dette anlegget: sonen når det er flere ulike soner enn adresser, ellers adressen. */
export function detectorIdentity(rows: DetectorRow[]): 'adresse' | 'sone' {
  const zones = new Set(rows.map((r) => val(r, 'sone')).filter(Boolean));
  const addrs = new Set(rows.filter((r) => val(r, 'adresse')).map((r) => `${val(r, 'sloyfe')}|${val(r, 'adresse')}`));
  return zones.size > addrs.size ? 'sone' : 'adresse';
}
export function sortDetectors(rows: DetectorRow[], by: DetectorSort): DetectorRow[] {
  // Sløyfe først, så adresse (naturlig: sløyfe 2 før 10, 1.002 før 1.010)
  const byAddr = (a: DetectorRow, b: DetectorRow) =>
    naturalCompare(a.values.sloyfe ?? '', b.values.sloyfe ?? '') || naturalCompare(a.values.adresse ?? '', b.values.adresse ?? '');
  // Sone (naturlig: 2 før 10), uten sone til slutt
  const byZone = (a: DetectorRow, b: DetectorRow) => {
    const za = val(a, 'sone'), zb = val(b, 'sone');
    return za && zb ? naturalCompare(za, zb) || byAddr(a, b) : za ? -1 : zb ? 1 : byAddr(a, b);
  };
  if (by === 'adresse') return [...rows].sort(byAddr);
  if (by === 'sone') return [...rows].sort(byZone);
  const tie = detectorIdentity(rows) === 'sone' ? byZone : byAddr;
  // Sist testet: uten registrert dato først, deretter eldst testet
  return [...rows].sort((a, b) => {
    const la = a.last_tested ?? '', lb = b.last_tested ?? '';
    if (la !== lb) return la === '' ? -1 : lb === '' ? 1 : la.localeCompare(lb);
    return tie(a, b);
  });
}

/** Kryss av/ta bort «testet». Dato settes til i dag; ved avkrysning bort gjenopprettes forrige dato. */
export function toggleTested(r: DetectorRow, today: string): DetectorRow {
  if (!r.tested) return { ...r, tested: true, prev_tested: r.last_tested ?? null, last_tested: today };
  return { ...r, tested: false, last_tested: r.prev_tested ?? null, prev_tested: null };
}

// ---------------------------------------------------------------- import/eksport

const HEAD_TESTED = 'Sist testet';

export function toSheet(columns: FormField[], rows: DetectorRow[]): Sheet {
  return [
    [...columns.map((c) => c.label), HEAD_TESTED],
    ...sortDetectors(rows, detectorIdentity(rows)).map((r) => [...columns.map((c) => r.values[c.key] ?? ''), r.last_tested ? fmtDate(r.last_tested) : '']),
  ];
}
const fmtDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : iso);
const toIso = (s: string) => {
  const t = s.trim();
  let m = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  // Excel-datoer som tall (dager siden 1899-12-30)
  if (/^\d{5}(\.\d+)?$/.test(t)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 86_400_000).toISOString().slice(0, 10);
  return null;
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-zæøå0-9]/g, '');

/** Kolonner i filen som ikke ble kjent igjen, og radene som leses inn. */
export function fromSheet(columns: FormField[], sheet: Sheet): { rows: DetectorRow[]; unknown: string[] } {
  if (!sheet.length) return { rows: [], unknown: [] };
  const head = sheet[0].map((h) => norm(h ?? ''));
  const alias: Record<string, string[]> = {
    adresse: ['adresse', 'adr', 'address', 'enhet', 'punkt'],
    type: ['type', 'detektortype', 'enhetstype'],
    sloyfe: ['sløyfe', 'sloyfe', 'loop', 'sløyfenr', 'loopnr'],
    sone: ['sone', 'zone', 'sonenr'],
    plassering: ['plassering', 'lokasjon', 'location', 'beskrivelse', 'tekst', 'rom'],
  };
  const idx: Record<string, number> = {};
  for (const c of columns) {
    const names = [norm(c.label), norm(c.key), ...(alias[c.key] ?? []).map(norm)];
    const i = head.findIndex((h) => names.includes(h));
    if (i >= 0) idx[c.key] = i;
  }
  const testedIdx = head.findIndex((h) => ['sisttestet', 'testet', 'dato', 'lasttested'].includes(h));
  // Felles kolonne «Sone/sløyfe» (f.eks. «SAKRISTIET / Sløyfe 1») deles i sone og sløyfe
  const combinedIdx = idx.sone == null && idx.sloyfe == null ? head.findIndex((h) => h === 'sonesløyfe' || h === 'sonesloyfe') : -1;
  const unknown = sheet[0].filter((_, i) => !Object.values(idx).includes(i) && i !== testedIdx && i !== combinedIdx).filter(Boolean);
  // Ingen kjente overskrifter: anta kolonnene i samme rekkefølge som listen og ingen overskriftsrad
  const noHeader = Object.keys(idx).length === 0;
  if (noHeader) columns.forEach((c, i) => { idx[c.key] = i; });
  const body = noHeader ? sheet : sheet.slice(1);
  const rows = body.map((r) => ({
    id: newId(),
    values: Object.fromEntries([
      ...columns.map((c) => [c.key, (r[idx[c.key]] ?? '').trim()]),
      ...(combinedIdx >= 0 ? Object.entries(splitZoneLoop(r[combinedIdx] ?? '')) : []),
    ].filter(([, v]) => v !== '')),
    tested: false,
    last_tested: testedIdx >= 0 ? toIso(r[testedIdx] ?? '') : null,
  })).filter((r) => Object.keys(r.values).length > 0);
  return { rows, unknown: noHeader ? [] : unknown };
}

/** «SAKRISTIET / Sløyfe 1» → { sone: 'SAKRISTIET', sloyfe: '1' }; annet blir sone. */
export function splitZoneLoop(v: string): Record<string, string> {
  const m = v.trim().match(/^(.*?)\s*\/\s*sl[øo]yfe\s*(\S+)\s*$/i);
  if (m) return { sone: m[1].trim(), sloyfe: m[2] };
  const only = v.trim().match(/^sl[øo]yfe\s*(\S+)$/i);
  if (only) return { sloyfe: only[1] };
  return v.trim() ? { sone: v.trim() } : {};
}

/**
 * Slå sammen import med eksisterende liste: samme adresse oppdateres, nye legges til.
 * Går samme adresse igjen på flere rader, må også sonen være lik, så ulike detektorer aldri overskriver hverandre.
 */
export function mergeImport(existing: DetectorRow[], incoming: DetectorRow[]): DetectorRow[] {
  // «1.004» (sløyfe 1) og Autronica-formen «A1 004» er samme detektor, så en ny innlesing oppdaterer i stedet for å lage dobbelt
  const base = (r: DetectorRow) => {
    const m = /^[A-Z]?(\d+)[ .](\d{1,3})$/i.exec((r.values.adresse ?? '').trim());
    return m ? `${Number(m[1])}|${m[2].padStart(3, '0')}` : `${norm(r.values.sloyfe ?? '')}|${norm(r.values.adresse ?? '')}`;
  };
  const repeated = new Set<string>();
  for (const list of [existing, incoming]) {
    const seen = new Set<string>();
    for (const r of list) { const k = base(r); if (seen.has(k)) repeated.add(k); seen.add(k); }
  }
  const key = (r: DetectorRow) => (repeated.has(base(r)) ? `${base(r)}|${norm(val(r, 'sone'))}` : base(r));
  // Hver rad i listen kan bare oppdateres én gang
  const byKey = new Map<string, DetectorRow[]>();
  for (const r of existing) byKey.set(key(r), [...(byKey.get(key(r)) ?? []), r]);
  const out = [...existing];
  for (const r of incoming) {
    const old = val(r, 'adresse') ? byKey.get(key(r))?.shift() : undefined;
    if (old) {
      const i = out.indexOf(old);
      out[i] = { ...old, values: { ...old.values, ...r.values }, last_tested: old.last_tested ?? r.last_tested };
    } else out.push(r);
  }
  return out;
}
