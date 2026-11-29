import { describe, expect, it } from 'vitest';
import { niceMax } from '../../components/ControlsChart';
import { inScope } from '../scope';

const place = { id: 'i1', buildings: { id: 'b1', name: 'B', customer_id: 'c1', customers: { id: 'c1', name: 'K' } } };

describe('utvalg i kundetreet', () => {
  it('alle', () => expect(inScope({ kind: 'all' }, place)).toBe(true));
  it('kunde', () => {
    expect(inScope({ kind: 'customer', id: 'c1', label: '' }, place)).toBe(true);
    expect(inScope({ kind: 'customer', id: 'c2', label: '' }, place)).toBe(false);
  });
  it('bygg og anlegg', () => {
    expect(inScope({ kind: 'building', id: 'b1', label: '' }, place)).toBe(true);
    expect(inScope({ kind: 'installation', id: 'i2', label: '' }, place)).toBe(false);
  });
  it('mangler sted', () => expect(inScope({ kind: 'customer', id: 'c1', label: '' }, null)).toBe(false));
});

describe('akse', () => {
  it('pene verdier', () => {
    expect(niceMax(0)).toEqual({ max: 4, step: 1 });
    expect(niceMax(7)).toEqual({ max: 8, step: 2 });
    expect(niceMax(183)).toEqual({ max: 200, step: 50 });
  });
});
