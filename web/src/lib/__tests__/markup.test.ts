import { describe, expect, it } from 'vitest';
import { isMeaningful, markedPath, nextNumber, type Shape } from '../markup';

describe('bildemarkering', () => {
  it('markert versjon får ny sti i samme mappe', () => {
    expect(markedPath('org/deviations/d1/a1.jpg', 5)).toBe('org/deviations/d1/a1-m5.jpg');
    expect(markedPath('org/deviations/d1/a1-m5.jpg', 7)).toBe('org/deviations/d1/a1-m7.jpg');
  });
  it('nummer teller opp', () => {
    const s: Shape[] = [{ t: 'num', c: '#f00', w: 2, p: [[1, 1]], n: 1 }, { t: 'num', c: '#f00', w: 2, p: [[2, 2]], n: 2 }];
    expect(nextNumber(s)).toBe(3);
    expect(nextNumber([])).toBe(1);
  });
  it('små tilfeldige trykk blir ikke figurer', () => {
    expect(isMeaningful({ t: 'arrow', c: '#f00', w: 2, p: [[10, 10], [11, 11]] }, 1000, 800)).toBe(false);
    expect(isMeaningful({ t: 'arrow', c: '#f00', w: 2, p: [[10, 10], [200, 150]] }, 1000, 800)).toBe(true);
    expect(isMeaningful({ t: 'text', c: '#f00', w: 2, p: [[10, 10]], text: '  ' }, 1000, 800)).toBe(false);
  });
});
