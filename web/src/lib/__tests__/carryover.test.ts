import { describe, expect, it } from 'vitest';
import { buildCarryover, carriedFor, carryoverSummary, priorInspections } from '../carryover';
import type { Inspection, InspectionResult } from '../types';

const insp = (id: string, completed_at: string | null, status = 'fullfort') =>
  ({ id, completed_at, status, deleted_at: null, performed_by: 'u1' }) as unknown as Inspection;
const res = (inspection_id: string, item_text: string, result: string | null, comment: string | null = null) =>
  ({ id: `${inspection_id}-${item_text}`, inspection_id, item_text, result, comment, deleted_at: null }) as unknown as InspectionResult;

describe('videreføring av «Ikke kontrollert»', () => {
  const a = insp('a', '2025-03-14T10:00:00Z');
  const b = insp('b', '2026-03-12T10:00:00Z');
  const cur = insp('c', null, 'utkast');
  const all = [a, b, cur, insp('x', null, 'planlagt')];

  it('finner forrige fullførte kontroller, nyeste først, uten denne', () => {
    expect(priorInspections(cur, all).map((i) => i.id)).toEqual(['b', 'a']);
    // En fullført kontroll ser bare kontroller som ble fullført før den
    expect(priorInspections(b, all).map((i) => i.id)).toEqual(['a']);
  });

  it('fører bare «Ikke kontrollert» videre, teller ganger på rad og kobler på tekst', () => {
    const c = buildCarryover([b, a], [
      res('a', 'Låste rom', 'ik', 'låst'), res('a', 'Himling', 'ok'),
      res('b', 'Låste  rom ', 'ik', 'U-214 låst'), res('b', 'Himling', 'ik'), res('b', 'Heis', 'ia'), res('b', 'Sentral', 'ok'),
    ]);
    expect(c.previous?.id).toBe('b');
    expect([...c.items.keys()].sort()).toEqual(['himling', 'låste rom']);
    expect(carriedFor(c, { item_text: 'Låste rom' })).toEqual({ comment: 'U-214 låst', dates: [b.completed_at, a.completed_at] });
    expect(carriedFor(c, { item_text: 'Himling' })?.dates).toEqual([b.completed_at]);
    expect(carriedFor(c, { item_text: 'Heis' })).toBeUndefined();
  });

  it('oppsummerer for rapporten', () => {
    const c = buildCarryover([b], [res('b', 'A', 'ik'), res('b', 'B', 'ik'), res('b', 'C', 'ik')]);
    expect(carryoverSummary(c, [res('c', 'A', 'ok'), res('c', 'B', 'ik'), res('c', 'C', null)])).toEqual({ total: 3, checkedNow: 1, stillNot: 1 });
  });

  it('ingen tidligere kontroll gir tom videreføring', () => {
    expect(buildCarryover([], []).previous).toBeNull();
  });
});
