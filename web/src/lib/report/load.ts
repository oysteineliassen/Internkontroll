import { controlNumber } from '../labels';
import { displayValue, fieldsOf, isFormEmpty } from '../forms';
import { PLACE_SELECT, q } from '../queries';
import { BUCKET, supabase } from '../supabase';
import type {
  Attachment, Building, Customer, Deviation, DeviationAction, Inspection, InspectionForm, InspectionResult, InstallationWithPlace, Organization, Profile, InspectionMeasurement,
} from '../types';
import type { ReportData, ReportDeviation, ReportForm, ReportPerson, ReportPhoto } from './types';

/** Last ned bilde og skaler ned (rapporten trenger ikke full oppløsning). */
async function toDataUrl(url: string, maxSide: number, keepPng = false): Promise<string | null> {
  try {
    const blob = await (await fetch(url)).blob();
    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    return canvas.toDataURL(keepPng ? 'image/png' : 'image/jpeg', 0.78);
  } catch {
    return null; // et manglende bilde skal ikke stoppe rapporten
  }
}

async function photosFor(attachments: Attachment[]): Promise<Map<string, ReportPhoto>> {
  const images = attachments.filter((a) => a.mime_type.startsWith('image/'));
  const out = new Map<string, ReportPhoto>();
  if (!images.length) return out;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(images.map((a) => a.storage_path), 600);
  const urls = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  await Promise.all(images.map(async (a) => {
    const url = urls.get(a.storage_path);
    const src = url ? await toDataUrl(url, 1000) : null;
    if (src) out.set(a.id, { src, caption: a.caption });
  }));
  return out;
}

const ATT = (col: string, ids: string[]) =>
  ids.length ? q<Attachment[]>(supabase.from('attachments').select('*').in(col, ids).is('deleted_at', null).order('created_at')) : Promise.resolve([] as Attachment[]);

/**
 * Henter alt til rapporten.
 * Valg (avklart): alle sjekkpunkter · avvik fra kontrollen + åpne avvik fra før på anlegget ·
 * bilder kun på avvik (inkl. bilder på sjekkpunktet avviket kom fra) · forsidebilde per bygg.
 */
export async function loadReportData(inspectionId: string): Promise<ReportData> {
  const k = await q<Inspection & { installations: InstallationWithPlace }>(
    supabase.from('inspections').select(`*, installations(${PLACE_SELECT})`).eq('id', inspectionId).single(),
  );
  const inst = k.installations;
  const [org, customer, building, results, profiles, devs, measurements] = await Promise.all([
    q<Organization>(supabase.from('organizations').select('*').eq('id', k.org_id).single()),
    inst.buildings?.customer_id ? q<Customer>(supabase.from('customers').select('*').eq('id', inst.buildings.customer_id).single()) : null,
    q<Building>(supabase.from('buildings').select('*').eq('id', inst.building_id).single()),
    q<InspectionResult[]>(supabase.from('inspection_results').select('*').eq('inspection_id', inspectionId).is('deleted_at', null).order('sort_order')),
    q<Profile[]>(supabase.from('profiles').select('*')),
    q<Deviation[]>(supabase.from('deviations').select('*').eq('installation_id', inst.id).is('deleted_at', null).order('number')),
    q<InspectionMeasurement[]>(supabase.from('inspection_measurements').select('*').eq('inspection_id', inspectionId).is('deleted_at', null).order('sort_order')),
  ]);
  const name = (id: string | null) => {
    const p = profiles.find((x) => x.id === id);
    return p ? p.full_name || p.email || 'Ukjent' : null;
  };

  const thisDevs = devs.filter((x) => x.inspection_id === inspectionId);
  const previous = devs.filter((x) => x.inspection_id !== inspectionId && x.status !== 'lukket'
    && (x.created_at ?? '') <= (k.completed_at ?? new Date().toISOString()));
  // Utbedret siden forrige kontroll: lukket etter at forrige fullførte kontroll på anlegget ble avsluttet
  const prevDone = (await q<{ completed_at: string | null }[]>(supabase.from('inspections').select('completed_at')
    .eq('installation_id', inst.id).eq('status', 'fullfort').neq('id', inspectionId).is('deleted_at', null)
    .order('completed_at', { ascending: false }).limit(1)))[0]?.completed_at ?? null;
  const closedSince = devs.filter((x) => x.inspection_id !== inspectionId && x.status === 'lukket' && x.closed_at
    && (!prevDone || x.closed_at >= prevDone) && x.closed_at <= (k.completed_at ?? new Date().toISOString()));
  const reportDevs = [...thisDevs, ...previous, ...closedSince];
  const actions = reportDevs.length
    ? await q<DeviationAction[]>(supabase.from('deviation_actions').select('*').in('deviation_id', reportDevs.map((x) => x.id)).is('deleted_at', null).order('performed_at'))
    : [];

  const avvikResultIds = results.filter((r) => r.result === 'avvik').map((r) => r.id);
  const [resultAtt, devAtt, actionAtt] = await Promise.all([
    ATT('inspection_result_id', avvikResultIds),
    ATT('deviation_id', reportDevs.map((x) => x.id)),
    ATT('deviation_action_id', actions.map((a) => a.id)),
  ]);
  const coverAtt = (await q<Attachment[]>(supabase.from('attachments').select('*').eq('building_id', inst.building_id)
    .eq('kind', 'forside').is('deleted_at', null).order('created_at', { ascending: false }).limit(1)))[0];
  const photos = await photosFor([...resultAtt, ...devAtt, ...actionAtt]);
  const pick = (atts: Attachment[], pred: (a: Attachment) => boolean) =>
    atts.filter(pred).map((a) => photos.get(a.id)).filter((p): p is ReportPhoto => !!p);

  const resultText = new Map(results.map((r) => [r.id, r.item_text]));
  const forms = await q<InspectionForm[]>(supabase.from('inspection_forms').select('*').eq('inspection_id', inspectionId).is('deleted_at', null).order('sort_order').order('created_at'));
  // Avvik kan også peke på rader i vedlegg fra tidligere kontroller
  const formIds = [...new Set(reportDevs.map((x) => x.form_id).filter((x): x is string => !!x))].filter((fid) => !forms.some((f) => f.id === fid));
  const otherForms = formIds.length ? await q<InspectionForm[]>(supabase.from('inspection_forms').select('*').in('id', formIds)) : [];
  const formById = new Map([...forms, ...otherForms].map((f) => [f.id, f]));
  const rowInfo = (x: Deviation): ReportDeviation['formRow'] => {
    const f = x.form_id ? formById.get(x.form_id) : undefined;
    const row = f?.data.rows?.find((r) => r.id === x.form_row_id);
    if (!f || !row) return null;
    return { formTitle: f.title, values: fieldsOf(f.kind, f.definition).map((c): [string, string] => [c.label, displayValue(c, row.values[c.key])]).filter(([, v]) => v) };
  };
  const docs = await q<Attachment[]>(supabase.from('attachments').select('*').eq('inspection_id', inspectionId).eq('kind', 'dokument').is('deleted_at', null).order('created_at'));
  const formAtt = forms.length ? await q<Attachment[]>(supabase.from('attachments').select('*').in('inspection_form_id', forms.map((f) => f.id)).is('deleted_at', null).order('created_at')) : [];
  const formPhotos = await photosFor(formAtt);
  const rowPhotosOf = (formId: string) => {
    const out: Record<string, ReportPhoto[]> = {};
    // IR-bilde først, så foto (som i Norik: IR-bilde + foto per termografipunkt)
    for (const a of [...formAtt].filter((x) => x.inspection_form_id === formId).sort((x, y) => (x.kind === 'ir' ? 0 : 1) - (y.kind === 'ir' ? 0 : 1))) {
      const p = formPhotos.get(a.id);
      if (p && a.form_row_id) (out[a.form_row_id] ??= []).push({ ...p, caption: a.kind === 'ir' ? 'IR' : 'Foto' });
    }
    return out;
  };
  const docPhotos = await photosFor(docs.filter((a) => a.mime_type.startsWith('image/')));
  const toReportDev = (x: Deviation): ReportDeviation => ({
    ...x,
    responsibleName: name(x.responsible_profile_id),
    fromCheckpoint: x.inspection_result_id ? resultText.get(x.inspection_result_id) ?? null : null,
    formRow: rowInfo(x),
    // Avviksbilder: bilder på avviket + bilder på sjekkpunktet avviket kom fra
    photos: [
      ...pick(devAtt, (a) => a.deviation_id === x.id),
      ...(x.inspection_result_id ? pick(resultAtt, (a) => a.inspection_result_id === x.inspection_result_id) : []),
    ],
    actions: actions.filter((a) => a.deviation_id === x.id).map((a) => ({
      performedAt: a.performed_at, by: name(a.performed_by) ?? 'Ukjent', comment: a.comment, newStatus: a.new_status,
      photos: pick(actionAtt, (p) => p.deviation_action_id === a.id),
    })),
  });

  const signed = async (path: string | null | undefined, max: number, png = false) => {
    if (!path) return null;
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600);
    return data?.signedUrl ? toDataUrl(data.signedUrl, max, png) : null;
  };
  const [logo, cover] = await Promise.all([signed(org.logo_path, 600, true), signed(coverAtt?.storage_path, 1600)]);
  const person = (id: string | null): ReportPerson | null => {
    const p = profiles.find((x) => x.id === id);
    return p ? { name: p.full_name || p.email || 'Ukjent', certificate: p.certificate_no, phone: p.phone, email: p.email } : null;
  };

  return {
    org: { name: org.name, orgNo: org.org_no, address: org.address, phone: org.phone, email: org.email, logo },
    customer: customer && {
      name: customer.name, orgNo: customer.org_no, address: customer.invoice_address, contactName: customer.contact_name,
      contactPhone: customer.contact_phone, contactEmail: customer.contact_email,
    },
    building: {
      name: building.name, address: building.address,
      postal: [building.postal_code, building.city].filter(Boolean).join(' ') || null, gnrBnr: building.gnr_bnr,
    },
    cover,
    installation: {
      name: inst.name, discipline: inst.discipline, manufacturer: inst.manufacturer, model: inst.model,
      serialNo: inst.serial_no, location: inst.location, installedYear: inst.installed_year, description: inst.description,
    },
    inspection: {
      number: k.number, controlNumber: controlNumber(k), title: k.title ?? 'Kontroll', status: k.status, startedAt: k.started_at, completedAt: k.completed_at,
      plannedDate: k.planned_date, isSelfCheck: k.is_self_check, purpose: k.purpose, conclusion: k.conclusion,
      condition: k.condition, comment: k.summary, regulationLevel: k.regulation_level, declaration: k.declaration,
      performedBy: person(k.performed_by), observer: person(k.observer_id),
    },
    results: results.map((r) => ({
      ...r, deviationNumbers: thisDevs.filter((x) => x.inspection_result_id === r.id && x.number != null).map((x) => x.number!),
    })),
    measurements,
    deviations: thisDevs.map(toReportDev),
    previousOpen: previous.map(toReportDev),
    recentlyClosed: closedSince.map(toReportDev),
    forms: forms.filter((f) => !isFormEmpty(f)).map((f): ReportForm => ({
      title: f.title, kind: f.kind, definition: f.definition, data: f.data,
      rowDeviations: Object.fromEntries(devs.filter((x) => x.form_id === f.id && x.form_row_id).map((x) => [x.form_row_id!, x.number])),
      rowPhotos: rowPhotosOf(f.id),
    })),
    documents: docs.map((a) => docPhotos.get(a.id)).filter((p): p is ReportPhoto => !!p),
    generatedAt: new Date().toISOString(),
  };
}

/** Opplastede PDF-er på kontrollen (flettes inn bakerst i rapporten). */
export async function loadPdfAppendices(inspectionId: string): Promise<{ name: string; bytes: ArrayBuffer }[]> {
  const docs = await q<Attachment[]>(supabase.from('attachments').select('*').eq('inspection_id', inspectionId).eq('kind', 'dokument')
    .eq('mime_type', 'application/pdf').is('deleted_at', null).order('created_at'));
  const out: { name: string; bytes: ArrayBuffer }[] = [];
  for (const d of docs) {
    const { data } = await supabase.storage.from(BUCKET).download(d.storage_path);
    if (data) out.push({ name: d.caption ?? 'Vedlegg', bytes: await data.arrayBuffer() });
  }
  return out;
}
