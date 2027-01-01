import dayjs from 'dayjs';
import type { Inspection } from './types';

type Times = Pick<Inspection, 'completed_at' | 'started_at'>;
export const dayOf = (iso: string | null | undefined): string | null => (iso ? dayjs(iso).format('YYYY-MM-DD') : null);

/** Datoen som foreslås når kontrollen fullføres: datoen fra sist den var fullført (gjenåpnet), ellers i dag. */
export const suggestedDay = (k: Times, now = new Date()): string => dayOf(k.completed_at) ?? dayjs(now).format('YYYY-MM-DD');

/**
 * Tidspunktene som lagres når kontrollen fullføres på [day] (YYYY-MM-DD).
 * Gjenåpning beholder completed_at, så en rettet rapport fra i fjor fortsatt har kontrolldatoen fra i fjor.
 */
export function completionTimes(k: Times, day: string | null, now = new Date()): { completed_at: string; started_at: string } {
  const wanted = day ?? suggestedDay(k, now);
  let done = k.completed_at && dayOf(k.completed_at) === wanted ? dayjs(k.completed_at)
    : wanted === dayjs(now).format('YYYY-MM-DD') ? dayjs(now) : dayjs(`${wanted}T12:00:00`);
  // Startet senere samme dag: fullført kan ikke være før start
  if (k.started_at && dayOf(k.started_at) === wanted && dayjs(k.started_at).isAfter(done)) done = dayjs(k.started_at);
  const completed_at = done.toISOString();
  const started_at = k.started_at && !dayjs(k.started_at).isAfter(done) ? k.started_at : completed_at;
  return { completed_at, started_at };
}

/** Timer brukt. Tas bare med når tallet er endret, så lagring virker også før migrasjon 61 er kjørt. */
export const hoursPatch = (k: { hours_spent?: number | null }, v: number | null): { hours_spent?: number | null } => (v === (k.hours_spent ?? null) ? {} : { hours_spent: v });
