import type { FormField, FormRow, Luminaire } from './types';

/*
 * Nødlysliste: hurtigvalg av armatur fra firmaets armaturregister.
 * Valgt armatur fyller kolonnene «Armatur», «Lystype» og «Batteri», og raden får en skjult
 * referanse (armatur_id). Rekkefølgen i velgeren følger bruk, med vekt på nylig bruk.
 */

/** Halveringstid for bruk: en armatur som ble brukt for et halvt år siden, teller halvparten. */
export const USAGE_HALF_LIFE_DAYS = 182;
const KEY = 'ik.armatur.bruk';
const MAX_EVENTS = 300;

/** Tabellen er en nødlysliste når den har kolonnene «armatur» og «batteri». */
export const isLuminaireTable = (columns: FormField[]) =>
  columns.some((c) => c.key === 'armatur') && columns.some((c) => c.key === 'batteri');

/** Autronica-artikkelnummer vises uten «116-» (brukes bare ved innkjøp). */
export const showArtnr = (l: Pick<Luminaire, 'produsent' | 'artnr'>) =>
  l.artnr ? (/^autronica$/i.test(l.produsent) ? l.artnr.replace(/^116-/, '') : l.artnr) : '';

const realVariant = (v: string | null | undefined) => (v && !/^standard$/i.test(v) ? v : '');

/** «Autronica Easy LED Light Intelligent 4P (SV-37104)» */
export function luminaireLabel(l: Luminaire): string {
  const art = showArtnr(l);
  return [l.produsent, l.modell, realVariant(l.variant)].filter(Boolean).join(' ') + (art ? ` (${art})` : '');
}

/** «LiFePO4 6,4 V 2200 mAh (BA-6-2000-1)» */
export function batteryLabel(l: Luminaire): string {
  const b = l.batteri ?? {};
  if (b.tekst) return b.tekst;
  const num = (n: number) => String(n).replace('.', ',');
  const main = [b.type, b.spenning_v != null ? `${num(b.spenning_v)} V` : '', b.kapasitet_mah != null ? `${b.kapasitet_mah} mAh` : ''].filter(Boolean).join(' ');
  return main + (b.artnr ? ` (${b.artnr})` : '');
}

/** Verdiene en valgt armatur fyller inn på raden. Lystype settes bare når armaturen har én entydig type. */
export function valuesFromLuminaire(l: Luminaire, columns: FormField[], current: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = { ...current, armatur: luminaireLabel(l), armatur_id: l.id };
  const bat = batteryLabel(l);
  if (bat) out.batteri = bat;
  const lt = columns.find((c) => c.key === 'lystype');
  const types = (l.lystype ?? []).filter((t) => !lt?.options?.length || lt.options.includes(t));
  if (lt && types.length === 1) out.lystype = types[0];
  return out;
}

// ---------------------------------------------------------------- bruk (på denne enheten)

type Usage = Record<string, number[]>;
function readUsage(): Usage {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}

/** Registrer at en armatur er brukt (valgt eller kopiert til en ny rad). */
export function recordUsage(id: string | undefined, at = Date.now()) {
  if (!id) return;
  try {
    const u = readUsage();
    u[id] = [...(u[id] ?? []), at].slice(-MAX_EVENTS);
    localStorage.setItem(KEY, JSON.stringify(u));
  } catch { /* lagring utilgjengelig – sorteringen blir bare alfabetisk */ }
}

/** Bruk med vekt på nylig bruk: hver gang teller 0,5^(alder / halveringstid). */
export function usageScore(times: number[] | undefined, now = Date.now(), halfLifeDays = USAGE_HALF_LIFE_DAYS): number {
  const hl = halfLifeDays * 86_400_000;
  return (times ?? []).reduce((sum, t) => sum + Math.pow(0.5, Math.max(0, now - t) / hl), 0);
}

/** Mest brukt (nylig) først; like mye brukt → alfabetisk. */
export function sortByUsage<T>(items: T[], idOf: (x: T) => string[], labelOf: (x: T) => string, usage: Usage = readUsage(), now = Date.now()): T[] {
  const score = (x: T) => idOf(x).reduce((s, id) => s + usageScore(usage[id], now), 0);
  const scored = items.map((x) => ({ x, s: score(x), l: labelOf(x) }));
  return scored.sort((a, b) => (Math.abs(b.s - a.s) > 1e-9 ? b.s - a.s : a.l.localeCompare(b.l, 'nb'))).map((y) => y.x);
}

export const loadUsage = readUsage;

// ---------------------------------------------------------------- forslag og «+1 lik»

/** Forslag til en kolonne fra verdiene som allerede står i listen, mest brukt først. */
export function columnSuggestions(rows: FormRow[], key: string, max = 12): string[] {
  const n = new Map<string, number>();
  for (const r of rows) { const v = String(r.values[key] ?? '').trim(); if (v) n.set(v, (n.get(v) ?? 0) + 1); }
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'nb')).slice(0, max).map(([v]) => v);
}

/** Neste nummer: «12» → «13», «A-07» → «A-08», «1.09» → «1.10». Tomt hvis det ikke ender på et tall. */
export function nextNumber(nr: string | undefined): string {
  const m = String(nr ?? '').match(/^(.*?)(\d+)(\D*)$/);
  if (!m) return '';
  const n = String(Number(m[2]) + 1).padStart(m[2].length, '0');
  return `${m[1]}${n}${m[3]}`;
}

/** Kopi av raden med neste nummer; status, plassering og kommentar nullstilles. */
export function copyRowValues(row: FormRow): Record<string, string> {
  const { plassering: _p, kommentar: _k, ...rest } = row.values;
  void _p; void _k;
  return { ...rest, ...(row.values.nr !== undefined ? { nr: nextNumber(row.values.nr) } : {}) };
}
