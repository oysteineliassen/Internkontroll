import { describe, expect, it } from 'vitest';
import { extractAttachments } from '../norikImport/attachments';
import { parseStatus, planForms } from '../norikImport/forms';
import type { TextItem } from '../norikImport/parse';
import type { FormTemplate } from '../types';

// Fiktive sider: hver linje er [x, tekst]-par, 18 pt mellom linjene
const page = (lines: [number, string][][]): TextItem[] =>
  [...lines, [[40, '01.02.2026 10:00:00 - www.norik.no 1/1'] as [number, string]]].flatMap((l, j) => l.map(([x, str]) => ({ str, x, y: 800 - j * 18, w: str.length * 5, h: 10 })));
const head = (s: string): [number, string][][] => [[[40, s]], [[40, 'Eksempel AS']], [[40, 'Testveien 1']]];

const pages = [
  page([...head('Brannalarmsentral'), [[40, 'Hele bygget, Brann']], [[40, 'TEKNISK INFORMASJON']], [[40, 'Fabrikat:'], [300, 'Testfabrikk']], [[40, 'Byggets risikoklasse:'], [300, 'Risikoklasse 4 (ref tegning']], [[300, 'fra 2012)']], [[40, 'UTKAST']]]),
  page([...head('Nødlysliste'), [[40, 'Hele bygget, Nødlys']],
    [[40, 'Nr'], [80, 'Etg'], [120, 'Plassering'], [250, 'M/L'], [290, 'Fabr./Type'], [400, 'Batteri'], [460, 'Kommentar'], [540, 'Status']],
    [[40, '001'], [80, '1'], [120, 'Trapp'], [250, 'M'], [290, 'Lampe A'], [400, '3,6V'], [540, 'OK']],
    [[40, '002'], [80, '2'], [120, 'Gang'], [250, 'L'], [290, 'Lampe B'], [400, '4,8V'], [460, 'Byttes'], [540, 'Avvik 17']]]),
  page([...head('Sjekkliste'), [[40, 'Hele bygget, Brann']], [[40, 'Prosedyre'], [520, 'Status']],
    [[40, 'Er orienteringsplanen på plass?'], [520, 'OK']],
    [[40, 'Er batterispenning normal?'], [520, 'Avvik']], [[50, 'Måle-Id: 22121']],
    [[40, 'ZZ9 Annet']], [[40, 'Er alle avvik registrert? (For avvik som ikke kan knyttes til listens'], [520, 'Ikke']],
  ]),
];
// Brutt linje (fortsettelse 10 pt under) i sjekklisten
pages[2].push({ str: 'øvrige punkter)', x: 40, y: 800 - 9 * 18 - 10, w: 60, h: 10 }, { str: 'aktuelt', x: 520, y: 800 - 9 * 18 - 10, w: 30, h: 10 });
const sections = [{ type: 'Brannalarmsentral', from: 1, to: 1 }, { type: 'Nødlysliste', from: 2, to: 2 }, { type: 'Sjekkliste', from: 3, to: 3 }];

const tpl = (id: string, name: string, kind: 'fields' | 'table', def: object) =>
  ({ id, name, kind, definition: def, is_active: true, sort_order: 10, disciplines: [], auto_add: false } as unknown as FormTemplate);
const templates = [
  tpl('t1', 'Brannalarmsentral', 'fields', { fields: [{ key: 'fabrikat', label: 'Fabrikat', type: 'text' }, { key: 'risikoklasse', label: 'Byggets risikoklasse', type: 'select', options: ['Risikoklasse 4'] }] }),
  tpl('t2', 'Nødlysliste', 'table', { columns: [{ key: 'nr', label: 'Nr', type: 'text' }, { key: 'etasje', label: 'Etg', type: 'text' }, { key: 'plassering', label: 'Plassering', type: 'text' },
    { key: 'lystype', label: 'Lystype', type: 'select', options: ['Ledelys', 'Markeringslys'] }, { key: 'armatur', label: 'Armatur', type: 'text' }, { key: 'batteri', label: 'Batteri', type: 'text' }, { key: 'kommentar', label: 'Kommentar', type: 'text' }] }),
];

describe('Norik-vedlegg', () => {
  const atts = extractAttachments(sections, pages);
  it('leser felt, tabell og sjekkliste', () => {
    expect(atts.map((a) => a.section)).toEqual(['Brannalarmsentral', 'Nødlysliste', 'Sjekkliste']);
    const f = atts[0].fields!;
    expect(atts[0].area).toBe('Hele bygget, Brann');
    expect(f.find((x) => x.label === 'Byggets risikoklasse')?.value).toBe('Risikoklasse 4 (ref tegning fra 2012)');
    expect(f.some((x) => /utkast/i.test(x.label))).toBe(false);
    const t = atts[1].table!;
    expect(t.columns).toEqual(['Nr', 'Etg', 'Plassering', 'M/L', 'Fabr./Type', 'Batteri', 'Kommentar']);
    expect(t.rows[1]).toEqual({ cells: ['002', '2', 'Gang', 'L', 'Lampe B', '4,8V', 'Byttes'], status: 'Avvik 17' });
    const c = atts[2].table!;
    expect(c.columns).toEqual(['Gruppe', 'Prosedyre', 'Måle-Id']);
    expect(c.rows.map((r) => r.status)).toEqual(['OK', 'Avvik', 'Ikke aktuelt']);
    expect(c.rows[1].cells[2]).toBe('22121');
    expect(c.rows[2].cells[0]).toBe('ZZ9 Annet');
    expect(c.rows[2].cells[1]).toMatch(/listens øvrige punkter\)$/);
  });
  it('kobler til malene uten å miste noe', () => {
    const plan = planForms(atts, templates);
    expect(plan.map((p) => p.title)).toEqual(['Brannalarmsentral', 'Nødlysliste']); // sjekklisten blir ikke eget vedlegg
    const [bas, nl] = plan;
    expect(bas.templateId).toBe('t1');
    const risk = bas.definition.fields!.find((x) => x.key === 'risikoklasse')!;
    expect(risk.type).toBe('text'); // verdien passer ikke valglisten → beholdes som tekst
    expect(bas.data.values!.risikoklasse).toBe('Risikoklasse 4 (ref tegning fra 2012)');
    expect(bas.mapping.find((m) => m.from === 'Område')?.added).toBe(true);
    expect(nl.templateId).toBe('t2');
    expect(nl.data.rows!.map((r) => [r.values.lystype, r.values.armatur, r.status])).toEqual([['Markeringslys', 'Lampe A', 'ok'], ['Ledelys', 'Lampe B', 'avvik']]);
    expect(nl.data.rows![1].values.avvik_id).toBe('17');
  });
  it('tolker status', () => {
    expect(parseStatus('OK OK')).toEqual({ status: 'ok', ref: '', note: '' });
    expect(parseStatus('Avvik 36419,36420')).toEqual({ status: 'avvik', ref: '36419,36420', note: '' });
    expect(parseStatus('Ikke kontrollert')).toEqual({ status: null, ref: '', note: 'Ikke kontrollert' });
  });
});
