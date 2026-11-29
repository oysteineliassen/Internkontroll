import { PLACE_SELECT, q } from '../queries';
import { BUCKET, supabase } from '../supabase';
import type {
  Attachment, Building, Customer, Deviation, DeviationAction, Inspection, InspectionResult, InstallationWithPlace, Organization, Profile,
} from '../types';
import type { ReportData, ReportDeviation, ReportPhoto } from './types';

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
 * bilder kun på avvik og på sjekkpunkter med avvik.
 */
export async function loadReportData(inspectionId: string): Promise<ReportData> {
  const k = await q<Inspection & { installations: InstallationWithPlace }>(
    supabase.from('inspections').select(`*, installations(${PLACE_SELECT})`).eq('id', inspectionId).single(),
  );
  const inst = k.installations;
  const [org, customer, building, results, profiles, devs] = await Promise.all([
    q<Organization>(supabase.from('organizations').select('*').eq('id', k.org_id).single()),
    inst.buildings?.customer_id ? q<Customer>(supabase.from('customers').select('*').eq('id', inst.buildings.customer_id).single()) : null,
    q<Building>(supabase.from('buildings').select('*').eq('id', inst.building_id).single()),
    q<InspectionResult[]>(supabase.from('inspection_results').select('*').eq('inspection_id', inspectionId).is('deleted_at', null).order('sort_order')),
    q<Profile[]>(supabase.from('profiles').select('*')),
    q<Deviation[]>(supabase.from('deviations').select('*').eq('installation_id', inst.id).is('deleted_at', null).order('number')),
  ]);
  const name = (id: string | null) => {
    const p = profiles.find((x) => x.id === id);
    return p ? p.full_name || p.email || 'Ukjent' : null;
  };

  const thisDevs = devs.filter((x) => x.inspection_id === inspectionId);
  const previous = devs.filter((x) => x.inspection_id !== inspectionId && x.status !== 'lukket'
    && (x.created_at ?? '') <= (k.completed_at ?? new Date().toISOString()));
  const reportDevs = [...thisDevs, ...previous];
  const actions = reportDevs.length
    ? await q<DeviationAction[]>(supabase.from('deviation_actions').select('*').in('deviation_id', reportDevs.map((x) => x.id)).is('deleted_at', null).order('performed_at'))
    : [];

  const avvikResultIds = results.filter((r) => r.result === 'avvik').map((r) => r.id);
  const [resultAtt, devAtt, actionAtt] = await Promise.all([
    ATT('inspection_result_id', avvikResultIds),
    ATT('deviation_id', reportDevs.map((x) => x.id)),
    ATT('deviation_action_id', actions.map((a) => a.id)),
  ]);
  const photos = await photosFor([...resultAtt, ...devAtt, ...actionAtt]);
  const pick = (atts: Attachment[], pred: (a: Attachment) => boolean) =>
    atts.filter(pred).map((a) => photos.get(a.id)).filter((p): p is ReportPhoto => !!p);

  const toReportDev = (x: Deviation): ReportDeviation => ({
    ...x,
    responsibleName: name(x.responsible_profile_id),
    photos: pick(devAtt, (a) => a.deviation_id === x.id),
    actions: actions.filter((a) => a.deviation_id === x.id).map((a) => ({
      performedAt: a.performed_at, by: name(a.performed_by) ?? 'Ukjent', comment: a.comment, newStatus: a.new_status,
      photos: pick(actionAtt, (p) => p.deviation_action_id === a.id),
    })),
  });

  let logo: string | null = null;
  if (org.logo_path) {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(org.logo_path, 600);
    if (data?.signedUrl) logo = await toDataUrl(data.signedUrl, 600, true);
  }
  const performer = profiles.find((p) => p.id === k.performed_by);

  return {
    org: { name: org.name, orgNo: org.org_no, address: org.address, phone: org.phone, email: org.email, logo },
    customer: customer && {
      name: customer.name, orgNo: customer.org_no, contactName: customer.contact_name,
      contactPhone: customer.contact_phone, contactEmail: customer.contact_email,
    },
    building: { name: building.name, address: [building.address, [building.postal_code, building.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null },
    installation: {
      name: inst.name, discipline: inst.discipline, manufacturer: inst.manufacturer, model: inst.model,
      serialNo: inst.serial_no, location: inst.location, installedYear: inst.installed_year,
    },
    inspection: {
      title: k.title ?? 'Kontroll', status: k.status, startedAt: k.started_at, completedAt: k.completed_at, summary: k.summary,
      performedBy: performer ? { name: performer.full_name || performer.email || 'Ukjent', certificate: performer.certificate_no } : null,
    },
    results: results.map((r) => ({ ...r, photos: r.result === 'avvik' ? pick(resultAtt, (a) => a.inspection_result_id === r.id) : [] })),
    deviations: thisDevs.map(toReportDev),
    previousOpen: previous.map(toReportDev),
    generatedAt: new Date().toISOString(),
  };
}
