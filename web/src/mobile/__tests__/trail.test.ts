import { describe, expect, it } from 'vitest';
import { baseIndex, stepsHome } from '../trail';

describe('veien tilbake', () => {
  const t = ['/m', '/m/kontroll/a', '/m/kontroll/a?tab=vedlegg', '/m/vedlegg/x', '/m/kontroll/b', '/m/vedlegg/y'];
  it('finner den nederste sjekklisten til de to kontrollene', () => {
    expect(baseIndex(t, 5, ['a', 'b'])).toBe(1);
    expect(baseIndex(t, 5, ['b', 'c'])).toBe(4);
    expect(baseIndex(['/m', '/m/kontroll/a', '/m/kunder', '/m/kontroll/b'], 3, ['a', 'b'])).toBe(3);
    expect(baseIndex(['/m/vedlegg/x'], 0, ['a', 'b'])).toBeNull();
  });
  it('teller steg til oversikten, men går ikke forbi andre sider', () => {
    expect(stepsHome(t, 5)).toBe(5);
    expect(stepsHome(['/m', '/m/kunder', '/m/kontroll/a'], 2)).toBeNull();
    expect(stepsHome(['/m/kontroll/a'], 0)).toBeNull();
  });
});
