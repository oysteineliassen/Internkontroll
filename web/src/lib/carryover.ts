import type { Inspection, InspectionResult } from './types';

/*
 * Videreføring av «Ikke kontrollert» fra forrige kontroll (FG-790 4.1.3: forhold fra forrige
 * rapport skal kontrolleres spesielt).
 *
 * Regler (avklart):
 *  - «Forrige kontroll» = siste fullførte kontroll på samme anlegg (anlegget har ett fag).
 *  - Punktene kobles på punktteksten, så det virker selv om malen er endret.
 *  - Bare «Ikke kontrollert» føres videre – aldri «Ikke aktuelt».
 *  - Ingenting besvares automatisk.
 */

/** Ett punkt som ikke ble kontrollert sist. */
export interface CarriedItem {
  /** Kommentaren (årsaken) fra forrige kontroll. */
  comment: string | null;
  /** Fullføringsdato for hver kontroll på rad der punktet ikke ble kontrollert, nyeste først. */
  dates: string[];
}

export interface Carryover {
  /** Forrige fullførte kontroll (null = ingen). */
  previous: { id: string; completedAt: string; performedBy: string | null } | null;
  /** Punkttekst (normalisert, se itemKey) → info. */
  items: Map<string, CarriedItem>;
}

export const itemKey = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();

/** Antall tidligere kontroller på rad som regnes med (eldre har liten verdi). */
export const HISTORY_DEPTH = 5;

/**
 * Tidligere fullførte kontroller på anlegget, nyeste først, som ble fullført før [current]
 * (eller alle, hvis [current] ikke er fullført).
 */
export function priorInspections(current: Pick<Inspection, 'id' | 'completed_at'>, onInstallation: Inspection[]): Inspection[] {
  return onInstallation
    .filter((i) => i.id !== current.id && i.deleted_at == null && i.status === 'fullfort' && i.completed_at
      && (!current.completed_at || i.completed_at < current.completed_at))
    .sort((a, b) => b.completed_at!.localeCompare(a.completed_at!))
    .slice(0, HISTORY_DEPTH);
}

/** Bygger videreføringen fra tidligere kontroller (nyeste først) og resultatene deres. */
export function buildCarryover(prior: Inspection[], results: InspectionResult[]): Carryover {
  const last = prior[0];
  if (!last) return { previous: null, items: new Map() };
  const byInspection = new Map<string, Map<string, InspectionResult>>();
  for (const r of results) {
    if (r.deleted_at != null) continue;
    let m = byInspection.get(r.inspection_id);
    if (!m) byInspection.set(r.inspection_id, (m = new Map()));
    m.set(itemKey(r.item_text), r);
  }
  const items = new Map<string, CarriedItem>();
  for (const [key, r] of byInspection.get(last.id) ?? []) {
    if (r.result !== 'ik') continue;
    const dates = [last.completed_at!];
    for (const older of prior.slice(1)) {
      if (byInspection.get(older.id)?.get(key)?.result !== 'ik') break;
      dates.push(older.completed_at!);
    }
    items.set(key, { comment: r.comment, dates });
  }
  return { previous: { id: last.id, completedAt: last.completed_at!, performedBy: last.performed_by }, items };
}

/** Info for et resultat på denne kontrollen (undefined hvis det ble kontrollert sist). */
export const carriedFor = (c: Carryover | null | undefined, r: Pick<InspectionResult, 'item_text'>) => c?.items.get(itemKey(r.item_text));

/** Oppsummering for rapporten: hvor mange fra sist, hvor mange kontrollert nå, hvor mange fortsatt ikke. */
export function carryoverSummary(c: Carryover, current: Pick<InspectionResult, 'item_text' | 'result'>[]) {
  const matched = current.filter((r) => c.items.has(itemKey(r.item_text)));
  return {
    total: c.items.size,
    checkedNow: matched.filter((r) => r.result != null && r.result !== 'ik').length,
    /** Ikke kontrollert nå heller (dvs. minst to ganger på rad). */
    stillNot: matched.filter((r) => r.result === 'ik').length,
  };
}
