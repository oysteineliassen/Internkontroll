import template from '../../../supabase/email-templates/sett-passord.html?raw';

const SITE_IN_TEMPLATE = 'https://oysteineliassen.github.io/Internkontroll/';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/**
 * Samme e-post som Supabase sender («Velg passord»), ferdig utfylt – til å kopiere med formatering og logo
 * inn i Outlook o.l. Med passord i stedet for lenke byttes knappen ut med passordet.
 */
export function infoMailHtml(o: { email: string; firm: string; site: string; link?: string; password?: string; name?: string | null }): string {
  let h = template.replace(/<!--[\s\S]*?-->\s*/, '');
  h = h.split(SITE_IN_TEMPLATE).join(o.site);
  h = h.split('FIRMANAVN').join(esc(o.firm));
  h = h.split('{{ .Email }}').join(esc(o.email));
  const first = (o.name ?? '').trim().split(/\s+/)[0];
  if (first) h = h.replace('<p style="margin-top: 0;">Hei!</p>', `<p style="margin-top: 0;">Hei ${esc(first)}!</p>`);
  if (o.link) {
    h = h.split('{{ .ConfirmationURL }}').join(esc(o.link));
  } else {
    // Knapp + «lenken virker …» erstattes av det midlertidige passordet
    h = h.replace(/<p style="text-align: center; margin: 28px 0;">[\s\S]*?<\/p>\s*<p style="color: #6b7280; font-size: 14px; margin-top: -8px; text-align: center;">[\s\S]*?<\/p>/,
      `<p style="text-align: center; margin: 28px 0;"><span style="display: inline-block; padding: 12px 22px; border: 2px dashed #262a3b; border-radius: 8px; font-family: Consolas, monospace; font-size: 18px; font-weight: bold;">${esc(o.password ?? '')}</span><br /><span style="color: #6b7280; font-size: 14px;">Midlertidig passord</span></p>`);
    h = h.replace(/<p style="color: #6b7280; font-size: 14px;">Har lenken gått ut[\s\S]*?<\/p>/, '');
  }
  return h;
}
