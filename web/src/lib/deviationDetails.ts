/** Det som trengs fra avviket. `formRow` og `fromCheckpoint` er bare kjent i rapporten. */
export interface DetailSource {
  title: string; description: string | null; location: string | null;
  form_id?: string | null; fromCheckpoint?: string | null;
  formRow?: { formTitle: string; values: [string, string][] } | null;
}

const norm = (v: string) => v.toLowerCase().replace(/\s+/g, ' ').trim();
const KV = /^((?:(?!\. )[^:,]){1,20}):\s+(\S.*)$/;
const PLACE = /^(etg|etasje|område|plassering)$/i;

/** «Nødlysliste» → «Nr. i nødlysliste». */
const numberLabel = (list: string) => `Nr. i ${list.charAt(0).toLowerCase()}${list.slice(1)}`;

/** Fjern sjekkpunktteksten fra beskrivelsen. Appen legger den inn først, eller på egen linje etter kommentaren. */
function findingText(dev: DetailSource): string {
  let text = (dev.description ?? '').trim();
  const cp = dev.fromCheckpoint?.trim();
  if (cp && text.toLowerCase().startsWith(cp.toLowerCase())) text = text.slice(cp.length).trim();
  if (cp) text = text.split(/\r?\n/).filter((l) => norm(l) !== norm(cp)).join('\n').trim();
  return norm(text) === norm(dev.title) ? '' : text;
}

/**
 * Opplysningene under tittelen på et avvik, i rapporten og i infovinduet på nettsiden: «Etikett: verdi» for seg og fri tekst for seg.
 * Et avvik fra en rad i et vedlegg har radens verdier både i beskrivelsen og på raden, og plasseringen i tillegg som eget felt.
 * Her vises hver opplysning én gang. Er beskrivelsen endret så den ikke lenger er lik raden, vises begge.
 */
export function deviationDetails(dev: DetailSource): { rows: [string, string][]; text: string | null } {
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
  // Uten raden for hånden leses nummeret i listen fra første linje, når resten av linjen er plasseringen
  let listNo: [string, string] | null = nr ? [numberLabel(form!.formTitle), nr[1]] : null;
  const lines = findingText(dev).split(/\r?\n/).map((l) => l.trim()).filter((l, i, all) => !isHead(l) && (l || (i > 0 && all[i - 1])));
  const first = !form && dev.form_id ? lines[0]?.match(/^(.{3,40}?) nr (\S+)(?: – (.+))?$/) : null;
  if (first && (first[3] ?? '').split('·').map(norm).filter(Boolean).every(inLocation)) { listNo = [numberLabel(first[1]), first[2]]; lines.shift(); }
  const kv = lines.map((l) => l.match(KV));
  const at = kv.flatMap((m, i) => (m ? [i] : []));
  // Uten vedleggsrad (f.eks. importert): minst to slike linjer etter hverandre, så vanlig tekst med kolon står i fred
  const table = !!form || !!listNo || (at.length >= 2 && at[at.length - 1] - at[0] === at.length - 1);
  const text = lines.filter((_, i) => { const m = table && kv[i]; if (m) add(m[1], m[2]); return !m; }).join('\n').trim();
  return {
    rows: [...(listNo ? [listNo] : []), ...(nr ? rows.filter(([k, v]) => !(norm(k) === norm(nr[0]) && norm(v) === norm(nr[1]))) : rows)],
    text: text || null,
  };
}
