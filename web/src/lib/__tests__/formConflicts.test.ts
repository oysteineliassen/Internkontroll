import { describe, expect, it } from 'vitest';
import { diffFields, expandForm, type ConflictItem } from '../../offline/conflicts';

const def = { columns: [{ key: 'sloyfe', label: 'Sløyfe' }, { key: 'adresse', label: 'Adresse' }, { key: 'type', label: 'Type' }] };
const row = (id: string, adresse: string, extra: object = {}) => ({ id, values: { sloyfe: '1', adresse, type: 'Røyk' }, tested: false, last_tested: null, ...extra });
const item = (mine: object, stored: object): ConflictItem => {
  const m = { id: 'f1', title: 'Detektorliste', kind: 'detectors', ...mine } as Record<string, unknown>;
  const s = { id: 'f1', title: 'Detektorliste', kind: 'detectors', ...stored } as Record<string, unknown>;
  return { table: 'inspection_forms', rowId: 'f1', mine: m, stored: s, fields: diffFields(m, s) };
};

describe('vedlegg endret begge steder', () => {
  it('detektorliste: oppsett tas fra lagret, avkrysninger og nye rader slås sammen uten spørsmål', () => {
    const c = expandForm(item(
      { definition: { columns: def.columns.slice(0, 2) }, data: { rows: [row('a', '101', { tested: true, last_tested: '2026-12-03' }), row('b', '102'), row('c', '103')] } },
      { definition: def, data: { rows: [row('a', '101'), row('b', '102', { tested: true, last_tested: '2026-12-02' })] } },
    ))!;
    expect(c.fields).toEqual([]);
    const out = c.merge!({}) as { definition: unknown; data: { rows: { id: string; tested: boolean }[] } };
    expect(out.definition).toEqual(def);
    expect(out.data.rows.map((r) => [r.id, r.tested])).toEqual([['a', true], ['b', true], ['c', false]]);
  });

  it('detektorliste: spør bare om detektor som er endret ulikt, med sløyfe og adresse', () => {
    const c = expandForm(item(
      { definition: def, data: { rows: [{ ...row('a', '101'), values: { sloyfe: '1', adresse: '101', type: 'Varme' } }, row('b', '102')] } },
      { definition: def, data: { rows: [{ ...row('a', '101'), values: { sloyfe: '1', adresse: '101', type: 'Multi' } }, row('b', '102')] } },
    ))!;
    expect(c.fields.map((f) => f.label)).toEqual(['Sløyfe 1, adresse 101']);
    expect(c.fields[0].display!(c.fields[0].mine)).toBe('1 · 101 · Varme');
    const out = c.merge!({ 'r:a': c.fields[0].mine }) as { data: { rows: { values: { type: string } }[] } };
    expect(out.data.rows[0].values.type).toBe('Varme');
  });

  it('skjema: hvert felt vises med sitt navn, ikke «Innhold» eller «definition»', () => {
    const fdef = { fields: [{ key: 'fabrikat', label: 'Fabrikat' }, { key: 'kategori', label: 'Brannalarmkategori' }] };
    const c = expandForm({ ...item(
      { kind: 'fields', definition: { fields: fdef.fields.slice(0, 1) }, data: { values: { fabrikat: 'Autronica', kategori: '2' } } },
      { kind: 'fields', definition: fdef, data: { values: { fabrikat: 'Autronica', kategori: '1' } } },
    ) })!;
    expect(c.fields.map((f) => f.label)).toEqual(['Brannalarmkategori']);
    const out = c.merge!({ 'v:kategori': '2' }) as { data: { values: Record<string, string> } };
    expect(out.data.values).toEqual({ fabrikat: 'Autronica', kategori: '2' });
  });
});
