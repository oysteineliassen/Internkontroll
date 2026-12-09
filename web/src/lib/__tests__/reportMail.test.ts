import { describe, expect, it } from 'vitest';
import { emails, mailText, recipients, reportLine, reportMailEml, signature } from '../reportMail';

const sv = (navn: string, firma: string) => ({ vars: { navn, stilling: '', epost: '', telefon: '', firma } });

describe('send rapport', () => {
  it('årskontroll for brann, nødlys, adgang, innbrudd – ellers internkontroll', () => {
    expect(reportLine('nodlys')).toBe('Rapport fra årskontroll nødlys');
    expect(reportLine('brannalarm')).toBe('Rapport fra årskontroll brannalarm');
    expect(reportLine('elbillading')).toMatch(/^Rapport fra internkontroll /);
  });
  it('mottakere: rapport-e-post foran kontaktperson; kopi kundeansvarlig + serviceavtale + ekstra', () => {
    const profiles = [{ id: 'st', email: 'stale@firma.no' }, { id: 'ka', email: 'kare@firma.no' }];
    const r = recipients({ report_email: null, contact_email: 'alf@kunde.no', report_cc: 'lars@thunberg.no', account_manager_id: null },
      { account_manager_id: 'st' }, { service_manager_ids: ['ka'] }, profiles);
    expect(r).toEqual({ to: ['alf@kunde.no'], cc: ['stale@firma.no', 'kare@firma.no', 'lars@thunberg.no'] });
    expect(recipients({ report_email: 'service@kunde.no', contact_email: 'alf@kunde.no', report_cc: null, account_manager_id: 'ka' },
      { account_manager_id: 'st' }, { service_manager_ids: ['ka'] }, profiles)).toEqual({ to: ['service@kunde.no'], cc: ['kare@firma.no'] });
    expect(emails('a@b.no; A@b.no, ikke-epost')).toEqual(['a@b.no']);
  });
  it('emne og tekst', () => {
    const m = mailText({ building: 'Skibåsen 36', customer: 'X', caseNumbers: ['37293'], year: 2026, disciplines: ['brannalarm', 'nodlys'], signature: sv('Øystein', 'Avitell') });
    expect(m.subject).toBe('37293 - Rapport internkontroll, Skibåsen 36 - 2026');
    expect(m.text).toContain('Vi har nå utført internkontroller på Skibåsen 36.');
    expect(m.text).toContain('• Rapport fra årskontroll nødlys');
    const d = mailText({ building: 'B', customer: 'X', caseNumbers: [], year: 2026, disciplines: ['brannalarm', 'brannalarm', 'nodlys'], titles: ['Bygg A', 'Bygg B', 'Nødlys'], signature: sv('Ø', 'A') });
    expect(d.text).toContain('• Rapport fra årskontroll brannalarm – Bygg A\n• Rapport fra årskontroll brannalarm – Bygg B\n• Rapport fra årskontroll nødlys\n');
  });
  it('signatur: plassholdere, tomme linjer bort, fet/stor, lenker og bilder', () => {
    const tpl = 'Med vennlig hilsen,\n\n# {navn}\n{stilling}\nElektro - Brann\n{telefon}\n{epost}\nwww.firma.no';
    const s = signature(tpl, 'Liten tekst', { navn: 'Ola', stilling: '', epost: 'ola@firma.no', telefon: '+47 1', firma: 'F' }, { logo: 'cid:logo', banner: 'cid:banner' });
    expect(s.text).toBe('Med vennlig hilsen,\n\nOla\nElektro - Brann\n+47 1\nola@firma.no\nwww.firma.no\n\nLiten tekst');
    expect(s.html).toContain('font-size:13pt;font-weight:bold;margin-top:2px">Ola<');
    expect(s.html).toContain('href="mailto:ola@firma.no"');
    expect(s.html).toContain('href="https://www.firma.no"');
    expect(s.html).toContain('src="cid:logo"');
    expect(s.html).toContain('src="cid:banner"');
    const m = mailText({ building: 'B', customer: 'X', caseNumbers: [], year: 2026, disciplines: ['nodlys'], signature: { template: tpl, vars: { navn: 'Ola', stilling: 'Tekniker', epost: '', telefon: '', firma: 'F' } } });
    expect(m.text).toContain('Ola\nTekniker\nElektro - Brann\nwww.firma.no');
  });
  it('eml med innebygde bilder', async () => {
    const eml = await (await reportMailEml({ to: [], cc: [], subject: 'S', text: 't', html: '<img src="cid:logo">', files: [], inline: [{ cid: 'logo', blob: new Blob(['png'], { type: 'image/png' }) }] })).text();
    expect(eml).toContain('multipart/related');
    expect(eml).toContain('Content-ID: <logo>');
  });
  it('eml med vedlegg', async () => {
    const eml = await (await reportMailEml({ to: ['a@b.no'], cc: ['c@d.no'], subject: 'Æ', text: 't', html: '<p>t</p>', files: [{ name: '2603 Nødlys - Skibåsen 36.pdf', blob: new Blob(['%PDF']) }] })).text();
    expect(eml).toContain('X-Unsent: 1');
    expect(eml).toContain('Cc: c@d.no');
    expect(eml).toContain("filename*=UTF-8''2603%20N%C3%B8dlys%20-%20Skib%C3%A5sen%2036.pdf");
  });
});
