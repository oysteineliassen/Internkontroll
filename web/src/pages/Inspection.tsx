import { Alert, Anchor, Badge, Button, Card, Grid, Group, Stack, Table, Text, TextInput, Textarea, Title } from '@mantine/core';
import { useEffect } from 'react';
import { FormModal, type Field } from '../components/FormModal';
import { useMe } from '../lib/auth';
import { blanksToNull, softDelete } from '../lib/db';
import { INSPECTION_STATUS, MONTHS, inspectionNumber, intervalLabel, plannedLabel } from '../lib/labels';
import { confirmDelete, notifyOk, Loading } from '../components/Ui';
import { useNavigate } from 'react-router-dom';
import { IconFileTypePdf } from '@tabler/icons-react';
import { useState } from 'react';
import { downloadInspectionReport } from '../lib/report/generate';
import { InspectionForms } from '../components/Forms';
import { MeasurementsCard } from '../components/Measurements';
import { CommentCell, CreateDeviationButton, MeasurementCell, ResultButtons } from '../components/ResultEditor';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { PageHeader, PhotoGrid, StatusBadge, notifyError } from '../components/Ui';
import { updateRow } from '../lib/db';
import { devNumber, fmtDateTime } from '../lib/labels';
import { PLACE_SELECT, placeLabel, profileName, q, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Attachment, Deviation, Inspection, InspectionForm, InspectionResult, InstallationWithPlace } from '../lib/types';
import { parseCapacityAh } from '../lib/multiValue';

export function InspectionPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const profiles = useProfiles();
  const [making, setMaking] = useState(false);
  const [editPlan, setEditPlan] = useState(false);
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
  const deviations = useQuery({
    queryKey: ['deviations', 'inspection', id],
    queryFn: () => q<Deviation[]>(supabase.from('deviations').select('*').eq('inspection_id', id).is('deleted_at', null)),
  });
  // Samme spørring som vedleggskortet (delt cache)
  const forms = useQuery({
    queryKey: ['inspection_forms', id],
    queryFn: () => q<InspectionForm[]>(supabase.from('inspection_forms').select('*').eq('inspection_id', id).is('deleted_at', null).order('sort_order').order('created_at')),
  });
  const photos = useQuery({
    queryKey: ['inspection_photos', id],
    enabled: results.isSuccess,
    queryFn: async () => {
      const ids = (results.data ?? []).map((r) => r.id);
      return ids.length ? q<Attachment[]>(supabase.from('attachments').select('*').in('inspection_result_id', ids).is('deleted_at', null)) : [];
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
  const capacity = (forms.data ?? []).map((f) => (f.kind === 'fields' ? parseCapacityAh(f.data?.values?.batterikapasitet ?? null) : null)).find((x) => x != null) ?? null;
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
    { key: 'case_number', label: 'Saksnr.', type: 'text', placeholder: 'Vårt saksnr./ordrenr.', description: 'Brukes i emnet når rapporten sendes på e-post, og kan søkes på' },
    { key: 'planned_month', label: 'Kontrollmåned', type: 'select', options: MONTHS.map((m, i) => ({ value: String(i + 1), label: m })) },
    { key: 'planned_year', label: 'Kontrollår', type: 'number', min: 2000 },
    { key: 'planned_date', label: 'Kontrolldato', type: 'date' },
    { key: 'interval_months', label: 'Intervall (måneder)', type: 'number', min: 1, description: 'F.eks. 12 = hvert år. Tom = ingen gjentakelse. Neste kontroll planlegges når denne fullføres.' },
    { key: 'performed_by', label: 'Utføres av', type: 'select', options: staff, clearable: true, searchable: true },
    { key: 'responsible_id', label: 'Ansvarlig', type: 'select', options: staff, clearable: true, searchable: true },
    { key: 'observer_id', label: 'Observatør', type: 'select', options: staff, clearable: true, searchable: true },
    { key: 'hour_estimate', label: 'Timeestimat', type: 'number', decimal: true, min: 0 },
    { key: 'is_self_check', label: 'Egenkontroll', type: 'checkbox' },
    { key: 'comment', label: 'Kommentar (til tekniker)', type: 'textarea' },
  ];

  async function toggleStatus() {
    try {
      await updateRow('inspections', id, k!.status === 'fullfort'
        ? { status: 'utkast', completed_at: null }
        : { status: 'fullfort', completed_at: new Date().toISOString(), started_at: k!.started_at ?? new Date().toISOString() });
      qc.invalidateQueries({ queryKey: ['inspection', id] });
      qc.invalidateQueries({ queryKey: ['inspections'] });
    } catch (e) { notifyError(e); }
  }

  return (
    <>
      <PageHeader title={`${k.title ?? 'Kontroll'} ${inspectionNumber(k)}`}
        crumbs={[{ label: 'Kunder', to: '/kunder' }, { label: placeLabel(k.installations), to: `/anlegg/${k.installation_id}` }]}
        subtitle={(k.status === 'planlagt'
          ? `Planlagt ${plannedLabel(k)} · utføres av ${profileName(profiles.data, k.performed_by)}`
          : `Utført av ${profileName(profiles.data, k.performed_by)} · startet ${fmtDateTime(k.started_at)}${k.completed_at ? ` · fullført ${fmtDateTime(k.completed_at)}` : ''}`) + (k.interval_months ? ` · gjentas ${intervalLabel(k.interval_months)}` : '') + (k.case_number ? ` · saksnr. ${k.case_number}` : '')}
        actions={<>
          <Badge color={INSPECTION_STATUS[k.status]?.color}>{INSPECTION_STATUS[k.status]?.label}</Badge>
          <Button variant="default" size="xs" onClick={() => setEditPlan(true)}>Planlegging</Button>
          {k.status === 'planlagt' && <Button size="xs" onClick={async () => {
            try {
              await updateRow('inspections', id, { status: 'utkast', started_at: new Date().toISOString() });
              qc.invalidateQueries({ queryKey: ['inspection', id] }); qc.invalidateQueries({ queryKey: ['inspections'] });
              notifyOk('Kontrollen er startet – sjekkpunktene kan fylles ut');
            } catch (e) { notifyError(e); }
          }}>Start kontroll</Button>}
          {k.status !== 'planlagt' && <Button variant="default" size="xs" onClick={toggleStatus}>{k.status === 'fullfort' ? 'Gjenåpne' : 'Marker fullført'}</Button>}
          {(isAdmin || k.status === 'planlagt') && <Button variant="subtle" color="red" size="xs"
            onClick={() => confirmDelete('kontrollen', async () => { await softDelete('inspections', id); qc.invalidateQueries({ queryKey: ['inspections'] }); nav('/kontroller'); })}>Slett</Button>}
          <Button size="xs" leftSection={<IconFileTypePdf size={14} />} loading={making}
            onClick={async () => { setMaking(true); try { await downloadInspectionReport(id); } catch (e) { notifyError(e); } finally { setMaking(false); } }}>
            Last ned rapport (PDF)
          </Button>
        </>} />
      <Group mb="md">
        <Badge color="green" variant="light">OK: {counts.ok}</Badge>
        <Badge color="red" variant="light">Avvik: {counts.avvik}</Badge>
        <Badge color="gray" variant="light">IA: {counts.ia}</Badge>
        {counts.ik > 0 && <Badge color="yellow" variant="light">Ikke kontrollert: {counts.ik}</Badge>}
        {counts.none > 0 && <Badge color="yellow" variant="light">Ubesvart: {counts.none}</Badge>}
      </Group>
      {k.status === 'planlagt' && (
        <Alert mb="md" color="blue" title="Planlagt kontroll">
          Teknikeren ser kontrollen i appen etter «Synkroniser nå», og starter den der.
          {k.comment && <Text size="sm" mt={4}><b>Kommentar:</b> {k.comment}</Text>}
        </Alert>
      )}
      <Card withBorder mb="md">
        <Group justify="space-between" mb="xs">
          <Title order={4}>Opplysninger til rapporten</Title>
          <Button size="xs" disabled={!infoChanged} loading={savingInfo} onClick={saveInfo}>Lagre</Button>
        </Group>
        <Text size="xs" c="dimmed" mb="sm">Oppdragsgiver, kontrollobjekt, kontrollforetak og kontrollør hentes automatisk. Tomme felt vises ikke i rapporten. Anleggsinformasjon kommer som eget vedlegg.</Text>
        <Grid>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Stack gap="xs">
              <Textarea label="Formål/hensikt" autosize minRows={2} value={info.purpose ?? ''} onChange={(e) => setInfo((s) => ({ ...s, purpose: e.currentTarget.value }))} />
              <Textarea label="Konklusjon" autosize minRows={2} value={info.conclusion ?? ''} onChange={(e) => setInfo((s) => ({ ...s, conclusion: e.currentTarget.value }))} />
              <TextInput label="Tilstand" placeholder="F.eks. God / Tilfredsstillende / Ikke tilfredsstillende" value={info.condition ?? ''} onChange={(e) => setInfo((s) => ({ ...s, condition: e.currentTarget.value }))} />
            </Stack>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Stack gap="xs">
              <TextInput label="Referansenivå forskrift/norm" placeholder="F.eks. NS 3960:2019, TEK17" value={info.regulation_level ?? ''} onChange={(e) => setInfo((s) => ({ ...s, regulation_level: e.currentTarget.value }))} />
              <Textarea label="Kommentar" autosize minRows={2} description="Fylles også fra appen (oppsummering ved fullføring)" value={info.summary ?? ''} onChange={(e) => setInfo((s) => ({ ...s, summary: e.currentTarget.value }))} />
              <Textarea label="Kontrollerklæring" autosize minRows={2} value={info.declaration ?? ''} onChange={(e) => setInfo((s) => ({ ...s, declaration: e.currentTarget.value }))} />
            </Stack>
          </Grid.Col>
        </Grid>
      </Card>
      <InspectionForms inspection={k} discipline={k.installations.discipline} />
      <Card withBorder p={0} mb="md">
        <Table.ScrollContainer minWidth={700}>
          <Table>
            <Table.Thead><Table.Tr><Table.Th>Sjekkpunkt</Table.Th><Table.Th w={readOnly ? 90 : 190}>Resultat</Table.Th><Table.Th w={150}>Måling</Table.Th><Table.Th w={readOnly ? undefined : 260}>Kommentar</Table.Th></Table.Tr></Table.Thead>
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
                      {pics.length > 0 && <div style={{ marginTop: 6 }}><PhotoGrid photos={pics} /></div>}
                      {!readOnly && <CreateDeviationButton r={r} installationId={k.installation_id} deviations={deviations.data ?? []} />}
                    </Table.Td>
                    <Table.Td><ResultButtons r={r} inspectionId={id} readOnly={readOnly} /></Table.Td>
                    <Table.Td><MeasurementCell r={r} inspectionId={id} readOnly={readOnly} capacity={capacity} /></Table.Td>
                    <Table.Td><CommentCell r={r} inspectionId={id} readOnly={readOnly} /></Table.Td>
                  </Table.Tr>,
                ];
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
      <MeasurementsCard inspectionId={id} results={rs} />
      <FormModal opened={editPlan} onClose={() => setEditPlan(false)} title="Planlegging" fields={planFields}
        initial={{ ...k, planned_month: k.planned_month ? String(k.planned_month) : null, interval_months: k.interval_months ?? null }}
        onSubmit={async (raw) => {
          const v = blanksToNull(raw);
          await updateRow('inspections', id, {
            title: v.title, planned_month: v.planned_month ? Number(v.planned_month) : null, planned_year: v.planned_year,
            planned_date: v.planned_date, performed_by: v.performed_by, responsible_id: v.responsible_id, observer_id: v.observer_id,
            hour_estimate: v.hour_estimate, is_self_check: Boolean(v.is_self_check), comment: v.comment,
            // Bare med når satt eller endret, så lagring virker også før migrasjon 17 er kjørt
            ...(v.case_number || k.case_number ? { case_number: v.case_number ? String(v.case_number).trim() : null } : {}),
            ...(v.interval_months || k.interval_months ? { interval_months: v.interval_months ? Math.min(120, Math.max(1, Math.round(Number(v.interval_months)))) : null } : {}),
          });
          qc.invalidateQueries({ queryKey: ['inspection', id] });
          qc.invalidateQueries({ queryKey: ['inspections'] });
        }} />
      <Card withBorder>
        <Title order={4} mb="xs">Avvik fra kontrollen</Title>
        <Stack gap={4}>
          {(deviations.data ?? []).map((d) => (
            <Group key={d.id} gap="xs">
              <Anchor component={Link} to={`/avvik/${d.id}`}>{devNumber(d)} {d.title}</Anchor> <StatusBadge status={d.status} />
            </Group>
          ))}
          {(deviations.data ?? []).length === 0 && <Text c="dimmed" size="sm">Ingen avvik</Text>}
        </Stack>
      </Card>
    </>
  );
}
