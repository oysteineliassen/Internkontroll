import { controlNumber } from '../labels';
import { displayValue, fieldsOf, filledRows, isFormEmpty } from '../forms';
import { PLACE_SELECT, q } from '../queries';
import { BUCKET, supabase } from '../supabase';
import type {
  Attachment, Building, Customer, Deviation, DeviationAction, Inspection, InspectionForm, InspectionResult, InstallationWithPlace, Organization, Profile, InspectionMeasurement, Tenant,
} from '../types';
import { deviationTenantText } from '../tenants';
import { buildCarryover, carriedFor, carryoverSummary, priorInspections } from '../carryover';
import type { ReportData, ReportDeviation, ReportForm, ReportPerson, ReportPhoto } from './types';

/** Last ned bilde og skaler ned (rapporten trenger ikke full oppløsning). */
export async function toDataUrl(url: string, maxSide: number, keepPng = false): Promise<string | null> {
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

/** Datakilde for rapporten: Supabase (nettsiden) eller telefonens lokale database (mobilappen). */
export interface ReportSource {
  inspection(id: string): Promise<Inspection>;
  organization(id: string): Promise<Organization>;
  installation(id: string): Promise<InstallationWithPlace>;
  customer(id: string): Promise<Customer | null>;
  building(id: string): Promise<Building>;
  results(inspectionId: string): Promise<InspectionResult[]>;
  profiles(): Promise<Profile[]>;
  deviationsForInstallation(installationId: string): Promise<Deviation[]>;
  measurements(inspectionId: string): Promise<InspectionMeasurement[]>;
  /** Fullføringstidspunkt for forrige fullførte kontroll på anlegget (ekskl. denne). */
  lastCompleted(installationId: string, exceptInspectionId: string): Promise<string | null>;
  /** Alle kontroller på anlegget (for videreføring av «Ikke kontrollert»). */
  inspectionsOn(installationId: string): Promise<Inspection[]>;
  resultsOf(inspectionIds: string[]): Promise<InspectionResult[]>;
  actions(deviationIds: string[]): Promise<DeviationAction[]>;
  attachments(column: string, ids: string[]): Promise<Attachment[]>;
  cover(buildingId: string): Promise<Attachment | null>;
  forms(inspectionId: string): Promise<InspectionForm[]>;
  formsByIds(ids: string[]): Promise<InspectionForm[]>;
  documents(inspectionId: string): Promise<Attachment[]>;
  /** Leietakere på bygget (migrasjon 44, valgfri). */
  tenants?(buildingId: string): Promise<Tenant[]>;
  /** Opplastede PDF-er som legges bakerst i rapporten (valgfri). */
  pdfAppendices?(inspectionId: string): Promise<{ name: string; bytes: ArrayBuffer }[]>;
  /** Bilde som data-URL, nedskalert til maxSide (null hvis det ikke finnes). */
  image(a: Attachment, maxSide: number): Promise<string | null>;
  logo(path: string | null): Promise<string | null>;
}


/** Supabase-kilde (nettsiden). */
export const onlineSource: ReportSource = {
  inspection: (id) => q<Inspection>(supabase.from('inspections').select('*').eq('id', id).single()),
  organization: (id) => q<Organization>(supabase.from('organizations').select('*').eq('id', id).single()),
  installation: (id) => q<InstallationWithPlace>(supabase.from('installations').select(PLACE_SELECT).eq('id', id).single()),
  customer: (id) => q<Customer>(supabase.from('customers').select('*').eq('id', id).single()),
  building: (id) => q<Building>(supabase.from('buildings').select('*').eq('id', id).single()),
  results: (id) => q<InspectionResult[]>(supabase.from('inspection_results').select('*').eq('inspection_id', id).is('deleted_at', null).order('sort_order')),
  profiles: () => q<Profile[]>(supabase.from('profiles').select('*')),
  deviationsForInstallation: (id) => q<Deviation[]>(supabase.from('deviations').select('*').eq('installation_id', id).is('deleted_at', null).order('number')),
  measurements: (id) => q<InspectionMeasurement[]>(supabase.from('inspection_measurements').select('*').eq('inspection_id', id).is('deleted_at', null).order('sort_order')),
  lastCompleted: async (instId, except) => (await q<{ completed_at: string | null }[]>(supabase.from('inspections').select('completed_at')
    .eq('installation_id', instId).eq('status', 'fullfort').neq('id', except).is('deleted_at', null)
    .order('completed_at', { ascending: false }).limit(1)))[0]?.completed_at ?? null,
  inspectionsOn: (id) => q<Inspection[]>(supabase.from('inspections').select('*').eq('installation_id', id).is('deleted_at', null)),
  resultsOf: (ids) => (ids.length ? q<InspectionResult[]>(supabase.from('inspection_results').select('*').in('inspection_id', ids).is('deleted_at', null)) : Promise.resolve([])),
  actions: (ids) => (ids.length ? q<DeviationAction[]>(supabase.from('deviation_actions').select('*').in('deviation_id', ids).is('deleted_at', null).order('performed_at')) : Promise.resolve([])),
  attachments: (col, ids) => (ids.length ? q<Attachment[]>(supabase.from('attachments').select('*').in(col, ids).is('deleted_at', null).order('created_at')) : Promise.resolve([])),
  cover: async (bId) => (await q<Attachment[]>(supabase.from('attachments').select('*').eq('building_id', bId)
    .eq('kind', 'forside').is('deleted_at', null).order('created_at', { ascending: false }).limit(1)))[0] ?? null,
  forms: (id) => q<InspectionForm[]>(supabase.from('inspection_forms').select('*').eq('inspection_id', id).is('deleted_at', null).order('sort_order').order('created_at')),
  formsByIds: (ids) => (ids.length ? q<InspectionForm[]>(supabase.from('inspection_forms').select('*').in('id', ids)) : Promise.resolve([])),
  tenants: (id) => q<Tenant[]>(supabase.from('tenants').select('*').eq('building_id', id)),
  documents: (id) => q<Attachment[]>(supabase.from('attachments').select('*').eq('inspection_id', id).eq('kind', 'dokument').is('deleted_at', null).order('created_at')),
  image: async (a, max) => {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(a.storage_path, 600);
    return data?.signedUrl ? toDataUrl(data.signedUrl, max) : null;
  },
  logo: async (path) => {
    if (!path) return null;
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600);
    return data?.signedUrl ? toDataUrl(data.signedUrl, 600, true) : null;
  },
};

/**
 * Henter alt til rapporten.
 * Valg (avklart): alle sjekkpunkter · avvik fra kontrollen + åpne avvik fra før på anlegget ·
 * bilder kun på avvik (inkl. bilder på sjekkpunktet avviket kom fra) · forsidebilde per bygg.
 */
export async function loadReportData(inspectionId: string, src: ReportSource = onlineSource): Promise<ReportData> {
  const k = await src.inspection(inspectionId);
  const inst = await src.installation(k.installation_id);
  const [org, customer, building, results, profiles, devs, measurements] = await Promise.all([
    src.organization(k.org_id),
    inst.buildings?.customer_id ? src.customer(inst.buildings.customer_id) : Promise.resolve(null),
    src.building(inst.building_id),
    src.results(inspectionId),
    src.profiles(),
    src.deviationsForInstallation(inst.id),
    src.measurements(inspectionId),
  ]);
  const name = (id: string | null) => {
    const p = profiles.find((x) => x.id === id);
    return p ? p.full_name || p.email || 'Ukjent' : null;
  };

  // Avvik fra denne kontrollen: knyttet til kontrollen, eller registrert på anlegget mens kontrollen pågikk
  // (frittstående avvik uten kontroll-id), så de ikke feilaktig vises som «overført fra tidligere».
  const begin = k.started_at ?? k.created_at ?? '';
  const end = k.completed_at ?? new Date().toISOString();
  const duringThis = (x: Deviation) => x.inspection_id === inspectionId
    || (x.inspection_id == null && begin !== '' && (x.created_at ?? '') >= begin && (x.created_at ?? '') <= end);
  const thisDevs = devs.filter(duringThis);
  const previous = devs.filter((x) => !duringThis(x) && x.status === 'apen'
    && (x.created_at ?? '') <= (k.completed_at ?? new Date().toISOString()));
  // Utbedret siden forrige kontroll: lukket etter at forrige fullførte kontroll på anlegget ble avsluttet
  const prevDone = await src.lastCompleted(inst.id, inspectionId);
  const closedSince = devs.filter((x) => x.inspection_id !== inspectionId && x.status !== 'apen' && x.closed_at
    && (!prevDone || x.closed_at >= prevDone) && x.closed_at <= (k.completed_at ?? new Date().toISOString()));
  const reportDevs = [...thisDevs, ...previous, ...closedSince];
  // «Ikke kontrollert» ved forrige kontroll
  const allOnInst = await src.inspectionsOn(inst.id);
  const prior = priorInspections(k, allOnInst);
  const carry = buildCarryover(prior, await src.resultsOf(prior.map((p) => p.id)));
  const carryover = carry.previous && carry.items.size ? {
    previousDate: carry.previous.completedAt, ...carryoverSummary(carry, results),
    byResult: Object.fromEntries(results.flatMap((r) => { const c = carriedFor(carry, r); return c ? [[r.id, c]] : []; })),
  } : null;
  const actions = await src.actions(reportDevs.map((x) => x.id));

  const avvikResultIds = results.filter((r) => r.result === 'avvik').map((r) => r.id);
  const [resultAtt, devAtt, actionAtt] = await Promise.all([
    src.attachments('inspection_result_id', avvikResultIds),
    src.attachments('deviation_id', reportDevs.map((x) => x.id)),
    src.attachments('deviation_action_id', actions.map((a) => a.id)),
  ]);
  const coverAtt = await src.cover(inst.building_id);
  const photosFor = async (atts: Attachment[], max = 1000) => {
    const out = new Map<string, ReportPhoto>();
    await Promise.all(atts.filter((a) => a.mime_type.startsWith('image/')).map(async (a) => {
      const img = await src.image(a, max).catch(() => null);
      if (img) out.set(a.id, { src: img, caption: a.caption });
    }));
    return out;
  };
  const photos = await photosFor([...resultAtt, ...devAtt, ...actionAtt]);
  const pick = (atts: Attachment[], pred: (a: Attachment) => boolean) =>
    atts.filter(pred).map((a) => photos.get(a.id)).filter((p): p is ReportPhoto => !!p);

  const resultText = new Map(results.map((r) => [r.id, r.item_text]));
  const forms = await src.forms(inspectionId);
  // Avvik kan også peke på rader i vedlegg fra tidligere kontroller
  const formIds = [...new Set(reportDevs.map((x) => x.form_id).filter((x): x is string => !!x))].filter((fid) => !forms.some((f) => f.id === fid));
  const otherForms = await src.formsByIds(formIds);
  const formById = new Map([...forms, ...otherForms].map((f) => [f.id, f]));
  const rowInfo = (x: Deviation): ReportDeviation['formRow'] => {
    const f = x.form_id ? formById.get(x.form_id) : undefined;
    const row = f?.data.rows?.find((r) => r.id === x.form_row_id);
    if (!f || !row) return null;
    return { formTitle: f.title, values: fieldsOf(f.kind, f.definition).map((c): [string, string] => [c.label, displayValue(c, row.values[c.key])]).filter(([, v]) => v) };
  };
  const docs = await src.documents(inspectionId);
  const tenants = await (src.tenants?.(inst.building_id) ?? Promise.resolve([] as Tenant[])).catch(() => [] as Tenant[]);
  const formAtt = await src.attachments('inspection_form_id', forms.map((f) => f.id));
  const formPhotos = await photosFor(formAtt);
  const rowPhotosOf = (formId: string) => {
    const out: Record<string, ReportPhoto[]> = {};
    // IR-bilde først, så foto (IR-bilde + foto per termografipunkt)
    for (const a of [...formAtt].filter((x) => x.inspection_form_id === formId).sort((x, y) => (x.kind === 'ir' ? 0 : 1) - (y.kind === 'ir' ? 0 : 1))) {
      const p = formPhotos.get(a.id);
      if (p && a.form_row_id) (out[a.form_row_id] ??= []).push({ ...p, caption: a.kind === 'ir' ? 'IR' : 'Foto' });
    }
    return out;
  };
  const docPhotos = await photosFor(docs);
  const toReportDev = (x: Deviation): ReportDeviation => ({
    ...x,
    responsibleName: name(x.responsible_profile_id),
    fromCheckpoint: x.inspection_result_id ? resultText.get(x.inspection_result_id) ?? null : null,
    formRow: rowInfo(x),
    tenantText: deviationTenantText(x, tenants),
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

  const [logo, cover] = await Promise.all([
    src.logo(org.logo_path).catch(() => null),
    coverAtt ? src.image(coverAtt, 1600).catch(() => null) : Promise.resolve(null),
  ]);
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
      contactName: building.contact_name ?? null, contactPhone: building.contact_phone ?? null, contactEmail: building.contact_email ?? null,
    },
    cover,
    installation: {
      name: inst.name, discipline: inst.discipline, manufacturer: inst.manufacturer, model: inst.model,
      serialNo: inst.serial_no, location: inst.location, installedYear: inst.installed_year, description: inst.description,
    },
    inspection: {
      number: k.number, controlNumber: controlNumber(k), projectNumber: (k.project_number?.trim() || k.case_number?.trim()) || null, title: k.title ?? 'Kontroll', status: k.status, startedAt: k.started_at, completedAt: k.completed_at,
      plannedDate: k.planned_date, isSelfCheck: k.is_self_check, purpose: k.purpose, conclusion: k.conclusion,
      condition: k.condition, comment: k.summary, regulationLevel: k.regulation_level, declaration: k.declaration,
      intervalMonths: k.interval_months ?? null, nextPlanned: nextPlanned(k, allOnInst),
      performedBy: person(k.performed_by), observer: person(k.observer_id),
    },
    results: results.map((r) => ({
      ...r, deviationNumbers: thisDevs.filter((x) => x.inspection_result_id === r.id && x.number != null).map((x) => x.number!),
    })),
    measurements,
    deviations: thisDevs.map(toReportDev),
    previousOpen: previous.map(toReportDev),
    recentlyClosed: closedSince.map(toReportDev),
    carryover,
    // Vedlegg som er valgt bort fra rapporten (detektorlisten er av som standard) tas ikke med
    forms: forms.filter((f) => !isFormEmpty(f) && f.include_in_report !== false).map((f): ReportForm => ({
      // Tabeller: rader som ikke er fylt ut (ferdige rader ingen har rørt) er «ikke relevant»
      title: f.title, kind: f.kind, definition: f.definition, data: f.kind === 'table' ? { ...f.data, rows: filledRows(f.definition, f.data.rows) } : f.data,
      rowDeviations: Object.fromEntries(devs.filter((x) => x.form_id === f.id && x.form_row_id).map((x) => [x.form_row_id!, x.number])),
      rowPhotos: rowPhotosOf(f.id),
    })),
    documents: docs.map((a) => docPhotos.get(a.id)).filter((p): p is ReportPhoto => !!p),
    generatedAt: new Date().toISOString(),
  };
}

export interface TenantReportOptions {
  tenant: { id: string; name: string; area: string | null };
  /** Ta med avvik i fellesareal. */
  withCommon: boolean;
  /** Ta med sjekklisten og målingene. */
  withChecklist: boolean;
  /** Ta med vedlegg og opplastede dokumenter. */
  withForms: boolean;
}

/** Rapport for én leietaker: bare leietakerens avvik (eventuelt fellesareal); resten etter valg. */
export function tenantView(data: ReportData, o: TenantReportOptions): ReportData {
  const mine = (x: { tenant_id?: string | null; common_area?: boolean | null }) => x.tenant_id === o.tenant.id || (o.withCommon && !!x.common_area);
  // Leietakerlinjen ved hvert avvik trengs ikke når hele rapporten gjelder én leietaker
  const strip = <T extends { tenantText?: string | null; tenant_id?: string | null }>(x: T): T => (x.tenant_id === o.tenant.id ? { ...x, tenantText: null } : x);
  const deviations = data.deviations.filter(mine).map(strip);
  const nums = new Set(deviations.map((x) => x.number));
  return {
    ...data,
    tenant: { name: o.tenant.name, area: o.tenant.area, withCommon: o.withCommon },
    deviations,
    previousOpen: data.previousOpen.filter(mine).map(strip),
    recentlyClosed: (data.recentlyClosed ?? []).filter(mine).map(strip),
    results: o.withChecklist ? data.results.map((r) => ({ ...r, deviationNumbers: r.deviationNumbers.filter((n) => nums.has(n)) })) : [],
    measurements: o.withChecklist ? data.measurements : [],
    carryover: o.withChecklist ? data.carryover : null,
    forms: o.withForms ? data.forms : [],
    documents: o.withForms ? data.documents : [],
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

/**
 * Planlagt neste kontroll som «Q4 2027»: den planlagte oppfølgingskontrollen hvis den finnes,
 * ellers regnet ut som i databasen (planlagt måned/år, ellers fullført-måned, + intervall).
 */
export function nextPlanned(k: Inspection, all: Inspection[]): string | null {
  const quarter = (y: number, m: number | null) => (m ? `Q${Math.ceil(m / 3)} ${y}` : String(y));
  const next = all.find((x) => x.previous_inspection_id === k.id && !x.deleted_at);
  if (next) {
    if (next.planned_date) { const d = new Date(next.planned_date); return quarter(d.getFullYear(), d.getMonth() + 1); }
    if (next.planned_year) return quarter(next.planned_year, next.planned_month);
  }
  if (!k.interval_months) return null;
  const base = k.planned_year ? new Date(k.planned_year, (k.planned_month ?? 1) - 1, 1)
    : new Date(k.completed_at ?? k.started_at ?? Date.now());
  const d = new Date(base.getFullYear(), base.getMonth() + k.interval_months, 1);
  return quarter(d.getFullYear(), d.getMonth() + 1);
}
