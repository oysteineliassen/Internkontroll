import { describe, expect, it } from 'vitest';
import { emails, mailText, recipients, reportLine, reportMailEml } from '../reportMail';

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
    const m = mailText({ building: 'Skibåsen 36', customer: 'X', projectNumbers: ['37293'], year: 2026, disciplines: ['brannalarm', 'nodlys'] });
    expect(m.subject).toBe('Rapport internkontroll, Skibåsen 36 - 2026');
    expect(m.text).toContain('Vi har nå utført internkontroller på Skibåsen 36.');
    expect(m.text).toContain('• Rapport fra årskontroll nødlys');
    expect(m.text).not.toContain('hilsen');
    const d = mailText({ building: 'B', customer: 'X', year: 2026, disciplines: ['brannalarm', 'brannalarm', 'nodlys'], titles: ['Bygg A', 'Bygg B', 'Nødlys'] });
    expect(d.text).toContain('• Rapport fra årskontroll brannalarm – Bygg A\n• Rapport fra årskontroll brannalarm – Bygg B\n• Rapport fra årskontroll nødlys\n');
  });
  it('eml med vedlegg', async () => {
    const eml = await (await reportMailEml({ to: ['a@b.no'], cc: ['c@d.no'], subject: 'Æ', text: 't', html: '<p>t</p>', files: [{ name: '2603 Nødlys - Skibåsen 36.pdf', blob: new Blob(['%PDF']) }] })).text();
    expect(eml).toContain('X-Unsent: 1');
    expect(eml).toContain('Cc: c@d.no');
    expect(eml).toContain("filename*=UTF-8''2603%20N%C3%B8dlys%20-%20Skib%C3%A5sen%2036.pdf");
  });
});

describe('kundens egen tekst i e-posten', () => {
  it('kommer mellom rapportlisten og avslutningen, både i tekst og HTML', () => {
    const m = mailText({ building: 'Bygg', customer: 'Kunde', year: 2027, disciplines: ['brannalarm'], note: 'Vaktmester følger opp.\n<b>' });
    expect(m.text).toMatch(/• Rapport fra årskontroll brannalarm\n\nVaktmester følger opp\.\n<b>\n\nSend gjerne/);
    expect(m.html).toContain('</ul><p style="margin:0 0 12px">Vaktmester følger opp.<br>&lt;b&gt;</p>');
  });
  it('tom tekst gir ingen ekstra avsnitt', () => {
    const a = mailText({ building: 'B', customer: 'K', year: 2027, disciplines: ['nodlys'], note: '  ' });
    const b = mailText({ building: 'B', customer: 'K', year: 2027, disciplines: ['nodlys'] });
    expect(a).toEqual(b);
  });
});
