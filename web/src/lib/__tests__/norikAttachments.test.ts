import { describe, expect, it } from 'vitest';
import { extractAttachments } from '../norikImport/attachments';
import { parseStatus, planForms } from '../norikImport/forms';
import { definitionForCopy } from '../forms';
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

describe('Brannøvelse (Ja/Nei/Kommentar)', () => {
  const at = (x: number, y: number, str: string): TextItem => ({ str, x, y, w: str.length * 5, h: 10 });
  const top = [at(40, 800, 'Brannøvelse'), at(45, 780, 'Eksempel AS'), at(45, 768, 'Testveien 1')];
  const foot = at(45, 20, '01.02.2026 10:00:00 - www.norik.no 1/2');
  const p1 = [...top, at(45, 750, 'Hele bygget, Brann'), at(42, 730, 'Sjekkpunkt'), at(267, 730, 'Ja'), at(294, 730, 'Nei'), at(322, 730, 'Kommentar'),
    at(42, 700, 'Ble vaktsentralen varslet, og'), at(294, 700, 'X'), at(322, 700, 'Ikke aktuelt'), at(42, 690, 'virket overføringen?'),
    at(42, 670, 'Var alle med?'), at(267, 670, 'X'),
    at(42, 650, 'Evakueringstid:'), at(322, 650, 'Ca. 2 min'),
    at(42, 630, 'Ubesvart spørsmål?'),
    at(42, 610, 'Er de ansatte informert om'), foot];
  const p2 = [...top, at(42, 750, 'resultatet?'), at(267, 750, 'X'), at(42, 730, 'Siste spørsmål?'), at(294, 730, 'X'), foot];
  const [a, ...rest] = extractAttachments([{ type: 'Brannøvelse', from: 1, to: 2 }], [p1, p2]);

  it('får med alle spørsmål, svar og kommentarer, også over sideskift', () => {
    expect(rest).toEqual([]);
    expect(a).toMatchObject({ kind: 'checklist', area: 'Hele bygget, Brann', pages: [1, 2] });
    expect(a.questions).toEqual([
      { text: 'Ble vaktsentralen varslet, og virket overføringen?', answer: 'nei', comment: 'Ikke aktuelt', isText: false },
      { text: 'Var alle med?', answer: 'ja', comment: '', isText: false },
      { text: 'Evakueringstid', answer: null, comment: 'Ca. 2 min', isText: true },
      { text: 'Ubesvart spørsmål?', answer: null, comment: '', isText: false },
      { text: 'Er de ansatte informert om resultatet?', answer: 'ja', comment: '', isText: false },
      { text: 'Siste spørsmål?', answer: 'nei', comment: '', isText: false },
    ]);
  });
  it('blir sjekkliste koblet til malen', () => {
    const t = { id: 'bo', name: 'Brannøvelse', kind: 'checklist', definition: { items: [{ key: 'ny', text: 'Nytt?' }] }, is_active: true, sort_order: 80 } as unknown as FormTemplate;
    const [p] = planForms([a], [t]);
    expect(p).toMatchObject({ kind: 'checklist', templateId: 'bo', title: 'Brannøvelse', notes: ['1 spørsmål er ikke besvart i rapporten.'] });
    expect(p.definition.items).toHaveLength(6);
    expect(p.data.answers![p.definition.items![2].key]).toEqual({ answer: null, comment: 'Ca. 2 min' });
    // Neste kontroll får punktene i malen, ikke de fra den gamle rapporten
    expect(definitionForCopy({ kind: 'checklist', template_id: 'bo', definition: p.definition }, [t])).toBe(t.definition);
    expect(definitionForCopy({ kind: 'checklist', template_id: null, definition: p.definition }, [t])).toBe(p.definition);
  });
});

describe('Utstyr', () => {
  it('leses som tabell, og et ord brutt midt i settes sammen', () => {
    const at = (x: number, y: number, str: string, w = str.length * 5): TextItem => ({ str, x, y, w, h: 10 });
    const p = [at(40, 800, 'Utstyr'), at(45, 780, 'Eksempel AS'), at(45, 768, 'Testveien 1'), at(45, 750, 'Hele bygget, Brann'),
      at(42.5, 730, 'Type'), at(108, 730, 'Merke'), at(145, 730, 'Plassering'), at(311, 730, 'Anskaffet'), at(367, 730, 'Kommentar'), at(500, 730, 'Status'),
      at(42.5, 700, 'Dørholdemagn', 59), at(145, 700, 'Ved kjøkken'), at(500, 700, 'OK'), at(42.5, 690, 'et', 8), at(145, 690, 'mot gang'),
      at(42.5, 670, 'Manuell', 36), at(500, 670, 'OK'), at(42.5, 660, 'melder', 32), at(45, 20, '01.02.2026 10:00:00 - www.norik.no 1/1')];
    const [a] = extractAttachments([{ type: 'Utstyr', from: 1, to: 1 }], [p]);
    expect(a.table!.rows.map((r) => [r.cells[0], r.cells[2], r.status])).toEqual([['Dørholdemagnet', 'Ved kjøkken mot gang', 'OK'], ['Manuell melder', '', 'OK']]);
  });
});
