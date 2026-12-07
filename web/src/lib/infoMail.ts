import template from '../../../supabase/email-templates/sett-passord.html?raw';

const SITE_IN_TEMPLATE = 'https://oysteineliassen.github.io/Internkontroll/';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/**
 * Samme e-post som Supabase sender («Velg passord»), ferdig utfylt – til å kopiere med formatering og logo
 * inn i Outlook o.l. Med passord i stedet for lenke byttes knappen ut med passordet.
 */
export function infoMailHtml(o: { email: string; firm: string; site: string; link?: string; password?: string; name?: string | null }): string {
  let h = template;
  h = h.split(SITE_IN_TEMPLATE).join(o.site);
  h = h.split('FIRMANAVN').join(esc(o.firm));
  h = h.split('{{ .Email }}').join(esc(o.email));
  const first = (o.name ?? '').trim().split(/\s+/)[0];
  if (first) h = h.replace(/<!--HILSEN-->[\s\S]*?<!--\/HILSEN-->/, `Hei ${esc(first)}!`);
  if (o.link) {
    h = h.split('{{ .ConfirmationURL }}').join(esc(o.link));
  } else {
    // Knappen erstattes av det midlertidige passordet (tabell, så rammen vises i Outlook)
    h = h.replace(/<!--KNAPP-->[\s\S]*?<!--\/KNAPP-->/,
      `<tr><td align="center" style="padding: 0 24px 8px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td style="border: 2px dashed #262a3b; padding: 12px 22px; font-family: Consolas, monospace; font-size: 18px; font-weight: bold;">${esc(o.password ?? '')}</td></tr></table></td></tr><tr><td align="center" style="padding: 0 24px 24px; font-family: Arial, Helvetica, sans-serif; font-size: 14px; color: #6b7280; text-align: center;">Midlertidig passord</td></tr>`);
    h = h.replace(/<!--UTLOPT-->[\s\S]*?<!--\/UTLOPT-->/, '');
  }
  h = h.replace(/<!--[\s\S]*?-->/g, '');
  return h;
}

/** Base64 for UTF-8-tekst, delt i linjer på 76 tegn (MIME). */
export function b64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/.{76}/g, '$&\r\n');
}

/**
 * Utkast-e-post (.eml) med mottaker, emne og HTML. «X-Unsent: 1» gjør at Outlook åpner den som ny e-post
 * som kan sendes – Outlook viser da HTML-en selv i stedet for å gå via utklippstavla (som mister formatering).
 */
export function infoMailEml(o: { to: string; subject: string; html: string; text: string; logo?: string }): Blob {
  const alt = 'ik-alt-' + Math.random().toString(36).slice(2);
  const rel = 'ik-rel-' + Math.random().toString(36).slice(2);
  const subj = `=?UTF-8?B?${b64(o.subject).replace(/\r\n/g, '')}?=`;
  // Logoen legges ved i fila (cid:) – bilder fra nettet blokkeres ofte i Outlook
  const html = o.logo ? o.html.replace(/src="[^"]*logo-q\.png"/g, 'src="cid:logo-q"') : o.html;
  const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:0;">${html}</body></html>`;
  const htmlPart = ['Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', b64(doc), ''];
  const body = o.logo
    ? [`Content-Type: multipart/related; boundary="${rel}"`, '', `--${rel}`, ...htmlPart,
       `--${rel}`, 'Content-Type: image/png', 'Content-Transfer-Encoding: base64', 'Content-ID: <logo-q>',
       'Content-Disposition: inline; filename="logo-q.png"', '', o.logo.replace(/.{76}/g, '$&\r\n'), '', `--${rel}--`, '']
    : htmlPart;
  const eml = [
    `To: ${o.to}`, `Subject: ${subj}`, 'X-Unsent: 1', 'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${alt}"`, '',
    `--${alt}`, 'Content-Type: text/plain; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', b64(o.text), '',
    `--${alt}`, ...body,
    `--${alt}--`, '',
  ].join('\r\n');
  return new Blob([eml], { type: 'message/rfc822' });
}

/** Logoen som base64 (for vedlegg i .eml). */
export async function logoBase64(site: string): Promise<string | undefined> {
  try {
    const buf = new Uint8Array(await (await fetch(`${site}logo-q.png`)).arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(bin);
  } catch { return undefined; }
}
