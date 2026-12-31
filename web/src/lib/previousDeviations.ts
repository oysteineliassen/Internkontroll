import type { Deviation, DeviationAction, Inspection } from './types';
import { categoryRank, controlNumber } from './labels';

/*
 * Åpne avvik fra før, inne i en kontroll. Teknikeren svarer «Fortsatt åpent» eller «Utbedret» på hvert av dem.
 * «Fortsatt åpent» lagres som en handling på avviket (ny status = åpen, med fast tekst), så svaret synkes som
 * alt annet og vises i historikken. Rapporten bruker samme regel for hva som er «fra før».
 */

type Span = Pick<Inspection, 'id' | 'started_at' | 'created_at' | 'completed_at'>;
const at = (v: string | null | undefined) => (v ? Date.parse(v) : NaN);

/**
 * Hører avviket til denne kontrollen? Ja når det er knyttet til den, eller ble registrert på anlegget mens den
 * pågikk (frittstående avvik uten kontroll). Alt annet er «fra før».
 */
export function belongsTo(d: Pick<Deviation, 'inspection_id' | 'created_at'>, k: Span, now = new Date().toISOString()): boolean {
  if (d.inspection_id === k.id) return true;
  const begin = k.started_at ?? k.created_at ?? '';
  return d.inspection_id == null && begin !== '' && (d.created_at ?? '') >= begin && (d.created_at ?? '') <= (k.completed_at ?? now);
}

const STILL_OPEN = 'Fortsatt åpent ved kontroll';
export const stillOpenText = (k: Parameters<typeof controlNumber>[0]) => {
  const n = controlNumber(k);
  return n === '–' ? STILL_OPEN : `${STILL_OPEN} ${n}`;
};
/** «Fortsatt åpent» fra en kontroll – ikke en utbedring og ikke en gjenåpning. */
export const isStillOpen = (a: { new_status: string | null; comment: string | null }) =>
  a.new_status === 'apen' && (a.comment ?? '').startsWith(STILL_OPEN);

export interface PreviousDeviation<D> {
  deviation: D;
  /** Svaret i denne kontrollen. null = ikke gått gjennom ennå. */
  answer: 'apen' | 'utbedret' | null;
  /** Handlingen som sier «Fortsatt åpent» (for å kunne angre). */
  actionId: string | null;
}

/** Avvik fra før som er åpne, eller som er blitt utbedret i løpet av denne kontrollen. Høyeste grad først. */
export function previousDeviations<D extends Deviation>(k: Span, deviations: D[], actions: DeviationAction[], now = new Date().toISOString()): PreviousDeviation<D>[] {
  // En planlagt kontroll er ikke startet: ingenting er besvart, og alt som er registrert til nå er «fra før»
  const start = at(k.started_at);
  const span = { ...k, started_at: k.started_at ?? now };
  const inThis = (t: string | null | undefined) => at(t) >= start && !(at(t) > at(k.completed_at));
  return deviations
    .filter((d) => d.deleted_at == null && !belongsTo(d, span, now) && (d.status === 'apen' || inThis(d.closed_at)))
    .sort((a, b) => categoryRank(b) - categoryRank(a) || (a.number ?? 1e9) - (b.number ?? 1e9))
    .map((d) => {
      const seen = actions.filter((a) => a.deviation_id === d.id && a.deleted_at == null && isStillOpen(a) && inThis(a.performed_at));
      const last = seen.sort((a, b) => at(b.performed_at) - at(a.performed_at))[0];
      return { deviation: d, answer: d.status !== 'apen' ? 'utbedret' : last ? 'apen' : null, actionId: last?.id ?? null };
    });
}
