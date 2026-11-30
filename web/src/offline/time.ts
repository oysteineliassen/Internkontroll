/*
 * Tidsstempler fra Postgres har mikrosekunder («2026-11-30T10:00:00.123456+00:00»).
 * JavaScript-Date har bare millisekunder, så vi regner i mikrosekunder for å sammenligne
 * presist (last-write-wins og pull-cursor). Samme regler som Timestamps i appen.
 */

const RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}(?::?\d{2})?)?$/;

/** Mikrosekunder siden 1970 (UTC). */
export function toMicros(ts: string): number {
  const m = RE.exec(ts.trim());
  if (!m) {
    const ms = Date.parse(ts);
    if (Number.isNaN(ms)) throw new Error(`Ugyldig tidsstempel: ${ts}`);
    return ms * 1000;
  }
  const [, y, mo, d, h, mi, s, frac = '', zone = 'Z'] = m;
  let ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  if (zone !== 'Z') {
    const sign = zone[0] === '-' ? -1 : 1;
    const digits = zone.slice(1).replace(':', '');
    const offMin = +digits.slice(0, 2) * 60 + (digits.length > 2 ? +digits.slice(2, 4) : 0);
    ms -= sign * offMin * 60_000;
  }
  const micros = Number((frac + '000000').slice(0, 6));
  return ms * 1000 + micros;
}

export function fromMicros(us: number): string {
  const ms = Math.floor(us / 1000);
  const rest = us - ms * 1000;
  const iso = new Date(ms).toISOString(); // …T10:00:00.123Z
  return `${iso.slice(0, 23)}${String(rest).padStart(3, '0')}Z`;
}

export function compareTs(a: string | null | undefined, b: string | null | undefined): number {
  if (a == null && b == null) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  const d = toMicros(a) - toMicros(b);
  return d < 0 ? -1 : d > 0 ? 1 : 0;
}

export const maxTs = (a: string | null | undefined, b: string): string => (a != null && compareTs(a, b) >= 0 ? a : b);
export const minusMinutes = (ts: string, minutes: number): string => fromMicros(toMicros(ts) - minutes * 60_000_000);
export const nowIso = () => new Date().toISOString();
