import { describe, expect, it } from 'vitest';
import { hitsShape, hitTest, isMeaningful, markedPath, moveShape, nextNumber, resizeShape, shapeHandles, type Shape } from '../markup';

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

describe('velge, flytte og endre størrelse', () => {
  const rect: Shape = { t: 'rect', c: '#f00', w: 2, p: [[100, 100], [300, 200]] };
  it('rektangel treffes på kanten, ikke midt inni', () => {
    expect(hitTest([rect], [100, 150], 10, 1000, 800)).toBe(0);
    expect(hitTest([rect], [200, 150], 10, 1000, 800)).toBe(-1);
  });
  it('øverste figur vinner', () => {
    const r2: Shape = { ...rect, c: '#0f0' };
    expect(hitTest([rect, r2], [300, 150], 10, 1000, 800)).toBe(1);
  });
  it('pil treffes langs streken', () => {
    const a: Shape = { t: 'arrow', c: '#f00', w: 2, p: [[0, 0], [100, 100]] };
    expect(hitsShape(a, [50, 52], 5, 1000, 800)).toBe(true);
    expect(hitsShape(a, [50, 90], 5, 1000, 800)).toBe(false);
  });
  it('flytte', () => {
    expect(moveShape(rect, 10, -5).p).toEqual([[110, 95], [310, 195]]);
  });
  it('endre størrelse: motsatt hjørne står fast', () => {
    // håndtak 2 = nederst til høyre (300,200); dra til (400,300)
    expect(resizeShape(rect, 2, [400, 300], 1000, 800).p).toEqual([[100, 100], [400, 300]]);
    // håndtak 0 = øverst til venstre; dra til (0,0)
    expect(resizeShape(rect, 0, [0, 0], 1000, 800).p).toEqual([[0, 0], [300, 200]]);
  });
  it('pil: endepunktet flyttes', () => {
    const a: Shape = { t: 'arrow', c: '#f00', w: 2, p: [[0, 0], [100, 100]] };
    expect(resizeShape(a, 1, [50, 200], 1000, 800).p).toEqual([[0, 0], [50, 200]]);
  });
  it('tekst og nummer har ingen håndtak', () => {
    expect(shapeHandles({ t: 'num', c: '#f00', w: 2, p: [[5, 5]], n: 1 }, 1000, 800)).toEqual([]);
  });
});
