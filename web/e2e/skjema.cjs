// Ende-til-ende-test av skjemaer og dialoger på nettsiden mot falsk Supabase.
// Hver flyt åpner et skjema, fyller ut, lagrer og sjekker at riktig tabell blir skrevet til,
// at det kommer en bekreftelse, og at det ikke er JS-feil. Kjøres med `npm run e2e` (se README).
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const DIST = process.env.E2E_DIST || path.join(ROOT, 'web', 'dist-e2e');
const PORT = 5179;

const ORG = '00000000-0000-4000-8000-000000000001';
const ME = '11111111-1111-4111-8111-111111111111';
/** Fiktiv Norik-rapport (ingen ekte data) med pdf-lib. */
async function norikPdf(utfort = true) {
  const { PDFDocument, StandardFonts } = require('pdf-lib');
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica);
  const logo = await doc.embedPng(fs.readFileSync(path.join(ROOT, 'web', 'public', 'pwa-192.png')));
  const pages = [
    ['Internkontroll', 'Brannalarm årskontroll', 'Eksempel AS', 'Testveien 1', 'Kontrollnummer: 4711', ...(utfort ? ['Utført: 15.01.2026'] : [])],
    ['Oversikt', 'Eksempel AS', 'Testveien 1', 'Totalt antall avvik 1 1 1 1'],
    ['Avvik', 'Eksempel AS', 'Testveien 1', '2. etg, bod', 'Id: 17 AG2 - Vesentlig avvik', 'Detektor mangler i bod.', 'Tiltak', 'Monter detektor',
      'Kjeller', 'Id: 18 Utbedret 20.01.2026 Ola Tekniker', 'Sirene ute av drift'],
    ['Anbefalinger', 'Eksempel AS', 'Testveien 1', 'Hele bygget', 'Id: 3', 'Vurder talevarsling'],
    // Vedlegg: feltverdier (etikett til venstre, verdi til høyre) og en tabell med kolonner
    ['Brannalarmsentral', 'Eksempel AS', 'Testveien 1', 'Hele bygget, Brann', [[40, 'Fabrikat:'], [300, 'Testfabrikk']], [[40, 'Byggets risikoklasse:'], [300, 'Risikoklasse 4 (ref tegning)']], [[40, 'Kommentar:'], [300, 'Ingen']]],
    ['Nødlysliste', 'Eksempel AS', 'Testveien 1', 'Hele bygget, Nødlys',
      [[40, 'Nr'], [80, 'Etg'], [120, 'Plassering'], [250, 'M/L'], [290, 'Fabr./Type'], [400, 'Batteri'], [480, 'Status']],
      [[40, '001'], [80, '1'], [120, 'Trapp'], [250, 'M'], [290, 'Lampe A'], [400, '3,6V'], [480, 'OK']],
      [[40, '002'], [80, '2'], [120, 'Gang'], [250, 'L'], [290, 'Lampe B'], [400, '4,8V'], [480, 'Avvik 17']]],
  ];
  pages.forEach((lines, i) => {
    const p = doc.addPage([595, 842]);
    lines.forEach((l, j) => (Array.isArray(l) ? l : [[40, l]]).forEach(([x, t]) => p.drawText(t, { x, y: 800 - j * 18, size: 10, font })));
    p.drawText(`01.02.2026 10:00:00 - www.norik.no ${i + 1}/${pages.length}`, { x: 40, y: 30, size: 8, font });
    if (i === 0) p.drawImage(logo, { x: 444, y: 780, width: 123, height: 48 }); // logo i toppen – skal ikke tas med
    if (i === 0) p.drawImage(logo, { x: 0, y: 250, width: 595, height: 490 }); // forsidebilde av objektet (med bølgebånd nederst)
    if (lines[0] === 'Avvik') p.drawImage(logo, { x: 325, y: 800 - 4 * 18 - 190, width: 180, height: 180 }); // bilde i kort Id 17
  });
  return Buffer.from(await doc.save());
}
const c = (o) => ({ org_id: ORG, created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-20T10:00:00Z', client_updated_at: '2026-11-20T10:00:00Z', updated_by: ME, deleted_at: null, ...o });
const cust = c({ id: 'c1', name: 'Storgata Borettslag', org_no: '912345678', contact_name: 'Kari Nordmann', contact_phone: '99887766', contact_email: null, invoice_address: null, notes: null, external_ref: null });
const bld = c({ id: 'b1', customer_id: 'c1', name: 'Blokk A', address: 'Storgata 1', postal_code: '0155', city: 'Oslo', gnr_bnr: null, contact_name: 'Forvalter Fredrik', contact_phone: '900 11 222', contact_email: 'fredrik@forvalt.no', customers: { id: 'c1', name: 'Storgata Borettslag' }, notes: null, external_ref: null, project_number: 'P-100', project_history: [], customer_history: [{ customer_id: 'c0', name: 'Sørlandet Forvaltning AS', to: '2024-05-01' }] });
const inst = c({ id: 'i1', building_id: 'b1', discipline: 'brannalarm', name: 'Brannalarm, AutroSafe', manufacturer: 'Autronica', model: 'AutroSafe 4', serial_no: null, location: 'Kjeller', installed_year: 2015, description: null, external_ref: null });
const place = { ...inst, buildings: { id: 'b1', name: 'Blokk A', customer_id: 'c1', customers: { id: 'c1', name: 'Storgata Borettslag' } } };
const devs = [
  c({ id: 'd1', installation_id: 'i1', inspection_id: 'k1', inspection_result_id: 'r2', number: 12, title: 'Detektor feilet ved funksjonstest', description: 'Detektor 1.034 i trapp', action_text: 'Skifte detektor', location: 'Trapp A 2. etg', severity: 3, cost_estimate: 2500, responsible_profile_id: ME, responsible_text: null, due_date: '2026-11-15', status: 'apen', closed_at: null, closed_by: null, tenant_id: null, common_area: false }),
  c({ id: 'd2', installation_id: 'i1', inspection_id: null, inspection_result_id: null, number: 13, title: 'Orienteringsplan ikke oppdatert', description: null, action_text: null, location: null, severity: 1, cost_estimate: null, responsible_profile_id: null, responsible_text: 'Driftsleder', due_date: '2027-01-31', status: 'utbedret', closed_at: null, closed_by: null }),
];
const tpl = c({ id: 't1', discipline: 'brannalarm', name: 'Periodisk kontroll – brannalarmanlegg', description: 'NS 3960', version: 3, is_active: true });
const items = [
  c({ id: 'it1', template_id: 't1', sort_order: 10, section: 'Sentral', text: 'Brannalarmsentral uten feil', regulation_ref: 'NS 3960', guidance: null, default_deviation_title: 'Feil på sentral', default_deviation_action: null, default_severity: 3, measurement_type: 'none', measurement_unit: null, limit_min: null, limit_max: null }),
  c({ id: 'it2', template_id: 't1', sort_order: 20, section: 'Alarmorganer', text: 'Lydnivå', regulation_ref: 'NS 3960', guidance: null, default_deviation_title: null, default_deviation_action: null, default_severity: 3, measurement_type: 'number', measurement_unit: 'dB(A)', limit_min: 65, limit_max: null }),
];
const insp = c({ id: 'k1', number: 2611, installation_id: 'i1', report_customer: null, template_id: 't1', schedule_task_id: null, title: 'Periodisk kontroll – brannalarmanlegg', performed_by: ME, started_at: '2026-11-10T08:00:00Z', completed_at: null, status: 'utkast', summary: 'Ett kritisk avvik.', planned_year: 2026, planned_month: 11, planned_date: null, responsible_id: null, observer_id: null, hour_estimate: null, is_self_check: false, comment: null, declaration: null, purpose: 'Årlig kontroll', conclusion: null, condition: 'God', regulation_level: 'NS 3960:2019' });
const insp2 = c({ ...insp, id: 'k2', number: 2612, status: 'planlagt', started_at: null, completed_at: null, planned_year: 2027, planned_month: 3, comment: 'Ta med testgass' });
// Kontrollen fra i fjor, og mange kontroller på én gang (slås på i testene)
const K0 = { status: 'fullfort', completed_at: '2025-11-08T11:00:00Z', started_at: '2025-11-08T08:00:00Z' };
let many = 0;
let aar = null; // kontroller til årsrapporten
const results = [
  c({ id: 'r1', inspection_id: 'k1', checklist_item_id: 'it1', sort_order: 10, section: 'Sentral', item_text: 'Brannalarmsentral uten feil', regulation_ref: 'NS 3960', measurement_type: 'none', measurement_unit: null, limit_min: null, limit_max: null, result: 'ok', measured_value: null, measured_text: null, comment: null }),
  c({ id: 'r2', inspection_id: 'k1', checklist_item_id: 'it2', sort_order: 20, section: 'Alarmorganer', item_text: 'Lydnivå', regulation_ref: 'NS 3960', measurement_type: 'number', measurement_unit: 'dB(A)', limit_min: 65, limit_max: null, result: null, measured_value: null, measured_text: null, comment: 'For lavt i kjeller' }),
];
const cust2 = c({ id: 'c2', name: 'Agder Næringspark AS', org_no: null, contact_name: null, contact_phone: null, contact_email: null, invoice_address: null, notes: null, external_ref: null });
const sched = [c({ id: 's2', installation_id: 'i1', template_id: 't1', title: 'Kvartalskontroll', description: null, interval_months: 3, next_due: '2026-12-20', last_done_at: null, last_inspection_id: null, assigned_to: ME, active: true, installations: place }), c({ id: 's1', installation_id: 'i1', template_id: 't1', title: 'Årlig kontroll brannalarm', description: null, interval_months: 12, next_due: '2026-12-10', last_done_at: '2025-12-01T10:00:00Z', last_inspection_id: null, assigned_to: ME, active: true, installations: place })];
const profiles = [{ ...c({ id: ME, full_name: 'Ola Admin', email: 'admin@firma.no', phone: null, role: 'admin', customer_id: null, active: true, certificates: [{ id: 's1', name: 'NEMKO-sertifikat', number: '123.45-678', valid_from: null, valid_to: null, disciplines: ['elektro', 'termografi'] }, { id: 's2', name: 'Kontrollør brannalarm', number: 'BA-1', valid_from: null, valid_to: '2026-06-30', disciplines: ['brannalarm'] }] }) },
  { ...c({ id: 'p2', full_name: 'Tekniker Tom', email: 'tom@firma.no', phone: '12345678', role: 'tekniker', customer_id: null, active: true, certificates: [] }) }];
const actions = [c({ id: 'a1', deviation_id: 'd1', performed_by: ME, performed_at: '2026-11-21T09:00:00Z', comment: 'Bestilt ny detektor', new_status: null })];


const reqs = [];
const IMGS = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/lib/report/__fixtures__/images.json'), 'utf8'));
const imgBuf = (k) => Buffer.from(IMGS[k].split(',')[1], 'base64');
const bld2 = c({ ...bld, id: 'b2', name: 'Blokk B', address: 'Storgata 3' });
const inst2 = c({ ...inst, id: 'i2', building_id: 'b2', name: 'Nødlys', discipline: 'nodlys' });
const place2 = { ...inst2, buildings: { id: 'b2', name: 'Blokk B', customer_id: 'c1', customers: { id: 'c1', name: 'Storgata Borettslag' } } };
devs.push(
  c({ ...devs[0], id: 'd3', number: 14, title: 'For lavt lydnivå i kjeller', location: 'Kjellergang', severity: 2, due_date: '2027-01-31', status: 'apen', inspection_result_id: null }),
  c({ ...devs[0], id: 'd4', number: 9, title: 'Manuell melder skadet', location: 'Hovedinngang', severity: 2, due_date: null, status: 'utbedret', installation_id: 'i2', inspection_result_id: null }),
  c({ ...devs[0], id: 'd5', number: 16, title: 'Nødlysliste ikke oppdatert', location: 'Korridor øst', severity: null, kind: 'avvik', due_date: '2027-01-15', status: 'apen', installation_id: 'i2', inspection_result_id: null }),
  c({ ...devs[0], id: 'd6', number: 5, title: 'Sentral merket feil', location: null, severity: 1, due_date: null, status: 'lukket', closed_at: '2026-10-01T10:00:00Z', inspection_result_id: null }),
);
const BANK = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/sjekklister/sjekkpunktbank_v2.json'), 'utf8')).items.map((it, i) => c({ id: 'bk-' + it.code, code: it.code, fag: it.fag, area: it.modul, sort_order: (i + 1) * 10, text: it.text,
  applies_when: it.gjelder, guidance: it.guidance, criterion: it.kriterium, regulation_ref: it.ref, default_severity: it.sev, measurement_type: it.mt, keywords: it.keywords,
  status: i % 9 === 0 ? 'godkjent' : it.status === 'Må verifiseres' ? 'verifiseres' : 'kandidat', proposed_by: null, version: 1 }));
BANK.push(c({ id: 'bk-p1', code: null, fag: 'brannalarm', area: null, sort_order: 99999, text: 'Brannport i garasje lukker ved brannalarm', measurement_type: 'none', status: 'forslag', proposed_by: 'p2', proposal_note: 'Mangler i banken – kom opp på OBS', version: 1 }));
const photoOf = { d1: 'red', d3: 'blue', d4: 'cover', d6: 'green' };
const orders = [c({ id: 'o1', number: 7, title: 'Utbedring Blokk A', assignee_id: ME, status: 'apen', building_id: 'b1', due_date: '2026-12-15', description: null })];
const slow = {}; // tabell → forsinkelse i ms
function data(table, params) {
  const eq = (k) => { const v = params.get(k); return v && v.startsWith('eq.') ? v.slice(3) : null; };
  switch (table) {
    case 'profiles': return eq('id') ? profiles.filter((p) => p.id === eq('id')) : profiles;
    case 'customers': return eq('id') ? [cust] : [cust2, cust];
    case 'buildings': { const l = params.get('select')?.includes('customers') ? [{ ...bld, customers: cust }, { ...bld2, customers: cust }] : [bld, bld2]; return eq('id') ? l.filter((b) => b.id === eq('id')) : l; }
    case 'installations': return [place, place2];
    case 'deviations': {
      let l = devs.map((d) => ({ ...d, installations: d.installation_id === 'i2' ? place2 : place }));
      if (eq('id')) l = l.filter((d) => d.id === eq('id'));
      return l;
    }
    case 'deviation_actions': return eq('deviation_id') ? actions.filter((a) => a.deviation_id === eq('deviation_id')) : actions;
    case 'attachments': {
      if (params.get('or')) return [
        c({ id: 'dc1', customer_id: 'c1', building_id: null, kind: 'dokument', category: 'FDV/datablad', caption: 'Serviceavtale og FDV', file_name: 'FDV_Storgata.pdf', storage_path: 'fdv.pdf', mime_type: 'application/pdf', size_bytes: 2400000 }),
        c({ id: 'dc2', building_id: 'b1', kind: 'dokument', category: 'Brannkonsept', caption: 'Brannkonsept Blokk A', file_name: 'Brannkonsept_rev3.pdf', storage_path: 'bk.pdf', mime_type: 'application/pdf', size_bytes: 880000 }),
        c({ id: 'dc3', building_id: 'b1', kind: 'plantegning', caption: 'O-plan 1. etg', storage_path: 'plan.jpg', mime_type: 'image/jpeg', size_bytes: 400000 }),
        c({ id: 'dc4', building_id: 'b2', kind: 'dokument', category: 'Loggfil/konfig', caption: 'AutroSafe konfig', file_name: 'Config_B.xml', storage_path: 'cfg.xml', mime_type: 'application/xml', size_bytes: 52000 }),
      ];
      if (eq('building_id') && ['b1', 'b2'].includes(eq('building_id'))) return [c({ id: 'cov', building_id: eq('building_id'), kind: 'forside', storage_path: 'cover.jpg', mime_type: 'image/jpeg' })];
      const ids = params.get('deviation_id');
      if (ids && ids.startsWith('in.')) return ids.slice(4, -1).split(',').filter((id) => photoOf[id]).map((id) => c({ id: 'p' + id, deviation_id: id, kind: 'foto', storage_path: photoOf[id] + '.jpg', mime_type: 'image/jpeg' }));
      if (eq('deviation_id') && photoOf[eq('deviation_id')]) return [c({ id: 'px', deviation_id: eq('deviation_id'), kind: 'foto', storage_path: photoOf[eq('deviation_id')] + '.jpg', mime_type: 'image/jpeg' })];
      return [];
    }
    case 'work_orders': return orders;
    case 'checkpoint_bank': return BANK;
    case 'checklist_templates': return [tpl];
    case 'checklist_items': return params.get('select') === 'template_id' ? items.map((i) => ({ template_id: i.template_id })) : items;
    case 'inspections': {
      if (params.get('title')) return []; // import: ingen duplikat
      if (aar) return aar;
      if (eq('id') === 'k0') return [{ ...insp, id: 'k0', number: 2500, ...K0, installations: place }]; // fullført i fjor
      if (many) return Array.from({ length: many }, (_, n) => ({ ...insp, id: 'm' + n, number: 5000 + n, installations: place }));
      if (eq('id') === 'k2') return [{ ...insp2, installations: place }]; // planlagt kontroll
      if (params.get('select')?.startsWith('id,')) {
        const out = [];
        const months = [[0,6,0],[1,4,0],[2,8,1],[3,5,0],[4,3,0],[5,9,0],[7,6,0],[8,4,1],[9,10,2],[10,7,3]];
        let n = 0;
        for (const [m, done, ongoing] of months) {
          for (let i = 0; i < done; i++) out.push({ id: 'x' + (n++), installation_id: 'i1', status: 'fullfort', started_at: new Date(Date.UTC(2026, m, 5)).toISOString(), completed_at: new Date(Date.UTC(2026, m, 6)).toISOString() });
          for (let i = 0; i < ongoing; i++) out.push({ id: 'x' + (n++), installation_id: 'i1', status: 'utkast', started_at: new Date(Date.UTC(2026, m, 7)).toISOString(), completed_at: null });
        }
        return out;
      }
      return [{ ...insp, installations: place }, { ...insp, id: 'k0', number: 2500, status: 'fullfort', completed_at: '2025-11-08T11:00:00Z', started_at: '2025-11-08T08:00:00Z', installations: place }, { ...insp2, installations: place }, { ...insp2, id: 'k3', number: 2613, title: 'Årlig kontroll nødlys', installation_id: 'i2', status: 'utkast', started_at: '2026-11-28T08:00:00Z', installations: place2 }];
    }
    case 'inspection_results': if (eq('id')) return results.filter((r) => r.id === eq('id')); return results.map((r) => r.id === 'r2' ? r : r).concat([
      c({ id: 'rb', inspection_id: 'k1', sort_order: 90, section: 'Målinger', item_text: 'Batterispenning', measurement_type: 'number', measurement_unit: 'V', limit_min: null, limit_max: null, result: 'ok', measured_value: 13.82, measured_values: { lines: [{ label: 'Batteri 1', value: 13.82 }, { label: 'Batteri 2', value: 13.84 }] }, measured_text: null, comment: null }),
      c({ id: 'rs', inspection_id: 'k1', sort_order: 91, section: 'Målinger', item_text: 'Strømtrekk', measurement_type: 'number', measurement_unit: 'mA', limit_min: null, limit_max: null, result: null, measured_value: null, measured_text: null, comment: null }),c({ id: 'rx', inspection_id: 'k0', checklist_item_id: 'it2', sort_order: 20, section: 'Alarmorganer', item_text: 'Lydnivå', measurement_type: 'number', measurement_unit: 'dB(A)', limit_min: 65, limit_max: null, result: 'ok', measured_value: 68, measured_text: null, comment: null })]);
    case 'schedule_tasks': return sched;
    case 'form_templates': {
      const list = [
        c({ id: 'ftk', name: 'Elektrokjele', kind: 'fields', disciplines: ['elektro'], auto_add: false, sort_order: 55, is_active: true, definition: { with_templates: [tpl.id], fields: JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../../supabase/migrations/20270111000053_elektrokjele.sql'), 'utf8').match(/'fields', '(\[[\s\S]*?\n\s*\])'::jsonb/)[1]) } }),
        c({ id: 'fto', name: 'Brannøvelse', kind: 'checklist', disciplines: ['brannalarm'], auto_add: false, sort_order: 80, is_active: true, definition: { items: JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../../supabase/migrations/20270110000052_brannovelse.sql'), 'utf8').match(/select '(\[[\s\S]*?\])'::jsonb/)[1]) } }),
        c({ id: 'ft1', name: 'Brannalarmsentral', kind: 'fields', disciplines: ['brannalarm'], auto_add: true, sort_order: 10, is_active: true,
          definition: { fields: [{ key: 'fabrikat', label: 'Fabrikat', type: 'text' }, { key: 'risikoklasse', label: 'Risikoklasse', type: 'select', options: ['1', '2'] }] } }),
        c({ id: 'ft2', name: 'Utstyr', kind: 'table', disciplines: ['brannalarm'], auto_add: false, sort_order: 20, is_active: true,
          definition: { columns: [{ key: 'type', label: 'Type', type: 'text' }, { key: 'merke', label: 'Merke', type: 'text' }, { key: 'anskaffet', label: 'Anskaffet', type: 'date' }] } }),
        c({ id: 'ft9', name: 'Nødlysliste', kind: 'table', disciplines: ['nodlys'], auto_add: false, sort_order: 90, is_active: true,
          definition: { columns: [{ key: 'nr', label: 'Nr', type: 'text' }, { key: 'etasje', label: 'Etg', type: 'text' }, { key: 'plassering', label: 'Plassering', type: 'text' }, { key: 'lystype', label: 'Lystype', type: 'select', options: ['Ledelys', 'Markeringslys'] }, { key: 'armatur', label: 'Armatur', type: 'text' }, { key: 'batteri', label: 'Batteri', type: 'text' }, { key: 'kommentar', label: 'Kommentar', type: 'text' }] } }),
      ];
      return eq('id') ? list.filter((x) => x.id === eq('id')) : list;
    }
    case 'inspection_forms': return [
      c({ id: 'ifk', inspection_id: 'k1', template_id: 'ftk', title: 'Elektrokjele', kind: 'fields', sort_order: 55, definition: { fields: JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../../supabase/migrations/20270111000053_elektrokjele.sql'), 'utf8').match(/'fields', '(\[[\s\S]*?\n\s*\])'::jsonb/)[1]) }, data: { values: { antall_elementer: '6', element_effekt: '5', element_spenning: '230', element_kobling: 'Trekant' } } }),
      c({ id: 'if4', inspection_id: 'k1', template_id: 'ft3', title: 'Styringer', kind: 'table', sort_order: 40,
        definition: { columns: [{ key: 'styring', label: 'Styring', type: 'text' }, { key: 'adresse', label: 'Adresse', type: 'text' }, { key: 'utlost_av', label: 'Utløses av', type: 'text' }, { key: 'kommentar', label: 'Kommentar', type: 'text' }],
          preset_keys: ['styring'], status_label: 'Resultat', status_labels: { ok: 'OK', avvik: 'Feil', ia: 'Ikke testet' }, status_after: 'utlost_av' },
        data: { rows: [{ id: 's1', values: { styring: 'Branndører/holdemagneter', adresse: '3.012' }, status: 'ok' }, { id: 's2', values: { styring: 'Ventilasjon (stopp/røykspjeld)' }, status: null }, { id: 's3', values: { styring: 'Heis (nedkjøring)' }, status: null }] } }),
      c({ id: 'if3', inspection_id: 'k1', template_id: null, title: 'Detektorliste', kind: 'detectors', sort_order: 30, include_in_report: false,
        definition: { columns: [{ key: 'adresse', label: 'Adresse', type: 'text' }, { key: 'type', label: 'Type', type: 'select', options: ['Røyk', 'Manuell melder'] }, { key: 'sone', label: 'Sone/sløyfe', type: 'text' }, { key: 'plassering', label: 'Plassering', type: 'text' }] },
        data: { rows: [{ id: 'z1', values: { adresse: '1.001', type: 'Manuell melder', sone: '1', plassering: 'Inngang' }, tested: true, last_tested: '2026-12-03' }, { id: 'z2', values: { adresse: '1.002', type: 'Røyk', sone: '1', plassering: 'Gang' }, tested: false, last_tested: null }] } }),
      c({ id: 'if1', inspection_id: 'k1', template_id: 'ft2', title: 'Utstyr', kind: 'table', sort_order: 10,
        definition: { columns: [{ key: 'type', label: 'Type', type: 'text' }, { key: 'merke', label: 'Merke', type: 'text' }, { key: 'testet', label: 'Testet', type: 'yesno' }] },
        data: { rows: [{ id: 'r1', values: { type: 'Port', merke: 'Test', testet: 'ja' }, status: 'avvik' }, { id: 'r2', values: { type: 'Dørstyring', merke: 'Egne' }, status: 'ok' }] } }),
      c({ id: 'if2', inspection_id: 'k1', template_id: 'ft1', title: 'Brannalarmsentral', kind: 'fields', sort_order: 5,
        definition: { fields: [{ key: 'h1', label: 'Sentral', type: 'heading' }, { key: 'fabrikat', label: 'Fabrikat', type: 'text' }, { key: 'sentraltype', label: 'Sentraltype', type: 'text' }, { key: 'programvareversjon', label: 'Programvareversjon', type: 'text' }, { key: 'konfig_lagret', label: 'Kopi av konfigurasjon tatt', type: 'yesno' }, { key: 'antall_sloyfer', label: 'Antall sløyfer', type: 'text' }, { key: 'antall_detektorer', label: 'Antall detektorer', type: 'text' }, { key: 'antall_manuelle', label: 'Antall manuelle meldere', type: 'text' }, { key: 'batterikapasitet', label: 'Batterikapasitet', type: 'text' }] }, data: { values: { fabrikat: 'Nortek', batterikapasitet: '12V/7,5Ah' } } }),
    ];
    case 'user_access': return [];
    case 'tenants': return [c({ id: 'tn1', building_id: 'b1', name: 'Kiwi Storgata', area: '1. etg', contact_name: null, contact_email: null, contact_phone: null, note: null, active: true, previous_names: [{ name: 'Rimi Storgata', until: '2025-06-01T00:00:00Z' }], sort_order: 0 })];
    case 'luminaires': return [c({ id: 'l1', produsent: 'Eaton', modell: 'Mini', merke: null, variant: null, artnr: 'X1', beskrivelse: null, lystype: ['markeringslys'], batteri: { type: 'NiMH', spenning_v: 4.8, kapasitet_mah: 1200 }, data: {}, active: true })];
    case 'inspection_measurements': return [c({ id: 'm1', inspection_id: 'k1', installation_id: 'i1', kind: 'isolasjon', label: 'Kurs 1', value: 500, unit: 'MΩ', values: null, sort_order: 1, result_id: null, notes: null, measured_at: '2026-11-10T10:00:00Z' })];
    case 'organizations': return [{ id: ORG, name: 'Testfirma Elektro AS', org_no: '912345678', address: null, phone: null, email: null, logo_path: null }];
    default: return [];
  }
}

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(DIST, p);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mjs': 'text/javascript' }[ext] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  const browser = await chromium.launch();
  const OUTDIR = process.env.E2E_OUT || '';
  if (OUTDIR) fs.mkdirSync(OUTDIR, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.route('https://mock.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname.startsWith('/storage/v1/object/sign/attachments') && req.method() === 'POST') {
      const { paths } = JSON.parse(req.postData());
      if (!paths) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ signedURL: '/object/sign/attachments/x.jpg?token=x' }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(paths.map((p) => ({ path: p, signedURL: '/object/sign/attachments/' + p + '?token=x', error: null }))) });
    }
    if (url.pathname.startsWith('/storage/v1/object/sign/attachments/')) {
      const name = url.pathname.split('/').pop().replace('.jpg', '');
      return route.fulfill({ status: 200, contentType: 'image/png', body: imgBuf(IMGS[name] ? name : 'cover') });
    }
    if (url.pathname.startsWith('/storage/v1/object/attachments/') && req.method() === 'GET') return route.fulfill({ status: 200, contentType: 'image/png', body: imgBuf('cover') });
    if (url.pathname.startsWith('/functions/v1/admin-users')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ link: 'https://mock.supabase.co/auth/v1/verify?token=abc&type=recovery', email: 'tom@firma.no' }) });
    if (url.pathname.startsWith('/rest/v1/') && (req.method() === 'POST' || req.method() === 'DELETE')) {
      const tbl = url.pathname.split('/')[3];
      reqs.push(req.method() + ' ' + tbl + (tbl === 'rpc' ? '/' + url.pathname.split('/')[4] : '') + ' ' + (req.postData() || url.search).slice(0, 600));
      let body = []; try { body = JSON.parse(req.postData() || '[]'); } catch {}
      const rows = (Array.isArray(body) ? body : [body]).map((r) => ({ id: 'new-' + Math.random().toString(36).slice(2, 8), number: 99, ...r }));
      const single = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(tbl === 'rpc' ? null : single ? rows[0] : rows) });
    }
    if (url.pathname.startsWith('/storage/v1/object/') && req.method() === 'POST') { reqs.push('UPLOAD ' + url.pathname.slice(0, 120)); return route.fulfill({ status: 200, contentType: 'application/json', body: '{"Key":"x"}' }); }
    if (url.pathname.startsWith('/rest/v1/') && req.method() === 'PATCH') { reqs.push('PATCH ' + url.pathname.split('/')[3] + ' ' + (req.postData() || '').slice(0, 600));
      const id = (url.searchParams.get('id') || '').replace('eq.', '');
      const tbl = url.pathname.split('/')[3];
      let rows = (data(tbl, new URLSearchParams()) || []).filter((x) => x.id === id).map((x) => Object.assign(x, JSON.parse(req.postData())));
      // Vedlegg ligger ikke i en fast liste i mocken: svar med raden som ble endret
      if (!rows.length && tbl === 'attachments' && id) rows = [c({ id, ...JSON.parse(req.postData()) })];
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
    }
    if (url.pathname.startsWith('/rest/v1/')) {
      const tb = url.pathname.split('/')[3];
      if (slow[tb]) await new Promise((r) => setTimeout(r, slow[tb])); // tregt nett
      const rows = data(tb, url.searchParams);
      const single = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(single ? rows[0] ?? null : rows) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: ME, email: 'admin@firma.no' }) });
  });
  await page.goto('http://localhost:' + PORT + '/');
  const setScope = (sc) => page.evaluate(([ME, sc]) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem('sb-mock-auth-token', JSON.stringify({ access_token: 'x', refresh_token: 'y', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: ME, email: 'admin@firma.no', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} } }));
    localStorage.setItem('ik.scope', JSON.stringify(sc));
    localStorage.setItem('ik.tree.fav.' + ME, JSON.stringify([{ kind: 'building', id: 'b1', label: 'Storgata Borettslag › Blokk A' }]));
    localStorage.setItem('ik.tree.recent.' + ME, JSON.stringify([{ kind: 'customer', id: 'c1', label: 'Storgata Borettslag' }]));
  }, [ME, sc]);
  const shot = (n) => OUTDIR ? page.screenshot({ path: OUTDIR + '/' + n + '.png' }) : null;
  const go=async(h)=>{ await page.goto('http://localhost:' + PORT + '/#'+h); await page.reload(); await page.waitForTimeout(2500); };
  // E2E_SCOPE=building:b1 gir skjermbilder med et valgt bygg
  await setScope(process.env.E2E_SCOPE ? { kind: process.env.E2E_SCOPE.split(':')[0], id: process.env.E2E_SCOPE.split(':')[1], label: process.env.E2E_SCOPE.split(':')[2] || '' } : { kind: 'all' });
  // E2E_PAGES=1 E2E_OUT=<mappe>: bare skjermbilder av hovedsidene (før/etter-sammenligning av utseendet)
  if (process.env.E2E_PAGES) {
    const pages = [['oversikt', '/'], ['kunder', '/kunder'], ['kunde', '/kunder/c1'], ['bygg', '/bygg/b1'], ['anlegg', '/anlegg/i1'],
      ['kontroller', '/kontroller'], ['kontroll', '/kontroller/k1'], ['avvik', '/avvik'], ['avvik_detalj', '/avvik/d1'], ['ordre', '/ordre'], ['dokumenter', '/dokumenter']];
    for (const [n, r] of pages) { await go(r); await page.screenshot({ path: OUTDIR + '/' + n + '.png', fullPage: true }); }
    await browser.close(); server.close(); return;
  }


  const dlg = () => page.locator('[role="dialog"]').last();
  const btn = (n) => () => page.getByRole('button', { name: n }).first().click();
  const notes = async () => (await page.locator('.mantine-Notification-root').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')).join(' | ');
  const SAVE = /^(Fullfør|Koble til|Lagre|Opprett|Legg til|Lagre endringer|Registrer|Planlegg|Lukk avvik|Opprett ordre|Start nytt prosjekt|Legg til \d+.*)$/;
  async function fillRequired() {
    // Felt som venter på data er sperret; vent til de er klare
    await dlg().getByPlaceholder(/^Henter/).first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
    const inputs = dlg().locator('input[required], textarea[required]');
    for (let k = 0; k < await inputs.count(); k++) {
      const el = inputs.nth(k);
      if (!(await el.isVisible()) || (await el.inputValue().catch(() => ''))) continue;
      if ((await el.getAttribute('readonly')) !== null || (await el.getAttribute('aria-haspopup'))) {
        await el.click(); await page.waitForTimeout(300);
        const opt = page.locator('[role="option"]:visible').first(); if (await opt.count()) await opt.click();
      } else await el.fill((await el.getAttribute('type')) === 'number' ? '1' : 'Test ' + k);
    }
  }
  const failures = [];
  const realErrors = () => errors.filter((e) => !/ERR_TUNNEL|ERR_NAME|ERR_CONNECTION|Failed to load resource/.test(e));
  async function flow(name, route, open, expect, opts = {}) {
    if (process.env.E2E_ONLY && !new RegExp(process.env.E2E_ONLY).test(name)) return;
    errors.length = 0; reqs.length = 0;
    let problem = '';
    try {
      await go(route);
      await open();
      await page.waitForTimeout(700);
      if (await page.locator('[role="dialog"]').count()) {
        await fillRequired(); if (opts.fill) await opts.fill(dlg());
        const btns = dlg().locator('button:not([disabled])');
        const labels = (await btns.allInnerTexts()).map((l) => l.trim());
        const idx = labels.reduce((acc, l, ix) => (SAVE.test(l) ? ix : acc), -1);
        if (idx < 0) throw new Error('fant ikke lagreknapp: ' + labels.join(' | '));
        await btns.nth(idx).click();
      }
      await page.waitForTimeout(1500);
      await shot(name);
      if (await page.locator('[role="dialog"]').count()) problem = 'dialogen er fortsatt åpen. Meldinger: ' + (await notes() || 'ingen');
      else if (!reqs.some((r) => expect.test(r))) problem = 'forventet ' + expect + ', fikk: ' + (reqs.join(' || ').slice(0, 300) || 'ingen skriving');
      else if (opts.note && !opts.note.test(await notes())) problem = 'forventet melding ' + opts.note + ', fikk: ' + await notes();
    } catch (e) { problem = (process.env.E2E_FULLERR ? e.message : e.message.split('\n')[0]); }
    if (!problem && realErrors().length) problem = 'JS-feil: ' + realErrors().join(' | ').slice(0, 300);
    console.log(problem ? '✗' : '✓', name, problem);
    if (problem) failures.push(name + ': ' + problem);
  }
  async function del(name, route, open, table) {
    await flow(name, route, async () => {
      await open(); await page.waitForTimeout(500);
      await page.locator('[role="dialog"]').last().getByRole('button', { name: /^Slett$/ }).click();
    }, new RegExp('PATCH ' + table + ' \\{"deleted_at"'), { note: /Slettet/ });
  }

  // Opprett og endre
  await flow('ny_kunde', '/kunder', async () => { await btn('Ny kunde')(); await page.waitForTimeout(500); await dlg().getByLabel('Navn').fill('Testkunde AS'); await page.keyboard.press('Escape'); }, /POST customers/);
  await flow('rediger_kunde', '/kunder/c1', btn('Rediger'), /PATCH customers/, { note: /Lagret/ });
  await flow('kunde_tekst_epost', '/kunder/c1', btn('Rediger'), /PATCH customers .*"mail_note":"Vaktmester/, {
    fill: async (d) => { await d.getByLabel('Ekstra tekst i e-post med rapporter').fill('Vaktmester Ola Hansen følger opp kontrollene for alle barnehagene. Ta kontakt med ham ved spørsmål.'); await d.getByLabel('Ekstra tekst i e-post med rapporter').scrollIntoViewIfNeeded(); await shot('kunde_tekst_epost_skjema'); },
  });
  await flow('nytt_bygg', '/kunder/c1', btn('Nytt bygg'), /POST buildings/);
  await flow('rediger_bygg', '/bygg/b1', btn('Rediger'), /PATCH buildings/, { note: /Lagret/ });
  await flow('nytt_anlegg', '/bygg/b1', btn('Nytt anlegg'), /POST installations/);
  await flow('rediger_anlegg', '/anlegg/i1', btn('Rediger'), /PATCH installations/);
  await flow('ny_kontroll_fra_anlegg', '/anlegg/i1', btn('Ny kontroll'), /POST inspections/, { note: /planlagt/ });
  await flow('ny_oppgave_fra_anlegg', '/anlegg/i1', btn('Ny oppgave'), /POST schedule_tasks/);
  await flow('ny_kontroll', '/kontroller', btn('Ny kontroll'), /POST inspections/);
  // Tregt nett: skjemaet skal ikke påstå at det mangler anlegg mens listen hentes
  slow.installations = 7000;
  await flow('ny_kontroll_tregt_nett', '/kontroller', async () => {
    await btn('Ny kontroll')(); await page.waitForTimeout(700);
    if (await dlg().getByText(/Ingen anlegg ennå/).count()) throw new Error('viser «Ingen anlegg ennå» mens listen hentes');
    await dlg().getByPlaceholder('Henter anlegg …').waitFor({ timeout: 3000 });
  }, /POST inspections/);
  delete slow.installations;
  // Planlagt kontroll starter når noe krysses av i et vedlegg
  await flow('vedlegg_starter_kontroll', '/kontroller/k2?fane=vedlegg', async () => {
    await page.getByText('Detektorliste', { exact: true }).first().click(); await page.waitForTimeout(500);
    await dlg().getByLabel('Testet 1.002').click();
  }, /PATCH inspections .*"status":"utkast"/);
  await flow('planlegging', '/kontroller/k1', async () => { await page.getByRole('button', { name: 'Flere valg' }).click(); await page.waitForTimeout(300); await page.getByRole('menuitem', { name: /Planlegging/ }).click(); }, /PATCH inspections/);
  await flow('opplysninger', '/kontroller/k1?fane=rapport', async () => { await page.getByLabel('Konklusjon').fill('Anlegget fungerer.'); await page.getByRole('tabpanel').getByRole('button', { name: 'Lagre' }).click(); }, /PATCH inspections .*Anlegget fungerer/, { note: /lagret/ });
  // Fullføre på nettsiden: spør først, sier fra om ubesvarte punkter og foreslår dagens dato
  await flow('fullfor_kontroll', '/kontroller/k1', async () => {
    await btn('Marker fullført')(); await dlg().getByText(/ikke besvart/).waitFor({ timeout: 3000 });
    if (reqs.some((r) => /PATCH inspections/.test(r))) throw new Error('ble fullført uten å spørre');
    if (await dlg().getByLabel('Kontrolldato').inputValue() !== new Date().toLocaleDateString('sv').split('-').reverse().join('.')) throw new Error('foreslår ikke dagens dato');
    await page.waitForTimeout(400); await shot('fullfor_dialog');
  }, /PATCH inspections .*"status":"fullfort".*"completed_at":"20/, { note: /Kontrollen er fullført/ });
  // Gjenåpning beholder datoen, og den foreslås når kontrollen fullføres igjen
  // Infovindu når pekeren hviler på et avvik: alt om avviket, uten å stjele klikkene
  const orig = { ...devs[1] };
  Object.assign(devs[1], { title: 'Signaldioden viser batterifeil', status: 'apen', severity: 2, form_id: 'f1', form_row_id: 'r', inspection_id: 'k1', location: '1.etg · Gang ved kjøkken', due_date: null, created_by: ME,
    description: 'Nødlysliste nr 150A – 1.etg · Gang ved kjøkken\nLystype: Markeringslys\nArmatur: LED-X\nSpenning: 230V\nKommentar: 4,8V / 1,2Ah NiMh', action_text: 'Batteriskift.' });
  const popup = page.locator('[data-avvik-info]');
  await flow('avvik_infovindu', '/avvik', async () => {
    const card = page.locator('button[aria-pressed]').filter({ hasText: 'Signaldioden viser batterifeil' });
    await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); // rulling lukker vinduet
    await card.hover(); await page.waitForTimeout(150); if (await popup.count()) throw new Error('vises før pekeren har hvilt');
    await popup.waitFor({ timeout: 3000 });
    const t = (await popup.innerText()).replace(/\s+/g, ' ');
    for (const x of ['2 – Må utbedres', '#13', 'Nr. i nødlysliste 150A', 'Armatur LED-X', 'Tiltak Batteriskift.', 'Ansvarlig Driftsleder', 'Kontroll 2611', 'Registrert']) if (!t.includes(x)) throw new Error('mangler «' + x + '» i: ' + t);
    if (t.split('Gang ved kjøkken').length !== 2) throw new Error('plasseringen gjentas: ' + t);
    await shot('avvik_infovindu_kort');
    await card.click(); if (await popup.count()) throw new Error('blir stående etter klikk'); if (await card.getAttribute('aria-pressed') !== 'true') throw new Error('klikket valgte ikke kortet');
    await card.click(); await page.mouse.move(5, 5);
    // Listen, nederst til høyre: vinduet holder seg inne på skjermen
    await page.locator('label').filter({ hasText: /^Liste$/ }).click(); const cell = page.locator('tbody tr').filter({ hasText: 'Detektor feilet' }).locator('td').last();
    await cell.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await cell.hover(); await popup.waitFor({ timeout: 3000 });
    const b = await popup.boundingBox(), v = page.viewportSize(); if (b.x < 0 || b.y < 0 || b.x + b.width > v.width || b.y + b.height > v.height) throw new Error('stikker utenfor: ' + JSON.stringify(b));
    if (!/Siste utbedring\s+21\.11\.2026/.test(await popup.innerText())) throw new Error('mangler siste utbedring');
    await shot('avvik_infovindu_liste'); await page.mouse.move(5, 5); await popup.waitFor({ state: 'detached', timeout: 2000 });
    await page.locator('label').filter({ hasText: /^Kort$/ }).click(); await page.mouse.move(5, 5);
    await go('/anlegg/i1'); await page.getByText('Detektor feilet ved funksjonstest').first().hover(); await popup.waitFor({ timeout: 3000 }); await shot('avvik_infovindu_anlegg'); await page.mouse.move(5, 5);
    reqs.push('ok');
  }, /^ok$/);
  for (const k of Object.keys(devs[1])) if (!(k in orig)) delete devs[1][k];
  Object.assign(devs[1], orig);
  await flow('last_ned_rapport', '/kontroller/k1', async () => {
    const dl = page.waitForEvent('download', { timeout: 40000 }); await btn('Last ned rapport')(); const f = await dl;
    if (!/\.pdf$/.test(f.suggestedFilename())) throw new Error('fikk ' + f.suggestedFilename());
    const buf = require('fs').readFileSync(await f.path()); if (buf.subarray(0, 4).toString() !== '%PDF' || buf.length < 20000) throw new Error('ikke en gyldig PDF: ' + buf.length);
    if (process.env.E2E_OUT) await f.saveAs(process.env.E2E_OUT + '/rapport.pdf');
    reqs.push('ok');
  }, /^ok$/);
  await flow('gjenapne_kontroll', '/kontroller/k0', async () => {
    await btn('Gjenåpne')(); await page.waitForTimeout(600);
    if (reqs.some((r) => /PATCH inspections .*completed_at/.test(r))) throw new Error('gjenåpning rører kontrolldatoen');
    K0.status = 'utkast'; await go('/kontroller/k0'); await btn('Marker fullført')();
    if (await dlg().getByLabel('Kontrolldato').inputValue() !== '08.11.2025') throw new Error('foreslår ikke datoen fra sist');
    await page.waitForTimeout(400); await shot('fullfor_igjen');
  }, /PATCH inspections .*"status":"fullfort".*"completed_at":"2025-11-08T11:00:00/);
  K0.status = 'fullfort';
  await flow('fullfor_flere', '/kontroller', async () => {
    await page.getByRole('checkbox', { name: 'Velg 2611' }).first().check(); await btn(/^Valgte/)(); await page.getByRole('menuitem', { name: /Sett som fullført/ }).click();
    await dlg().getByText(/1 kontroll har ubesvarte punkter/).waitFor({ timeout: 3000 }); await page.waitForTimeout(400); await shot('fullfor_flere_dialog');
  }, /PATCH inspections .*"status":"fullfort"/, { note: /Kontrollen er fullført/ });
  // Lange lister: 100 rader om gangen, men «Velg alle» gjelder alle
  many = 250;
  await flow('kontroller_vis_flere', '/kontroller', async () => {
    const n = () => page.locator('tbody tr').count();
    if (await n() !== 100) throw new Error('viser ' + await n() + ' rader, ikke 100');
    await page.getByRole('button', { name: 'Vis flere (150 til)' }).click(); if (await n() !== 200) throw new Error('viser ikke 100 flere');
    await page.getByRole('checkbox', { name: 'Velg alle' }).check(); await page.getByRole('button', { name: 'Valgte (250)' }).waitFor({ timeout: 3000 });
    reqs.push('ok');
  }, /^ok$/);
  many = 0;

  // Rette prosjektnummeret: spør om hvilke kontroller som skal få det. Fullførte er ikke valgt på forhånd
  await flow('rett_prosjekt_kontroller', '/bygg/b1', async () => {
    await btn('Rett nummeret')();
    await dlg().getByLabel('Prosjektnummer').fill('P-150');
    await dlg().getByRole('button', { name: 'Lagre' }).click();
    await page.getByText('Sette P-150 på kontrollene også?').waitFor({ timeout: 8000 }); await page.waitForTimeout(400);
    if (await dlg().getByLabel(/^Fullført uten prosjektnummer/).isChecked()) throw new Error('fullførte skal ikke være valgt på forhånd');
    if (process.env.E2E_OUT) await page.screenshot({ path: process.env.E2E_OUT + '/prosjekt_kontroller.png' });
    await dlg().getByLabel(/^Ikke fullført/).uncheck();
    if (!(await dlg().getByRole('button', { name: 'Ingen valgt' }).isDisabled())) throw new Error('kan lagre uten valg');
    await dlg().getByLabel(/^Fullført uten prosjektnummer/).check();
    const patched = page.waitForRequest((x) => x.method() === 'PATCH' && x.url().includes('/rest/v1/inspections'));
    await dlg().getByRole('button', { name: 'Sett på 1 kontroll' }).click();
    if (!(await patched).url().includes('k0')) throw new Error('feil kontroll ble endret: ' + (await patched).url());
  }, /PATCH inspections .*"project_number":"P-150"/, { note: /Prosjektnummeret er satt på 1 kontroll/ });
  await flow('nytt_prosjekt', '/bygg/b1', async () => {
    await btn('Nytt prosjekt')();
    await dlg().getByLabel('Prosjektnummer').fill('P-200');
    await dlg().getByRole('button', { name: 'Start nytt prosjekt' }).click();
    // Spørsmålet om kontroller uten nummer: svar nei her
    await page.getByText('Sette P-200 på kontrollene også?').waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: 'Nei takk' }).click();
  }, /PATCH buildings .*"project_number":"P-200","project_history":\[\{"number":"P-1[05]0"/);
  await flow('ny_leietaker', '/bygg/b1', btn('Ny leietaker'), /POST tenants .*"building_id":"b1"/);
  await flow('nytt_navn_leietaker', '/bygg/b1', async () => { await page.getByRole('button', { name: 'Rediger Kiwi Storgata' }).click(); await page.waitForTimeout(400); await dlg().getByLabel('Navn').fill('Rema Storgata'); },
    /PATCH tenants .*"previous_names":\[.*"name":"Kiwi Storgata"/);
  await flow('avvik_leietaker', '/avvik/d1', async () => { await page.getByRole('textbox', { name: 'Leietaker' }).click(); await page.getByRole('option', { name: 'Fellesareal' }).click(); await btn('Lagre')(); }, /PATCH deviations .*"common_area":true/);
  await flow('avvik_lagre', '/avvik/d1', async () => { await page.getByLabel('Lokasjon').fill('Trapp B'); await btn('Lagre')(); }, /PATCH deviations .*Trapp B/, { note: /lagret/ });
  const flyttShot = async (n) => { if (process.env.E2E_OUT) { await page.waitForTimeout(400); await page.screenshot({ path: process.env.E2E_OUT + '/' + n + '.png' }); } };
  // Sertifikater: egen side, med fag de brukes på
  await flow('sertifikat_nytt', '/sertifikater', async () => {
    if (!(await page.getByText('Utløpt').count()) || !(await page.getByText('Uten sertifikat: Tekniker Tom').count())) throw new Error('mangler status på siden');
    await flyttShot('sertifikater'); await btn('Nytt sertifikat')();
  }, /PATCH profiles .*"certificates":\[\{"name":"FG-sertifikat","number":null,"disciplines":\["brannalarm"\]/, { fill: async (d) => {
    await d.getByRole('textbox', { name: 'Person' }).click(); await page.getByRole('option', { name: 'Tekniker Tom' }).click();
    await d.getByLabel('Sertifikat').first().fill('FG-sertifikat');
    await d.getByRole('textbox', { name: 'Brukes på' }).click(); await page.getByRole('option', { name: 'Brannalarm' }).click(); await d.getByLabel('Nummer').click(); await flyttShot('sertifikat_nytt_dialog');
  } });
  await flow('sertifikat_rediger', '/sertifikater', async () => { await page.locator('tbody tr').first().getByRole('button', { name: 'Rediger' }).click(); }, /PATCH profiles .*"name":"NEMKO-sertifikat"/, { note: /Lagret/ });
  await flow('sertifikat_slett', '/sertifikater', async () => { await page.locator('tbody tr').first().getByRole('button', { name: 'Slett' }).click(); await page.waitForTimeout(400); await dlg().getByRole('button', { name: 'Slett' }).click(); }, /PATCH profiles .*"certificates":\[/, { note: /Slettet/ });
  // Tekniker: bare egne sertifikater, uten valg av person
  profiles[0].role = 'tekniker'; const fraTom = profiles[1].certificates; profiles[1].certificates = [{ id: 's9', name: 'Toms sertifikat', disciplines: [] }];
  await page.reload();
  await flow('sertifikat_eget', '/', async () => {
    await page.locator('header button').last().click(); await page.getByRole('menuitem', { name: 'Mine sertifikater' }).click(); await page.waitForTimeout(700);
    if (await page.getByText('Toms sertifikat').count()) throw new Error('ser andres sertifikat');
    await flyttShot('sertifikat_eget'); await btn('Nytt sertifikat')(); await page.waitForTimeout(300);
    if (await dlg().getByRole('textbox', { name: 'Person' }).count()) throw new Error('tekniker skal ikke velge person');
  }, /PATCH profiles .*"certificates"/);
  profiles[0].role = 'admin'; profiles[1].certificates = fraTom; await page.reload(); await page.waitForTimeout(800);
  // Årsrapport: kontroller og timer per tekniker, og timer ført rett i listen
  const kontroll = (n, mnd, over) => ({ ...insp, id: 'aa' + n, number: 6000 + n, status: 'fullfort', planned_year: 2026, planned_month: mnd, title: 'Årskontroll', started_at: `2026-${String(mnd).padStart(2, '0')}-10T08:00:00Z`,
    completed_at: `2026-${String(mnd).padStart(2, '0')}-10T12:00:00Z`, hours_spent: null, installations: place, ...over });
  const elektro = { title: 'Elkontroll næring', installations: { ...place2, discipline: 'elektro' } };
  aar = [kontroll(1, 2, { hours_spent: 6.5 }), kontroll(2, 4, { hours_spent: 12, ...elektro }), kontroll(3, 9, elektro), kontroll(4, 11, { hours_spent: 4 }),
    kontroll(5, 5, { performed_by: 'p2', hours_spent: 8 }), kontroll(6, 6, { performed_by: null }), kontroll(7, 3, { completed_at: '2025-03-10T12:00:00Z', hours_spent: 99 })];
  const velgAar = async () => { await page.getByRole('textbox', { name: 'År', exact: true }).click(); await page.getByRole('option', { name: '2026' }).click(); await page.waitForTimeout(300); };
  await page.reload();
  await flow('arsrapport', '/arsrapport', async () => {
    await velgAar(); await page.getByText('1 fullført kontroll i 2026 mangler «Utføres av»').waitFor({ timeout: 3000 });
    const rad = (await page.locator('tbody tr').first().innerText()).replace(/\s+/g, ' ');
    if (rad !== 'Ola Admin 4 22,5 1') throw new Error('feil sum: ' + rad);
    await flyttShot('arsrapport_alle'); await page.getByRole('button', { name: 'Ola Admin' }).click();
    await page.getByText('4 kontroller · 22,5 timer', { exact: true }).waitFor({ timeout: 3000 }); await flyttShot('arsrapport_en');
    const [fil] = await Promise.all([page.waitForEvent('download'), btn('Last ned Excel')()]);
    // Uten UTF-8 i miljøet gir Chromium navnet «download» når det har Å i seg
    if (!/^(Årsrapport 2026 - Ola Admin\.xlsx|download)$/.test(fil.suggestedFilename())) throw new Error('feil filnavn: ' + fil.suggestedFilename());
    await page.getByRole('textbox', { name: 'Fag eller sertifikat' }).click(); await page.getByRole('option', { name: 'Brannalarm', exact: true }).click();
    await page.getByText('2 kontroller · 10,5 timer', { exact: true }).waitFor({ timeout: 3000 });
    await page.getByRole('textbox', { name: 'Fag eller sertifikat' }).click(); await page.getByRole('option', { name: 'Alle fag' }).click();
    const felt = page.getByLabel(/^Timer på/).nth(2); await felt.fill('9,5'); await felt.press('Enter');
    await page.getByText('4 kontroller · 32 timer', { exact: true }).waitFor({ timeout: 4000 });
  }, /PATCH inspections .*"hours_spent":9.5/);
  // Tekniker: bare egne tall, uten valg av person
  profiles[0].role = 'tekniker'; await page.reload();
  await flow('arsrapport_egen', '/', async () => {
    await page.locator('header button').last().click(); await page.getByRole('menuitem', { name: 'Min årsrapport' }).click(); await page.waitForTimeout(700); await velgAar();
    if (await page.getByRole('textbox', { name: 'Tekniker' }).count() || await page.getByText('mangler «Utføres av»').count()) throw new Error('tekniker ser andres tall');
    await page.getByText('4 kontroller · 32 timer', { exact: true }).waitFor({ timeout: 3000 });
    const felt = page.getByLabel(/^Timer på/).nth(2); await felt.fill(''); await felt.blur();
  }, /PATCH inspections .*"hours_spent":null/);
  // Før migrasjon 61: antallet vises, timene er låst
  aar = aar.map(({ hours_spent, ...k }) => k); await page.reload();
  await flow('arsrapport_uten_migrasjon', '/arsrapport', async () => {
    await velgAar(); await page.getByText('Databasen mangler migrasjon 61').waitFor({ timeout: 3000 });
    if (!(await page.getByLabel(/^Timer på/).first().isDisabled())) throw new Error('timer kan føres uten kolonnen');
    reqs.push('ok');
  }, /^ok$/);
  aar = null; profiles[0].role = 'admin'; await page.reload(); await page.waitForTimeout(800);
  // Avvik-fanen på kontrollen: samme liste som under Avvik (kort/liste, filtre og popup)
  await flow('avvik_paa_kontroll', '/kontroller/k1?fane=avvik', async () => {
    const vis = (v) => page.locator('.mantine-SegmentedControl-label', { hasText: v }).last().click();
    await vis('Kort'); await flyttShot('kontroll_avvik_kort');
    await vis('Liste'); await page.getByRole('columnheader', { name: 'Kategori' }).waitFor({ timeout: 3000 }); await flyttShot('kontroll_avvik_liste');
    const n = await page.locator('tbody tr').count(); if (!n) throw new Error('ingen avvik i listen');
    await vis('Kort'); await page.locator('text=/^#\\d+ /').first().dblclick(); await dlg().getByLabel('Lokasjon').waitFor({ timeout: 4000 });
    if (!/fane=avvik/.test(page.url())) throw new Error('fanen skal beholdes i adressen');
    await dlg().getByLabel('Lokasjon').fill('Trapp C'); await dlg().getByRole('button', { name: 'Lagre', exact: true }).click(); await page.waitForTimeout(500);
    if (await page.locator('[role="dialog"]').count()) { await page.goBack(); await page.waitForTimeout(400); }
    if (!/kontroller\/k1\?fane=avvik$/.test(page.url())) throw new Error('skal være tilbake på Avvik-fanen: ' + page.url());
  }, /PATCH deviations .*Trapp C/);
  // Flytt avvik til kontroll på et annet bygg
  await flow('flytt_avvik', '/avvik/d1', async () => {
    await page.getByRole('button', { name: 'Flere valg' }).click(); await page.getByRole('menuitem', { name: 'Flytt avviket' }).click(); await page.waitForTimeout(700);
    if (!(await dlg().getByRole('button', { name: 'Flytt avviket' }).isEnabled())) throw new Error('uten sjekkpunkt i samme kontroll skal kunne velges');
    await dlg().getByRole('textbox', { name: 'Bygg' }).click(); await page.getByRole('option').filter({ hasText: place2.buildings.name }).last().click();
    if (!(await dlg().getByRole('button', { name: 'Flytt avviket' }).isDisabled())) throw new Error('kan flytte uten å velge mål');
    await dlg().getByRole('textbox', { name: 'Flytt til' }).click(); await page.waitForTimeout(300);
    if (await page.getByRole('option', { name: /2612/ }).count()) throw new Error('planlagt kontroll skal ikke kunne velges');
    await page.getByRole('option', { name: /id 2613/ }).click(); await page.waitForTimeout(400);
    await dlg().getByRole('textbox', { name: 'Sjekkpunkt' }).click(); await page.getByRole('option', { name: 'Brannalarmsentral uten feil' }).click(); await page.waitForTimeout(300);
    if (process.env.E2E_OUT) await page.screenshot({ path: process.env.E2E_OUT + '/flytt_web.png' });
    await dlg().getByRole('button', { name: 'Flytt avviket' }).click();
  }, /PATCH deviations .*"installation_id":"i2","inspection_id":"k3","inspection_result_id":"r1"/, { note: /Avviket er flyttet/ });
  // Flytt bygg og enkeltkontroll til annen kunde (migrasjon 56)
  await flow('flytt_bygg_kunde', '/bygg/b1', async () => {
    if (!(await page.getByText('Tidligere kunde: Sørlandet Forvaltning AS (til 01.05.2024)').count())) throw new Error('mangler tidligere kunde');
    await flyttShot('kunde_bygg');
    await page.getByRole('button', { name: 'Flere valg' }).first().click(); await page.getByRole('menuitem', { name: 'Flytt til annen kunde' }).click(); await page.waitForTimeout(600);
    if (!(await dlg().getByRole('button', { name: 'Flytt bygget' }).isDisabled())) throw new Error('kan flytte uten å velge kunde');
    await dlg().getByRole('textbox', { name: 'Ny kunde' }).click(); await page.getByRole('option', { name: 'Agder Næringspark AS' }).click();
    await flyttShot('flytt_bygg');
    await dlg().getByRole('button', { name: 'Flytt bygget' }).click();
  }, /POST rpc\/ik_move_building .*"p_building":"b1","p_customer":"c2".*"p_keep_contact":false.*"p_keep_project":true/, { note: /Bygget er flyttet til Agder/ });
  await flow('flytt_kontroll_kunde', '/kontroller/k1', async () => {
    await page.getByRole('button', { name: 'Flere valg' }).first().click(); await page.getByRole('menuitem', { name: 'Flytt kontrollen' }).click(); await page.waitForTimeout(600);
    await dlg().getByRole('textbox', { name: 'Ny kunde' }).click(); await page.getByRole('option', { name: 'Agder Næringspark AS' }).click(); await page.waitForTimeout(500);
    if (!/Nytt bygg: Blokk A/.test(await dlg().getByRole('textbox', { name: 'Bygg' }).inputValue())) throw new Error('kopi av bygget skal være forvalgt');
    await flyttShot('flytt_kontroll');
    await dlg().getByRole('button', { name: 'Flytt kontrollen' }).click();
  }, /POST rpc\/ik_move_inspection .*"p_inspection":"k1","p_installation":null,"p_building":null,"p_customer":"c2"/, { note: /Kontrollen er flyttet/ });
  // Dato skrevet med tastaturet: dag og måned skal ikke byttes om
  await flow('avvik_frist_tastet', '/avvik/d1', async () => { await page.getByLabel('Frist').first().fill('03.02.2027'); await page.keyboard.press('Tab'); await btn('Lagre')(); }, /PATCH deviations .*"due_date":"2027-02-03"/, { note: /lagret/ });
  await flow('marker_bilde_web', '/avvik/d4', async () => {
    await page.getByRole('button', { name: 'Marker' }).first().click();
    await page.getByText('Marker bilde').waitFor({ timeout: 8000 }); await page.waitForTimeout(600);
    const b = await page.getByLabel('Bilde som markeres').boundingBox();
    const P = (fx, fy) => [b.x + b.width * fx, b.y + b.height * fy];
    await page.getByRole('button', { name: 'Gul' }).click();
    await page.mouse.move(...P(0.3, 0.3)); await page.mouse.down(); await page.mouse.move(...P(0.47, 0.45), { steps: 6 }); await page.mouse.up();
    await page.getByRole('button', { name: 'Ring', exact: true }).click();
    await page.mouse.move(...P(0.48, 0.4)); await page.mouse.down(); await page.mouse.move(...P(0.62, 0.62), { steps: 6 }); await page.mouse.up();
    await page.getByRole('button', { name: 'Nummer', exact: true }).click(); await page.mouse.click(...P(0.66, 0.38));
    await shot('marker_bilde_web_editor');
    await page.getByRole('button', { name: 'Ferdig' }).click();
    await page.getByText('Marker bilde').waitFor({ state: 'detached', timeout: 10000 });
  }, /PATCH attachments .*"original_path":"cover\.jpg"/, { note: /Markeringen er lagret/ });
  await flow('registrer_utbedring', '/avvik/d1', btn('Registrer utbedring'), /POST deviation_actions/, { fill: async (d) => { const t = d.locator('textarea').first(); if (await t.count()) await t.fill('Byttet detektor'); } });
  await flow('lukk_avvik', '/avvik/d1', btn('Lukk avvik'), /PATCH deviations .*"closed_at"/);
  await flow('ny_ordre_fra_avvik', '/avvik', async () => {
    await btn('Velg avvik')(); await page.keyboard.press('Escape');
    await page.getByText('#14 For lavt').click(); await page.waitForTimeout(300);
    await page.getByRole('button', { name: /Velg avvik|valgt/ }).first().click(); await page.getByRole('menuitem', { name: 'Lag ordre' }).click();
  }, /POST work_orders/, { note: /Ordre .* er opprettet/ });
  await flow('endre_ordre', '/ordre/o1', btn('Endre'), /PATCH work_orders/);
  await flow('ny_oppgave', '/arshjul', btn('Ny oppgave'), /POST schedule_tasks/);
  await flow('ny_mal', '/maler', btn('Ny mal'), /POST checklist_templates/);
  await flow('rediger_mal', '/maler/t1', btn('Rediger mal'), /PATCH checklist_templates/);
  await flow('nytt_punkt_i_mal', '/maler/t1', btn('Nytt punkt'), /POST checklist_items/);
  await flow('legg_til_fra_banken', '/maler/t1', btn('Legg til fra banken'), /POST checklist_items/, { fill: async (d) => { await d.locator('input[type=checkbox]').nth(5).check({ force: true }); } });
  await flow('mal_brannovelse', '/maler/vedlegg/fto', async () => {
    await page.getByText('Spørsmål', { exact: true }).first().waitFor();
    const types = await page.getByRole('textbox', { name: 'Svartype' }).evaluateAll((els) => els.map((e) => e.value));
    if (types.length !== 19 || types.filter((x) => x === 'Tekst').length !== 1 || types[14] !== 'Tekst') throw new Error('svartyper: ' + types.join('|'));
    if (process.env.E2E_OUT) await page.screenshot({ path: process.env.E2E_OUT + '/mal_brannovelse.png', fullPage: true });
    await page.getByRole('textbox', { name: 'Svartype' }).first().click(); await page.getByRole('option', { name: 'Tekst' }).click();
    await page.getByRole('button', { name: 'Lagre', exact: true }).click();
  }, /PATCH form_templates.*"type":"text"/);
  await flow('ny_vedleggsmal', '/maler', async () => { await page.getByRole('tab', { name: 'Vedlegg' }).click(); await page.waitForTimeout(400); await btn('Ny vedleggsmal')(); }, /POST form_templates/);
  await flow('nytt_bankpunkt', '/bank', btn('Nytt punkt'), /POST checkpoint_bank/);
  await flow('ny_armatur', '/armaturer', btn('Ny armatur'), /POST luminaires/);
  // Forslag til ny armatur kobles til en som finnes (tre kontroller med samme håndskrevne navn)
  const lumForms = (u) => u.pathname.endsWith('/inspection_forms') && (u.searchParams.get('select') || '').startsWith('inspection_id');
  await page.route(lumForms, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(['k1', 'k2', 'k3'].map((k) => ({
    inspection_id: k, updated_at: new Date().toISOString(), deleted_at: null, definition: { columns: [{ key: 'armatur', label: 'Armatur', type: 'text' }, { key: 'batteri', label: 'Batteri', type: 'text' }] },
    data: { rows: [{ id: 'r', values: { armatur: 'Eaton Mini LED', batteri: '4,8V/1,2Ah NiMH' } }, { id: 's', values: { armatur: 'Eaton Mini' } }] } }))) }));
  await flow('koble_armatur', '/armaturer', async () => {
    await page.getByText('Eaton Mini LED').waitFor();
    if (await page.getByText(/^3 kontroller/).count() !== 1) throw new Error('«Eaton Mini» finnes i registeret og skal ikke foreslås');
    await btn('Koble til')(); await page.waitForTimeout(500);
    if (!(await dlg().getByRole('button', { name: 'Koble til' }).isDisabled())) throw new Error('noe var valgt på forhånd');
    await dlg().getByRole('textbox', { name: 'Armatur' }).click(); await page.waitForTimeout(400); await shot('koble_armatur_dialog');
    await page.getByRole('option', { name: /Eaton Mini/ }).click(); await page.waitForTimeout(300);
  }, /PATCH luminaires .*"aliaser":\["Eaton Mini LED"\]/, { note: /koblet til Eaton Mini/ });
  await page.unroute(lumForms);
  await flow('firma_lagre', '/firma', async () => { await page.getByLabel('Telefon').first().fill('38 00 00 00'); await btn('Lagre')(); }, /PATCH organizations .*38 00 00 00/);
  await flow('deaktiver_bruker', '/brukere', async () => { await page.getByRole('button', { name: 'Rediger' }).nth(1).click(); await page.waitForTimeout(500); await dlg().getByLabel(/Aktiv/).first().uncheck({ force: true }); }, /PATCH profiles .*"active":false/, { note: /Lagret/ });

  await flow('mal_elektrokjele', '/maler/vedlegg/ftk', async () => {
    await page.getByText('Følger med sjekklisten').waitFor(); await page.waitForTimeout(400);
    if (!await page.getByText(tpl.name, { exact: true }).count()) throw new Error('koblingen til sjekklisten vises ikke');
    if (process.env.E2E_OUT) await page.screenshot({ path: process.env.E2E_OUT + '/mal_elektrokjele.png', fullPage: true });
    await page.getByLabel('Navn').first().fill('Elektrokjele 2');
    await page.getByRole('button', { name: 'Lagre', exact: true }).click();
  }, /PATCH form_templates /);
  await flow('maling_elementer', '/kontroller/k1?fane=malinger', async () => {
    await btn('Ny måling')(); await page.waitForTimeout(400);
    await dlg().getByLabel('Type').fill('Elementmotstand'); await dlg().getByLabel('Enhet').fill('Ω'); await page.waitForTimeout(600);
    await dlg().getByText(/Forventet ca\. 10,6 Ω/).waitFor({ timeout: 5000 });
    await dlg().getByLabel('K6: verdi').fill('10,5');
    if (process.env.E2E_OUT) await page.screenshot({ path: process.env.E2E_OUT + '/maling_elementer.png' });
    const posted = page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/rest/v1/inspection_measurements'));
    await dlg().getByRole('button', { name: 'Lagre' }).click();
    const body = (await posted).postData() || '';
    if (!body.includes('K6: 10,5 Ω')) throw new Error('feil innhold: ' + body.slice(0, 300));
  }, /POST inspection_measurements /, { note: /Lagret/ });
  await flow('maling_to_batterier', '/kontroller/k1?fane=malinger', async () => {
    await btn('Ny måling')(); await page.waitForTimeout(400);
    await dlg().getByLabel('Type').fill('Batterispenning'); await dlg().getByLabel('Enhet').fill('V');
    await dlg().getByLabel('Batteri 1: verdi').fill('13,6'); await dlg().getByLabel('Batteri 2: verdi').fill('13,7');
    const posted = page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/rest/v1/inspection_measurements'));
    await dlg().getByRole('button', { name: 'Lagre' }).click();
    const body = (await posted).postData() || '';
    if (!body.includes('Batteri 1: 13,6 V · Batteri 2: 13,7 V') || !body.includes('"result_values"')) throw new Error('feil innhold: ' + body.slice(0, 300));
  }, /POST inspection_measurements /, { note: /Lagret/ });

  await flow('juster_forsidebilde', '/bygg/b1', async () => {
    await btn('Juster utsnitt')();
    const box = dlg().getByLabel('Utsnitt'); await box.locator('image').waitFor();
    await dlg().getByRole('slider').focus(); for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowRight');
    const b = await box.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2 + 30, { steps: 5 }); await page.mouse.up();
    await shot('juster_modal');
    await dlg().getByRole('button', { name: 'Lagre utsnitt' }).click();
  }, /POST attachments /, { note: /Utsnittet er lagret/ });

  // Rapport uten «Utført»-dato: importen er sperret til datoen er fylt inn, og bruker den
  await flow('importer_uten_dato', '/import', async () => {
    await page.locator('input[type=file]').first().setInputFiles({ name: 'uten-dato.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await norikPdf(false)) });
    await page.getByText('Mangler dato').waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: /^Gå videre med 1 rapport/ }).click();
    await dlg().getByText('Fant ikke datoen kontrollen ble utført').waitFor();
    await dlg().getByLabel('Plasseringen er riktig').check();
    if (!(await dlg().getByRole('button', { name: 'Fyll inn dato på 1 rapport' }).isDisabled())) throw new Error('kan importere uten dato');
    await shot('importer_uten_dato_varsel');
    await dlg().getByLabel(/^Utført dato/).fill('03.02.2025'); await page.keyboard.press('Tab');
    await dlg().getByRole('button', { name: /^Importer 1 rapport/ }).click();
    await page.getByText(/Importert: 3 punkter/).waitFor({ timeout: 15000 });
  }, /POST inspections .*"started_at":"2025-02-03T12:00:00Z","completed_at":"2025-02-03T12:00:00Z"/, { note: /1 rapport er importert/ });

  // Import av Norik-PDF (fiktiv rapport laget her, leses lokalt i nettleseren)
  await flow('importer_norik', '/import', async () => {
    // Dra og slipp PDF-en på kortet (samme vei som «Velg PDF-filer»)
    const b64 = (await norikPdf()).toString('base64');
    const dt = await page.evaluateHandle((b) => {
      const bytes = Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0));
      const d = new DataTransfer(); d.items.add(new File([bytes], 'norik-test.pdf', { type: 'application/pdf' })); return d;
    }, b64);
    const card = page.getByText('Norik-rapporter (PDF)');
    await card.dispatchEvent('dragenter', { dataTransfer: dt });
    await page.getByText('Slipp PDF-filene her').waitFor({ timeout: 3000 });
    await card.dispatchEvent('drop', { dataTransfer: dt });
    await page.getByText('2 avvik').waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: /^Gå videre med 1 rapport/ }).click();
    await dlg().getByText('Dette blir opprettet nytt').waitFor();
    // Vedleggene vises før import: Nødlysliste koblet til malen, M/L → Lystype
    await dlg().getByText('Vedlegg som fylles ut').waitFor();
    await dlg().getByText('Mal: Nødlysliste').waitFor();
    await dlg().getByText(/M\/L → Lystype/).waitFor();
    await dlg().getByRole('button', { name: 'Vis innhold' }).nth(1).click();
    await dlg().getByRole('cell', { name: 'Markeringslys' }).waitFor();
    await shot('importer_bekreft');
    await dlg().getByLabel('Plasseringen er riktig').check();
    const formsReq = page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/inspection_forms'), { timeout: 15000 });
    await dlg().getByRole('button', { name: /^Importer 1 rapport/ }).click();
    const body = (await formsReq).postData() ?? '';
    for (const t of ['Testfabrikk', 'Risikoklasse 4 (ref tegning)', 'Markeringslys', 'Ledelys', '"status":"avvik"', '"template_id":"ft9"']) if (!body.includes(t)) throw new Error('vedlegg mangler ' + t);
    await page.getByText(/Importert: 3 punkter, 1 bilder, 2 vedlegg, forsidebilde på bygget/).waitFor({ timeout: 10000 });
    if (!reqs.some((r) => r.startsWith('POST attachments') && r.includes('"kind":"forside"'))) throw new Error('forsidebildet ble ikke lagret på bygget');
    for (const t of ['customers', 'buildings', 'installations', 'inspections', 'attachments']) if (!reqs.some((r) => r.startsWith('POST ' + t))) throw new Error('mangler POST ' + t);
  }, /POST deviations \[/, { note: /1 rapport er importert/ });

  // Forvalter: leser avviket, kan lukke og kommentere, men ikke endre eller slette
  const meg = profiles.find((p) => p.id === ME); meg.role = 'forvalter';
  await flow('forvalter_leser', '/avvik/d1', async () => {
    if (!(await page.getByLabel('Lokasjon').isDisabled())) throw new Error('forvalter kan skrive i avviket');
    for (const n of [/^Lagre$/, /^Last opp$/]) if (await page.getByRole('button', { name: n }).count()) throw new Error('forvalter ser knappen ' + n);
    await shot('forvalter_avvik'); await btn('Lukk avvik')();
  }, /PATCH deviations .*"status":"utbedret"/, { note: /Utbedring registrert/ });
  meg.role = 'admin';

  // Sletting (sist, siden den endrer testdataene)
  const trash = () => page.locator('button[aria-label="Slett"]').first().click();
  await del('slett_oppgave', '/arshjul', btn('Slett'), 'schedule_tasks');
  await del('slett_armatur', '/armaturer', trash, 'luminaires');
  await del('slett_maling', '/kontroller/k1?fane=malinger', trash, 'inspection_measurements');
  await del('slett_avvik', '/avvik/d1', async () => { await page.getByRole('button', { name: 'Flere valg' }).click(); await page.waitForTimeout(300); await page.getByRole('menuitem', { name: /Slett/ }).click(); }, 'deviations');
  // Slette kontroll med avvik: må velge hva som skal skje med avvikene
  const delInsp = async () => {
    await page.getByRole('button', { name: 'Flere valg' }).click(); await page.waitForTimeout(300); await page.getByRole('menuitem', { name: /Slett/ }).click();
    await dlg().getByText(/Kontrollen har \d+ avvik/).waitFor({ timeout: 4000 });
    if (!(await dlg().getByRole('button', { name: /^Slett$/ }).isDisabled())) throw new Error('kan slettes uten å velge');
  };
  await flow('slett_kontroll_behold_avvik', '/kontroller/k1', async () => {
    await delInsp(); await page.waitForTimeout(300); await shot('slett_kontroll_dialog'); await dlg().getByLabel('Behold avvikene').check(); await dlg().getByRole('button', { name: /^Slett$/ }).click(); await page.waitForTimeout(800);
    if (reqs.some((r) => /PATCH deviations/.test(r))) throw new Error('avvikene ble slettet');
  }, /PATCH inspections \{"deleted_at"/, { note: /Avvikene er beholdt/ });
  await flow('slett_kontroll_og_avvik', '/kontroller/k1', async () => {
    await delInsp(); await dlg().getByLabel('Slett avvikene også').check(); await dlg().getByRole('button', { name: /^Slett$/ }).click(); await page.waitForTimeout(1500);
    const d = reqs.findIndex((r) => /PATCH deviations \{"deleted_at"/.test(r)), k = reqs.findIndex((r) => /PATCH inspections \{"deleted_at"/.test(r));
    if (d < 0 || k < d) throw new Error('avvikene skal slettes før kontrollen: ' + reqs.join(' | '));
  }, /PATCH deviations \{"deleted_at"/, { note: /Kontrollen og \d+ avvik er slettet/ });

  await browser.close(); server.close();
  if (failures.length) { console.error('\n' + failures.length + ' flyt(er) feilet:\n- ' + failures.join('\n- ')); process.exit(1); }
  console.log('\nAlle skjemaflyter OK');
})().catch((e) => { console.error('TEST FEILET:', e.message); process.exit(1); });
