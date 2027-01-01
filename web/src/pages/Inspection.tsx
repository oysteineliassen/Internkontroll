import { DeviationsPage } from './Deviations';
import { ActionIcon, Alert, Badge, Button, Card, Grid, Group, Menu, Progress, Stack, Table, Tabs, Text, TextInput, Textarea, Title } from '@mantine/core';
import { useEffect } from 'react';
import { FormModal, type Field } from '../components/FormModal';
import { useMe } from '../lib/auth';
import { blanksToNull } from '../lib/db';
import { INSPECTION_STATUS, MONTHS, inspectionNumber, intervalLabel, plannedLabel } from '../lib/labels';
import { notifyOk, Loading } from '../components/Ui';
import { useNavigate } from 'react-router-dom';
import { IconArrowsRightLeft, IconCalendar, IconDots, IconFileTypePdf, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { hoursPatch } from '../lib/completion';
import { downloadInspectionReport } from '../lib/report/generate';
import { InspectionForms } from '../components/Forms';
import { TenantReportButton, reportYear } from '../components/TenantReport';
import { MoveInspectionDialog } from '../components/MoveCustomer';
import { CompleteInspectionModal } from '../components/CompleteInspection';
import { DeleteInspectionModal } from '../components/DeleteInspection';
import { useTenants } from '../components/BuildingTenants';
import { MeasurementsCard, useMeasurements } from '../components/Measurements';
import { CommentCell, CreateDeviationButton, MeasurementCell, ResultButtons } from '../components/ResultEditor';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useSearchParams } from 'react-router-dom';
import { PageHeader, PhotoGrid, notifyError } from '../components/Ui';
import { updateRow } from '../lib/db';
import { fmtDateTime } from '../lib/labels';
import { PLACE_SELECT, placeLabel, profileName, q, qIn, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Attachment, Deviation, Inspection, InspectionResult, InstallationWithPlace } from '../lib/types';

export function InspectionPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const profiles = useProfiles();
  const [making, setMaking] = useState(false);
  const [editPlan, setEditPlan] = useState(false);
  const [moving, setMoving] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Fanen huskes i adressen (?fane=vedlegg), så tilbakeknappen og lenker treffer riktig fane
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('fane') ?? 'sjekkliste';
  const setTab = (v: string) => { const n = new URLSearchParams(sp); if (v === 'sjekkliste') n.delete('fane'); else n.set('fane', v); setSp(n, { replace: true }); };
  const { isAdmin } = useMe();
  const nav = useNavigate();
  const insp = useQuery({
    queryKey: ['inspection', id],
    queryFn: () => q<Inspection & { installations: InstallationWithPlace }>(supabase.from('inspections').select(`*, installations(${PLACE_SELECT})`).eq('id', id).single()),
  });
  const results = useQuery({
    queryKey: ['inspection_results', id],
    queryFn: () => q<InspectionResult[]>(supabase.from('inspection_results').select('*').eq('inspection_id', id).is('deleted_at', null).order('sort_order')),
  });
  const measurements = useMeasurements(id);
  const tenants = useTenants(insp.data?.installations?.buildings?.id);
  const deviations = useQuery({
    queryKey: ['deviations', 'inspection', id],
    queryFn: () => q<Deviation[]>(supabase.from('deviations').select('*').eq('inspection_id', id).is('deleted_at', null)),
  });
  const photos = useQuery({
    queryKey: ['inspection_photos', id],
    enabled: results.isSuccess,
    queryFn: async () => {
      const ids = (results.data ?? []).map((r) => r.id);
      return qIn<Attachment>(ids, (part) => supabase.from('attachments').select('*').in('inspection_result_id', part).is('deleted_at', null));
    },
  });

  const k0 = insp.data;
  const [info, setInfo] = useState<Record<string, string>>({});
  useEffect(() => {
    if (k0) setInfo({
      purpose: k0.purpose ?? '', conclusion: k0.conclusion ?? '', condition: k0.condition ?? '',
      regulation_level: k0.regulation_level ?? '', summary: k0.summary ?? '', declaration: k0.declaration ?? '',
    });
  }, [k0]);
  const [savingInfo, setSavingInfo] = useState(false);

  if (insp.isLoading || results.isLoading) return <Loading what="kontrollen" />;
  const k = insp.data;
  if (!k) return <Text c="red">Fant ikke kontrollen</Text>;
  const rs = results.data ?? [];
  const counts = { ok: 0, avvik: 0, ia: 0, ik: 0, none: 0 };
  rs.forEach((r) => { counts[r.result ?? 'none']++; });
  let lastSection: string | null = null;
  // Batterikapasitet fra vedlegget «Brannalarmsentral» (til kalkulatoren for strømtrekk)
  // Sjekkpunkter kan fylles ut her når kontrollen pågår (planlagt må startes, fullført må gjenåpnes)
  const readOnly = k.status !== 'utkast';

  const infoChanged = ['purpose', 'conclusion', 'condition', 'regulation_level', 'summary', 'declaration']
    .some((f) => (info[f] ?? '') !== ((k as unknown as Record<string, string | null>)[f] ?? ''));
  async function saveInfo() {
    setSavingInfo(true);
    try { await updateRow('inspections', id, blanksToNull({ ...info })); notifyOk('Opplysningene er lagret'); qc.invalidateQueries({ queryKey: ['inspection', id] }); }
    catch (e) { notifyError(e); } finally { setSavingInfo(false); }
  }
  const staff = (profiles.data ?? []).filter((p) => p.active && p.role !== 'forvalter').map((p) => ({ value: p.id, label: p.full_name || p.email || p.id }));
  const planFields: Field[] = [
    { key: 'title', label: 'Tittel', type: 'text', required: true },
    { key: 'project_number', label: 'Prosjektnr.', type: 'text', description: 'Hentes fra bygget når kontrollen opprettes. Endres her bare for denne rapporten.' },
    { key: 'planned_month', label: 'Kontrollmåned', type: 'select', options: MONTHS.map((m, i) => ({ value: String(i + 1), label: m })) },
    { key: 'planned_year', label: 'Kontrollår', type: 'number', min: 2000 },
    { key: 'planned_date', label: 'Kontrolldato', type: 'date' },
    { key: 'interval_months', label: 'Intervall (måneder)', type: 'number', min: 1, description: 'F.eks. 12 = hvert år. Tom = ingen gjentakelse. Neste kontroll planlegges når denne fullføres.' },
    { key: 'performed_by', label: 'Utføres av', type: 'select', options: staff, clearable: true, searchable: true },
    { key: 'responsible_id', label: 'Ansvarlig', type: 'select', options: staff, clearable: true, searchable: true },
    { key: 'observer_id', label: 'Observatør', type: 'select', options: staff, clearable: true, searchable: true },
    { key: 'hour_estimate', label: 'Timeestimat', type: 'number', decimal: true, min: 0 },
    { key: 'hours_spent', label: 'Timer brukt', type: 'number', decimal: true, min: 0, description: 'Inkludert rapportering. Telles i årsrapporten.' },
    { key: 'is_self_check', label: 'Egenkontroll', type: 'checkbox' },
    { key: 'comment', label: 'Kommentar (til tekniker)', type: 'textarea' },
  ];

  const refresh = () => { qc.invalidateQueries({ queryKey: ['inspection', id] }); qc.invalidateQueries({ queryKey: ['inspections'] }); };
  // completed_at beholdes, så rapporten får samme kontrolldato når kontrollen fullføres igjen
  async function reopen() {
    try { await updateRow('inspections', id, { status: 'utkast' }); refresh(); notifyOk('Kontrollen er gjenåpnet. Kontrolldatoen beholdes.'); }
    catch (e) { notifyError(e); }
  }

  return (
    <>
      <PageHeader title={`${k.title ?? 'Kontroll'} ${inspectionNumber(k)}`}
        crumbs={[{ label: 'Kunder', to: '/kunder' }, { label: placeLabel(k.installations), to: `/anlegg/${k.installation_id}` }]}
        subtitle={(k.status === 'planlagt'
          ? `Planlagt ${plannedLabel(k)} · utføres av ${profileName(profiles.data, k.performed_by)}`
          : `Utført av ${profileName(profiles.data, k.performed_by)} · startet ${fmtDateTime(k.started_at)}${k.completed_at ? ` · ${k.status === 'fullfort' ? 'fullført' : 'sist fullført'} ${fmtDateTime(k.completed_at)}` : ''}`) + (k.interval_months ? ` · gjentas ${intervalLabel(k.interval_months)}` : '') + ((k.project_number ?? k.case_number) ? ` · prosjektnr. ${k.project_number ?? k.case_number}` : '')}
        actions={<>
          <Badge size="lg" variant="light" color={INSPECTION_STATUS[k.status]?.color}>{INSPECTION_STATUS[k.status]?.label}</Badge>
          {k.status === 'planlagt' && <Button variant="default" onClick={async () => {
            try {
              await updateRow('inspections', id, { status: 'utkast', started_at: new Date().toISOString() });
              qc.invalidateQueries({ queryKey: ['inspection', id] }); qc.invalidateQueries({ queryKey: ['inspections'] });
              notifyOk('Kontrollen er startet – sjekkpunktene kan fylles ut');
            } catch (e) { notifyError(e); }
          }}>Start kontroll</Button>}
          {k.status !== 'planlagt' && <Button variant="default" onClick={() => (k.status === 'fullfort' ? void reopen() : setCompleting(true))}>{k.status === 'fullfort' ? 'Gjenåpne' : 'Marker fullført'}</Button>}
          <TenantReportButton inspectionId={id} buildingId={k.installations?.buildings?.id} buildingName={k.installations?.buildings?.name ?? ''}
            discipline={k.installations?.discipline ?? ''} deviations={deviations.data ?? []} year={reportYear(k)} />
          <Button leftSection={<IconFileTypePdf size={16} />} loading={making}
            onClick={async () => { setMaking(true); try { await downloadInspectionReport(id); } catch (e) { notifyError(e); } finally { setMaking(false); } }}>
            Last ned rapport
          </Button>
          <Menu position="bottom-end" withinPortal>
            <Menu.Target><ActionIcon variant="default" size={36} aria-label="Flere valg"><IconDots size={18} /></ActionIcon></Menu.Target>
            <Menu.Dropdown>
              <Menu.Item leftSection={<IconCalendar size={16} />} onClick={() => setEditPlan(true)}>Planlegging og prosjektnr.</Menu.Item>
              {isAdmin && k.report_customer !== undefined && <Menu.Item leftSection={<IconArrowsRightLeft size={16} />} onClick={() => setMoving(true)}>Flytt kontrollen</Menu.Item>}
              {(isAdmin || k.status === 'planlagt') && <>
                <Menu.Divider />
                <Menu.Item color="red" leftSection={<IconTrash size={16} />}
                  onClick={() => setDeleting(true)}>Slett kontrollen</Menu.Item>
              </>}
            </Menu.Dropdown>
          </Menu>
        </>} />
      <ProgressLine counts={counts} total={rs.length} />
      {k.status === 'planlagt' && (
        <Alert mb="md" color="blue" title="Planlagt kontroll">
          Teknikeren ser kontrollen i appen etter «Synkroniser nå», og starter den der.
          {k.comment && <Text size="sm" mt={4}><b>Kommentar:</b> {k.comment}</Text>}
        </Alert>
      )}
      <Tabs value={tab} onChange={(v) => setTab(v ?? 'sjekkliste')} keepMounted={false}>
        <Tabs.List mb="lg">
          <Tabs.Tab value="sjekkliste">Sjekkliste ({rs.length})</Tabs.Tab>
          <Tabs.Tab value="vedlegg">Vedlegg</Tabs.Tab>
          <Tabs.Tab value="malinger">Målinger</Tabs.Tab>
          <Tabs.Tab value="avvik">Avvik ({(deviations.data ?? []).length})</Tabs.Tab>
          <Tabs.Tab value="rapport">Opplysninger til rapporten</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="sjekkliste">
          <Card p={0}>
            <Table.ScrollContainer minWidth={700}>
              <Table>
                <Table.Thead><Table.Tr><Table.Th>Sjekkpunkt</Table.Th><Table.Th w={readOnly ? 90 : 190}>Resultat</Table.Th><Table.Th w={190}>Måling</Table.Th><Table.Th w={readOnly ? undefined : 260}>Kommentar</Table.Th></Table.Tr></Table.Thead>
                <Table.Tbody>
                  {rs.map((r) => {
                    const header = r.section && r.section !== lastSection ? r.section : null;
                    lastSection = r.section;
                    const pics = (photos.data ?? []).filter((p) => p.inspection_result_id === r.id);
                    return [
                      header && <Table.Tr key={`s-${r.id}`}><Table.Td colSpan={4}><Text fw={600} c="blue.7">{header}</Text></Table.Td></Table.Tr>,
                      <Table.Tr key={r.id}>
                        <Table.Td>
                          <Text size="sm">{r.item_text}</Text>
                          {r.regulation_ref && <Text size="xs" c="dimmed">{r.regulation_ref}</Text>}
                          {pics.length > 0 && <div style={{ marginTop: 6 }}><PhotoGrid photos={pics} onMarked={readOnly ? undefined : () => qc.invalidateQueries({ queryKey: ['inspection_photos', id] })} /></div>}
                          {!readOnly && <CreateDeviationButton r={r} installationId={k.installation_id} deviations={deviations.data ?? []} measurements={measurements.data ?? []} />}
                        </Table.Td>
                        <Table.Td><ResultButtons r={r} inspectionId={id} readOnly={readOnly} /></Table.Td>
                        <Table.Td><MeasurementCell r={r} measurements={measurements.data ?? []} /></Table.Td>
                        <Table.Td><CommentCell r={r} inspectionId={id} readOnly={readOnly} /></Table.Td>
                      </Table.Tr>,
                    ];
                  })}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Card>
        </Tabs.Panel>
        <Tabs.Panel value="vedlegg">
          <InspectionForms inspection={k} discipline={k.installations.discipline} />
        </Tabs.Panel>
        <Tabs.Panel value="malinger">
          <MeasurementsCard inspectionId={id} results={rs} />
        </Tabs.Panel>
        <Tabs.Panel value="avvik" keepMounted={false}>
          <DeviationsPage inspection={id} />
        </Tabs.Panel>
        <Tabs.Panel value="rapport">
          <Card>
            <Group justify="space-between" mb="xs">
              <Title order={4}>Opplysninger til rapporten</Title>
              <Button size="xs" disabled={!infoChanged} loading={savingInfo} onClick={saveInfo}>Lagre</Button>
            </Group>
            <Text size="xs" c="dimmed" mb="sm">Oppdragsgiver, kontrollobjekt, kontrollforetak og kontrollør hentes automatisk. Tomme felt vises ikke i rapporten. Anleggsinformasjon kommer som eget vedlegg.</Text>
            <Grid>
              <Grid.Col span={{ base: 12, md: 6 }}>
                <Stack gap="xs">
                  <Textarea label="Formål/hensikt" autosize minRows={2} value={info.purpose ?? ''} onChange={(e) => { const v = e.currentTarget.value; setInfo((s) => ({ ...s, purpose: v })); }} />
                  <Textarea label="Konklusjon" autosize minRows={2} value={info.conclusion ?? ''} onChange={(e) => { const v = e.currentTarget.value; setInfo((s) => ({ ...s, conclusion: v })); }} />
                  <TextInput label="Tilstand" placeholder="F.eks. God / Tilfredsstillende / Ikke tilfredsstillende" value={info.condition ?? ''} onChange={(e) => { const v = e.currentTarget.value; setInfo((s) => ({ ...s, condition: v })); }} />
                </Stack>
              </Grid.Col>
              <Grid.Col span={{ base: 12, md: 6 }}>
                <Stack gap="xs">
                  <TextInput label="Referansenivå forskrift/norm" placeholder="F.eks. NS 3960:2019, TEK17" value={info.regulation_level ?? ''} onChange={(e) => { const v = e.currentTarget.value; setInfo((s) => ({ ...s, regulation_level: v })); }} />
                  <Textarea label="Kommentar" autosize minRows={2} description="Fylles også fra appen (oppsummering ved fullføring)" value={info.summary ?? ''} onChange={(e) => { const v = e.currentTarget.value; setInfo((s) => ({ ...s, summary: v })); }} />
                  <Textarea label="Kontrollerklæring" autosize minRows={2} value={info.declaration ?? ''} onChange={(e) => { const v = e.currentTarget.value; setInfo((s) => ({ ...s, declaration: v })); }} />
                </Stack>
              </Grid.Col>
            </Grid>
          </Card>
        </Tabs.Panel>
      </Tabs>
      {k.deleted_at && <Alert color="red" mb="md">Kontrollen er slettet. Den vises bare fordi et avvik viser til den.</Alert>}
      <DeleteInspectionModal id={id} opened={deleting} onClose={() => setDeleting(false)}
        onDeleted={() => { qc.invalidateQueries({ queryKey: ['inspections'] }); qc.invalidateQueries({ queryKey: ['deviations'] }); nav('/kontroller'); }} />
      <CompleteInspectionModal k={k} opened={completing} onClose={() => setCompleting(false)} onDone={refresh} unanswered={counts.none}
        missingTenant={tenants.data?.length ? (deviations.data ?? []).filter((d) => !d.tenant_id && !d.common_area).length : 0} />
      {moving && <MoveInspectionDialog k={k} installation={k.installations} onClose={() => setMoving(false)} />}
      <FormModal opened={editPlan} onClose={() => setEditPlan(false)} title="Planlegging" fields={planFields}
        initial={{ ...k, planned_month: k.planned_month ? String(k.planned_month) : null, interval_months: k.interval_months ?? null }}
        onSubmit={async (raw) => {
          const v = blanksToNull(raw);
          await updateRow('inspections', id, {
            title: v.title, planned_month: v.planned_month ? Number(v.planned_month) : null, planned_year: v.planned_year,
            planned_date: v.planned_date, performed_by: v.performed_by, responsible_id: v.responsible_id, observer_id: v.observer_id,
            hour_estimate: v.hour_estimate, is_self_check: Boolean(v.is_self_check), comment: v.comment,
            ...hoursPatch(k, v.hours_spent == null ? null : Number(v.hours_spent)),
            // Bare med når satt eller endret, så lagring virker også før migrasjon 17 er kjørt
            ...(v.project_number || k.project_number ? { project_number: v.project_number ? String(v.project_number).trim() : null } : {}),
            ...(v.interval_months || k.interval_months ? { interval_months: v.interval_months ? Math.min(120, Math.max(1, Math.round(Number(v.interval_months)))) : null } : {}),
          });
          qc.invalidateQueries({ queryKey: ['inspection', id] });
          qc.invalidateQueries({ queryKey: ['inspections'] });
        }} />
    </>
  );
}

/** Fremdrift: «5 av 7 besvart» med fargede tall i stedet for en rad med merkelapper. */
function ProgressLine({ counts, total }: { counts: { ok: number; avvik: number; ia: number; ik: number; none: number }; total: number }) {
  if (!total) return null;
  const done = total - counts.none;
  const part = (n: number, label: string, c: string) => (n ? <Text span size="sm" c={c} fw={500}>{n} {label}</Text> : null);
  return (
    <Group gap="lg" mb="xl" wrap="wrap">
      <Progress value={(done / total) * 100} w={180} size="sm" color={counts.none ? 'yellow' : 'green'} />
      <Text size="sm" fw={600}>{done} av {total} besvart</Text>
      <Group gap="md">
        {part(counts.ok, 'OK', 'green.8')}{part(counts.avvik, 'avvik', 'red.7')}{part(counts.ia, 'ikke aktuelt', 'dimmed')}
        {part(counts.ik, 'ikke kontrollert', 'yellow.8')}{part(counts.none, 'ubesvart', 'yellow.8')}
      </Group>
    </Group>
  );
}
