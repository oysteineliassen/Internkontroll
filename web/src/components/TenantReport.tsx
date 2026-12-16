import { Button, Checkbox, Group, Modal, Select, Stack, Text } from '@mantine/core';
import { IconUsers } from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useMe } from '../lib/auth';
import { q } from '../lib/queries';
import { downloadFile } from '../lib/sheet';
import { supabase } from '../lib/supabase';
import { tenantDeviations, tenantsFor } from '../lib/tenants';
import type { Deviation, Organization } from '../lib/types';
import { useTenants } from './BuildingTenants';
import { notifyError, notifyOk } from './Ui';

/**
 * «Rapport for leietaker» på kontrollen: bare avvikene for valgt leietaker.
 * Fellesareal, sjekkliste og vedlegg kan legges til. Lastes ned som PDF eller e-postutkast til leietakeren.
 */
export function TenantReportButton({ inspectionId, buildingId, buildingName, discipline, deviations, year }: {
  inspectionId: string; buildingId: string | null | undefined; buildingName: string; discipline: string; deviations: Deviation[]; year: number;
}) {
  const tenants = useTenants(buildingId ?? '__ingen');
  const [open, setOpen] = useState(false);
  const list = tenantsFor(tenants.data, buildingId, null);
  if (!buildingId || tenants.isError || !list.length) return null;
  return (
    <>
      <Button size="xs" variant="default" leftSection={<IconUsers size={14} />} onClick={() => setOpen(true)}>Rapport for leietaker</Button>
      {open && <TenantReportModal inspectionId={inspectionId} tenants={list} deviations={deviations} buildingName={buildingName}
        discipline={discipline} year={year} onClose={() => setOpen(false)} />}
    </>
  );
}

function TenantReportModal({ inspectionId, tenants, deviations, buildingName, discipline, year, onClose }: {
  inspectionId: string; tenants: ReturnType<typeof tenantsFor<import('../lib/types').Tenant>>; deviations: Deviation[];
  buildingName: string; discipline: string; year: number; onClose: () => void;
}) {
  const { orgId } = useMe();
  // Forhåndsvalg: leietakeren med flest avvik
  const [tenantId, setTenantId] = useState<string | null>(() =>
    [...tenants].sort((a, z) => deviations.filter((d) => d.tenant_id === z.id).length - deviations.filter((d) => d.tenant_id === a.id).length)[0]?.id ?? null);
  const [withCommon, setWithCommon] = useState(false);
  const [withChecklist, setWithChecklist] = useState(false);
  const [withForms, setWithForms] = useState(false);
  const [busy, setBusy] = useState<'pdf' | 'mail' | null>(null);
  const t = tenants.find((x) => x.id === tenantId) ?? null;
  const n = t ? tenantDeviations(deviations, t.id, withCommon).length : 0;
  const opts = () => ({ tenant: { id: t!.id, name: t!.name, area: t!.area }, withCommon, withChecklist, withForms });

  async function pdf() {
    setBusy('pdf');
    try { const { downloadInspectionReport } = await import('../lib/report/generate'); await downloadInspectionReport(inspectionId, undefined, opts()); }
    catch (e) { notifyError(e); } finally { setBusy(null); }
  }
  async function mail() {
    setBusy('mail');
    try {
      const [{ renderInspectionReport }, m] = await Promise.all([import('../lib/report/generate'), import('../lib/reportMail')]);
      const { blob, filename } = await renderInspectionReport(inspectionId, undefined, opts());
      const org = await q<Organization>(supabase.from('organizations').select('*').eq('id', orgId).single());
      const txt = m.mailText({ building: buildingName, customer: t!.name, year, disciplines: [discipline], intro: org.report_mail_intro, outro: org.report_mail_outro });
      const eml = await m.reportMailEml({ to: m.emails(t!.contact_email ?? ''), cc: [], ...txt, subject: `${txt.subject} - ${t!.name}`, files: [{ name: filename, blob }] });
      downloadFile(`E-post - ${t!.name.replace(/[\\/:*?"<>|]+/g, ' ')}.eml`, eml, 'message/rfc822');
      notifyOk(t!.contact_email ? 'E-posten er lastet ned – åpne fila for å se over og sende' : 'E-posten er lastet ned. Leietakeren har ingen e-post – fyll inn mottaker.');
    } catch (e) { notifyError(e); } finally { setBusy(null); }
  }

  return (
    <Modal opened onClose={onClose} title="Rapport for leietaker">
      <Stack gap="sm">
        <Select label="Leietaker" data={tenants.map((x) => ({ value: x.id, label: x.area ? `${x.name} (${x.area})` : x.name }))}
          value={tenantId} onChange={setTenantId} allowDeselect={false} searchable />
        <Text size="sm" c="dimmed">Rapporten har {n === 1 ? '1 avvik' : `${n} avvik`} fra denne kontrollen, i tillegg til åpne avvik fra tidligere kontroller.</Text>
        <Stack gap={6}>
          <Text size="sm" fw={500}>Ta også med</Text>
          <Checkbox label="Avvik i fellesareal" checked={withCommon} onChange={(e) => setWithCommon(e.currentTarget.checked)} />
          <Checkbox label="Sjekkliste og målinger" checked={withChecklist} onChange={(e) => setWithChecklist(e.currentTarget.checked)} />
          <Checkbox label="Vedlegg og dokumenter" checked={withForms} onChange={(e) => setWithForms(e.currentTarget.checked)} />
        </Stack>
        {t && !t.contact_email && <Text size="xs" c="dimmed">Leietakeren har ingen e-post registrert (legges inn på bygget).</Text>}
        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={onClose}>Lukk</Button>
          <Button variant="light" disabled={!t || !!busy} loading={busy === 'mail'} onClick={mail}>E-post til leietaker</Button>
          <Button disabled={!t || !!busy} loading={busy === 'pdf'} onClick={pdf}>Last ned PDF</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export const reportYear = (k: { completed_at: string | null; started_at: string | null }) => dayjs(k.completed_at ?? k.started_at ?? undefined).year();
