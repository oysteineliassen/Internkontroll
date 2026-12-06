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
