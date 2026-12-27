import type { ReportDeviation } from './types';

const norm = (v: string) => v.toLowerCase().replace(/\s+/g, ' ').trim();
const KV = /^((?:(?!\. )[^:,]){1,20}):\s+(\S.*)$/;
const PLACE = /^(etg|etasje|område|plassering)$/i;

/** Fjern sjekkpunktteksten fra starten av beskrivelsen (appen legger den inn automatisk). */
function findingText(dev: ReportDeviation): string {
  let text = (dev.description ?? '').trim();
  const cp = dev.fromCheckpoint?.trim();
  if (cp && text.toLowerCase().startsWith(cp.toLowerCase())) text = text.slice(cp.length).trim();
  return norm(text) === norm(dev.title) ? '' : text;
}

/**
 * Opplysningene under tittelen på et avvik i rapporten: «Etikett: verdi» for seg og fri tekst for seg.
 * Et avvik fra en rad i et vedlegg har radens verdier både i beskrivelsen og på raden, og plasseringen i tillegg som eget felt.
 * Her vises hver opplysning én gang. Er beskrivelsen endret så den ikke lenger er lik raden, vises begge.
 */
export function deviationDetails(dev: ReportDeviation): { rows: [string, string][]; text: string | null } {
  const places = (dev.location ?? '').split('·').map(norm).filter(Boolean);
  const inLocation = (v: string) => places.includes(norm(v)) || places.includes(`etg ${norm(v)}`) || norm(dev.location ?? '') === norm(v);
  const form = dev.formRow;
  const nr = form?.values.find(([k]) => /^nr\.?$/i.test(k.trim()));
  const rows: [string, string][] = [];
  const add = (k: string, v: string) => {
    if (PLACE.test(k.trim()) && inLocation(v)) return;
    if (!rows.some(([a, b]) => norm(a) === norm(k) && norm(b) === norm(v))) rows.push([k, v]);
  };
  for (const r of form?.values ?? []) if (r !== nr) add(...r);

  /** Første linje fra appen: «Nødlysliste nr 150A – 1.etg · Marihøna». */
  const isHead = (l: string) => {
    if (!form) return false;
    const [name, ...rest] = norm(l).split(' – ');
    if (name !== norm(form.formTitle) && name !== norm(`${form.formTitle} nr ${nr?.[1] ?? ''}`)) return false;
    return rest.join(' – ').split('·').map(norm).filter(Boolean).every((p) => inLocation(p) || form.values.some(([, v]) => norm(v) === p || `etg ${norm(v)}` === p));
  };
  const lines = findingText(dev).split(/\r?\n/).map((l) => l.trim()).filter((l, i, all) => !isHead(l) && (l || (i > 0 && all[i - 1])));
  const kv = lines.map((l) => l.match(KV));
  const at = kv.flatMap((m, i) => (m ? [i] : []));
  // Uten vedleggsrad (f.eks. importert): minst to slike linjer etter hverandre, så vanlig tekst med kolon står i fred
  const table = !!form || (at.length >= 2 && at[at.length - 1] - at[0] === at.length - 1);
  const text = lines.filter((_, i) => { const m = table && kv[i]; if (m) add(m[1], m[2]); return !m; }).join('\n').trim();
  return {
    rows: [...(nr ? [[`Nr. i ${form!.formTitle.charAt(0).toLowerCase()}${form!.formTitle.slice(1)}`, nr[1]] as [string, string]] : []), ...(nr ? rows.filter(([k, v]) => !(norm(k) === norm(nr[0]) && norm(v) === norm(nr[1]))) : rows)],
    text: text || null,
  };
}
