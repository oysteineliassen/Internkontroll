import { b64 } from './infoMail';
import { disciplineLabel } from './labels';
import type { Building, Customer, Organization, Profile } from './types';

/*
 * «Send rapport»: e-postutkast (.eml) som Outlook åpner som ny e-post, med PDF-ene vedlagt,
 * ferdig tekst og mottakere. Ingenting sendes fra systemet – brukeren ser over og trykker Send.
 */

export const DEFAULT_INTRO = 'Hei.\nVi har nå utført internkontroller på {bygg}.\n\nVedlagt ligger:';
export const DEFAULT_OUTRO = 'Send gjerne en e-post eller ring hvis det er noe dere lurer på.';

/** Fag med årlig kontroll: «Rapport fra årskontroll …». Andre fag: «Rapport fra internkontroll …». */
const ANNUAL = ['brannalarm', 'nodlys', 'adgang', 'innbrudd'];
export const reportLine = (discipline: string) =>
  `Rapport fra ${ANNUAL.includes(discipline) ? 'årskontroll' : 'internkontroll'} ${disciplineLabel(discipline).toLowerCase()}`;

/** E-postadresser fra fritekst («a@b.no, c@d.no; e@f.no»), uten duplikater. */
export function emails(...parts: (string | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const p of parts) for (const e of String(p ?? '').split(/[,;\s]+/)) {
    const t = e.trim();
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t) && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out;
}

export interface MailRecipients { to: string[]; cc: string[] }

/**
 * Til: byggets e-post for servicerapporter, ellers kontaktpersonen på bygget.
 * Kopi: kundeansvarlig (bygg, ellers kunde) + ansvarlig(e) for serviceavtaler + ekstra kopi på bygget.
 */
export function recipients(b: Pick<Building, 'report_email' | 'contact_email' | 'report_cc' | 'account_manager_id'>,
  c: Pick<Customer, 'account_manager_id'> | null, org: Pick<Organization, 'service_manager_ids'> | null, profiles: Pick<Profile, 'id' | 'email'>[]): MailRecipients {
  const to = emails(b.report_email || b.contact_email);
  const mail = (id: string | null | undefined) => profiles.find((p) => p.id === id)?.email;
  const manager = b.account_manager_id ?? c?.account_manager_id ?? null;
  const cc = emails(mail(manager), ...(org?.service_manager_ids ?? []).map(mail), b.report_cc)
    .filter((e) => !to.some((t) => t.toLowerCase() === e.toLowerCase()));
  return { to, cc };
}

const fill = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));

/** Standard signatur. «# » = navnet (stor, fet), **tekst** = fet. Linjer der plassholderne er tomme tas bort. */
export const DEFAULT_SIGNATURE = '**Med vennlig hilsen,**\n\n# {navn}\n{stilling}\n{telefon}\n{epost}\n{firma}';

export interface SignatureVars { navn: string; stilling: string; epost: string; telefon: string; firma: string }
export interface SignatureImages { logo?: string | null; banner?: string | null }

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
const linkify = (h: string) => h
  .replace(/\b((?:https?:\/\/|www\.)[^\s<]+[^\s<.,;:!?)])/g, (u) => `<a href="${u.startsWith('www.') ? 'https://' + u : u}" style="color:#0563c1">${u}</a>`)
  .replace(/(^|[\s(])([^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,})/gi, (_m, pre, e) => `${pre}<a href="mailto:${e}" style="color:#0563c1">${e}</a>`);

/** Linjene i signaturen med plassholderne fylt inn. En linje med plassholdere som alle er tomme, tas bort. */
export function signatureLines(template: string | null | undefined, v: SignatureVars): string[] {
  const vars = v as unknown as Record<string, string>;
  const out: string[] = [];
  for (const line of (template?.trim() ? template : DEFAULT_SIGNATURE).replace(/\r/g, '').split('\n')) {
    const keys = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => k in vars);
    if (keys.length && keys.every((k) => !vars[k]?.trim())) continue;
    out.push(fill(line, vars).replace(/\s+$/, ''));
  }
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out;
}

/** Signaturen som ren tekst og HTML. Bildene er src-er (cid: i e-posten, vanlig URL i forhåndsvisningen). */
export function signature(template: string | null | undefined, footer: string | null | undefined, v: SignatureVars, img: SignatureImages = {}) {
  const lines = signatureLines(template, v);
  const plain = (l: string) => l.replace(/^#\s+/, '').replace(/\*\*(.+?)\*\*/g, '$1');
  const text = [...lines.map(plain), ...(footer?.trim() ? ['', footer.trim()] : [])].join('\n');
  const html = '<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#222;line-height:1.35">'
    + lines.map((l) => {
      if (!l.trim()) return '<div style="height:10px"></div>';
      const big = /^#\s+/.test(l);
      const inner = linkify(esc(l.replace(/^#\s+/, ''))).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      return big ? `<div style="font-size:13pt;font-weight:bold;margin-top:2px">${inner}</div>` : `<div>${inner}</div>`;
    }).join('')
    + (img.logo ? `<div style="margin-top:14px"><img src="${esc(img.logo)}" alt="${esc(v.firma)}" style="height:48px;width:auto;border:0"></div>` : '')
    + (footer?.trim() ? `<div style="margin-top:8px;font-size:8pt;color:#7f7f7f">${footer.trim().split('\n').map((x) => linkify(esc(x))).join('<br>')}</div>` : '')
    + (img.banner ? `<div style="margin-top:6px"><img src="${esc(img.banner)}" alt="" style="max-width:480px;width:100%;height:auto;border:0"></div>` : '')
    + '</div>';
  return { text, html };
}

export function mailText(o: {
  building: string; customer: string; caseNumbers: string[]; year: number; disciplines: string[];
  /** Kontrolltitler i samme rekkefølge. Brukes når flere rapporter har samme fag, så linjene blir forskjellige. */
  titles?: (string | null | undefined)[];
  intro?: string | null; outro?: string | null;
  signature: { template?: string | null; footer?: string | null; vars: SignatureVars; images?: SignatureImages };
}) {
  const vars = { bygg: o.building, kunde: o.customer, saksnr: o.caseNumbers.join(', ') };
  const subject = `${o.caseNumbers.length ? `${o.caseNumbers.join(', ')} - ` : ''}Rapport internkontroll, ${o.building} - ${o.year}`;
  const intro = fill(o.intro?.trim() || DEFAULT_INTRO, vars);
  const outro = fill(o.outro?.trim() || DEFAULT_OUTRO, vars);
  const count = (d: string) => o.disciplines.filter((x) => x === d).length;
  const lines = o.disciplines.map((d, i) => {
    if (!d) return '';
    const t = o.titles?.[i]?.trim();
    return count(d) > 1 && t ? `${reportLine(d)} – ${t}` : reportLine(d);
  }).filter(Boolean);
  const sig = signature(o.signature.template, o.signature.footer, o.signature.vars, o.signature.images);
  const text = `${intro}\n\n${lines.map((l) => `• ${l}`).join('\n')}\n\n${outro}\n\n${sig.text}\n`;
  const p = (s: string) => s.split(/\n{2,}/).map((x) => `<p style="margin:0 0 12px">${esc(x).replace(/\n/g, '<br>')}</p>`).join('');
  const html = `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#222">${p(intro)}`
    + `<ul style="margin:0 0 12px">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>${p(outro)}`
    + `<div style="margin-top:16px">${sig.html}</div></div>`;
  return { subject, text, html };
}

const encWord = (s: string) => `=?UTF-8?B?${b64(s).replace(/\r\n/g, '')}?=`;
async function blobB64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin).replace(/.{76}/g, '$&\r\n');
}

/** .eml med mottakere, tekst (ren + HTML) og vedlegg. «X-Unsent: 1» → Outlook åpner den som ny e-post. */
export async function reportMailEml(o: {
  to: string[]; cc: string[]; subject: string; text: string; html: string; files: { name: string; blob: Blob }[];
  /** Bilder i HTML-en (signaturlogo, banner), referert som cid:{cid}. */
  inline?: { cid: string; blob: Blob }[];
}): Promise<Blob> {
  const mixed = 'ik-mix-' + Math.random().toString(36).slice(2);
  const alt = 'ik-alt-' + Math.random().toString(36).slice(2);
  const rel = 'ik-rel-' + Math.random().toString(36).slice(2);
  const inline = o.inline ?? [];
  const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${o.html}</body></html>`;
  const parts: string[] = [
    ...(o.to.length ? [`To: ${o.to.join(', ')}`] : []), ...(o.cc.length ? [`Cc: ${o.cc.join(', ')}`] : []),
    `Subject: ${encWord(o.subject)}`, 'X-Unsent: 1', 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${mixed}"`, '',
    `--${mixed}`, `Content-Type: multipart/alternative; boundary="${alt}"`, '',
    `--${alt}`, 'Content-Type: text/plain; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', b64(o.text), '',
    `--${alt}`,
  ];
  const htmlPart = ['Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', b64(doc), ''];
  if (inline.length) {
    parts.push(`Content-Type: multipart/related; boundary="${rel}"`, '', `--${rel}`, ...htmlPart);
    for (const im of inline) {
      const type = im.blob.type || 'image/png';
      parts.push(`--${rel}`, `Content-Type: ${type}`, 'Content-Transfer-Encoding: base64', `Content-ID: <${im.cid}>`,
        `Content-Disposition: inline; filename="${im.cid}.${type.includes('png') ? 'png' : type.includes('gif') ? 'gif' : 'jpg'}"`, '', await blobB64(im.blob), '');
    }
    parts.push(`--${rel}--`, '');
  } else parts.push(...htmlPart);
  parts.push(`--${alt}--`, '');
  for (const f of o.files) {
    const pct = encodeURIComponent(f.name).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
    parts.push(`--${mixed}`, `Content-Type: application/pdf; name="${encWord(f.name)}"`, 'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${encWord(f.name)}"; filename*=UTF-8''${pct}`, '', await blobB64(f.blob), '');
  }
  parts.push(`--${mixed}--`, '');
  return new Blob([parts.join('\r\n')], { type: 'message/rfc822' });
}
