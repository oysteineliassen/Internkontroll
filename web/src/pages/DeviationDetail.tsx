import {
  Alert, Anchor, Box, Button, Card, Image, FileButton, Grid, Group, Modal, NumberInput, Select, Stack, Text, TextInput, Textarea, Timeline, Title,
} from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { IconArrowsRightLeft, IconCamera, IconDeviceFloppy, IconPencil, IconTool } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MoveDeviationWeb } from '../components/MoveDeviationWeb';
import { DeviationTextField } from '../components/DeviationTextField';
import { DropFiles } from '../components/DropFiles';
import { MoreMenu, PageHeader, PhotoGrid, WebMarkup, SeverityBadge, StatusBadge, confirmDelete, notifyError, notifyOk, Loading } from '../components/Ui';
import { useMe } from '../lib/auth';
import { blanksToNull, insertRow, softDelete, statusPatch, updateRow } from '../lib/db';
import { STATUSES, choiceGroups, choiceOf, choicePatch, devNumber, fmtDateTime, isOverdue, statusLabel, type GradeChoice } from '../lib/labels';
import { uploadPhoto, useSignedUrls } from '../lib/photos';
import { profileName, q, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Attachment, Deviation, DeviationAction, DeviationStatus, DeviationWithPlace, InspectionForm } from '../lib/types';
import { displayValue, fieldsOf } from '../lib/forms';
import { DEVIATION_SELECT } from './Deviations';
import { useOrders } from './Orders';
import { orderNumber } from '../lib/labels';
import { TenantSelect } from '../components/TenantSelect';
import { useTenants } from '../components/BuildingTenants';
import { isStillOpen } from '../lib/previousDeviations';
import { deviationTenantText, tenantFields, tenantValue } from '../lib/tenants';

/** «Registrert hos Gammel AS» når leietakeren har byttet navn siden avviket ble registrert. */
function TenantHint({ d }: { d: Deviation }) {
  const tenants = useTenants(null);
  const txt = deviationTenantText(d, tenants.data);
  return txt?.includes('registrert hos') ? <Text size="xs" c="dimmed" mt={-6}>{txt}</Text> : null;
}

type Form = Pick<Deviation, 'title' | 'description' | 'action_text' | 'location' | 'kind' | 'severity' | 'cost_estimate' |
  'responsible_profile_id' | 'responsible_text' | 'due_date' | 'grade_code'> & { tenant?: string | null };

const toForm = (d: Deviation): Form => ({
  title: d.title, description: d.description, action_text: d.action_text, location: d.location, kind: d.kind ?? 'avvik', severity: d.severity,
  cost_estimate: d.cost_estimate, responsible_profile_id: d.responsible_profile_id, responsible_text: d.responsible_text, due_date: d.due_date,
  // Bare med når kolonnen finnes (migrasjon 22), så lagring virker før den er kjørt
  ...(d.grade_code !== undefined ? { grade_code: d.grade_code } : {}),
  // Leietaker/fellesareal (migrasjon 44)
  ...(d.common_area !== undefined ? { tenant: tenantValue(d) } : {}),
});

export function DeviationDetailPage() {
  const { id = '' } = useParams();
  return <DeviationDetail id={id} />;
}

/** Stort bilde øverst, så det er lett å se hva avviket gjelder. */
function BigPhoto({ photo, onMarked }: { photo: Attachment | undefined; onMarked?: () => void }) {
  const urls = useSignedUrls(photo ? [photo] : undefined);
  const url = photo ? urls.data?.[photo.storage_path] : undefined;
  const [marking, setMarking] = useState(false);
  if (!photo) return null;
  return (
    <Box mb="sm" pos="relative" style={{ background: '#1d1f2b', borderRadius: 10, overflow: 'hidden', display: 'flex', justifyContent: 'center' }}>
      {onMarked && url && (
        <Button pos="absolute" right={8} bottom={8} size="xs" color="dark" leftSection={<IconPencil size={14} />} style={{ zIndex: 1, opacity: 0.92 }}
          onClick={() => setMarking(true)}>{photo.original_path ? 'Endre markering' : 'Marker'}</Button>
      )}
      {marking && <WebMarkup a={photo} onClose={() => setMarking(false)} onSaved={() => { setMarking(false); onMarked?.(); }} />}
      {url
        ? <a href={url} target="_blank" rel="noreferrer" title="Åpne bildet i full størrelse"><Image src={url} mah="34vh" fit="contain" alt="Bilde av avviket" /></a>
        : <Box h={300} />}
    </Box>
  );
}

/** Avviket i detalj – som egen side eller i popup over avvikslisten ([onClose]). */
export function DeviationDetail({ id, onClose }: { id: string; onClose?: () => void }) {
  const { orgId, userId, isAdmin, isForvalter } = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const profiles = useProfiles();

  const dev = useQuery({
    queryKey: ['deviation', id],
    queryFn: () => q<DeviationWithPlace>(supabase.from('deviations').select(DEVIATION_SELECT).eq('id', id).single()),
  });
  const actions = useQuery({
    queryKey: ['deviation_actions', id],
    queryFn: () => q<DeviationAction[]>(supabase.from('deviation_actions').select('*').eq('deviation_id', id).is('deleted_at', null).order('performed_at', { ascending: false })),
  });
  const photos = useQuery({
    queryKey: ['deviation_photos', id],
    queryFn: async () => {
      const before = await q<Attachment[]>(supabase.from('attachments').select('*').eq('deviation_id', id).is('deleted_at', null).order('created_at'));
      const actionIds = (actions.data ?? []).map((a) => a.id);
      const after = actionIds.length
        ? await q<Attachment[]>(supabase.from('attachments').select('*').in('deviation_action_id', actionIds).is('deleted_at', null).order('created_at'))
        : [];
      return { before, after };
    },
    enabled: actions.isSuccess,
  });

  const sourceForm = useQuery({
    queryKey: ['inspection_form', dev.data?.form_id],
    enabled: !!dev.data?.form_id,
    queryFn: () => q<InspectionForm>(supabase.from('inspection_forms').select('*').eq('id', dev.data!.form_id!).single()),
  });
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionOpen, setActionOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [moving, setMoving] = useState(false);

  useEffect(() => { if (dev.data) setForm(toForm(dev.data)); }, [dev.data]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['deviation', id] });
    qc.invalidateQueries({ queryKey: ['deviation_actions', id] });
    qc.invalidateQueries({ queryKey: ['deviation_photos', id] });
    qc.invalidateQueries({ queryKey: ['deviations'] });
  };
  const uploadPhotos = async (files: File[]) => {
    try {
      for (const f of files) await uploadPhoto(orgId, { table: 'deviations', id }, f);
      notifyOk(`${files.length} bilde(r) lastet opp`);
      refresh();
    } catch (e) { notifyError(e); }
  };

  if (dev.isLoading || !form) return <Loading what="avviket" />;
  if (dev.error || !dev.data) return <Text c="red">Fant ikke avviket</Text>;
  const d = dev.data;
  const inst = d.installations;
  const changed = JSON.stringify(form) !== JSON.stringify(toForm(d));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  async function save() {
    if (!form!.title?.trim()) { notifyError('Første linje i avviket må fylles ut'); return; }
    setSaving(true);
    try {
      const { tenant, ...rest } = form!;
      await updateRow('deviations', id, blanksToNull({ ...rest, ...('tenant' in form! ? tenantFields(tenant ?? null) : {}) }));
      notifyOk('Avviket er lagret');
      refresh();
    } catch (e) { notifyError(e); } finally { setSaving(false); }
  }

  // Forvalter (kunde) kan ikke flytte avvik
  const canMove = ['admin', 'tekniker'].includes(profiles.data?.find((p) => p.id === userId)?.role ?? '');
  const staff = (profiles.data ?? []).filter((p) => p.role !== 'forvalter' && p.active).map((p) => ({ value: p.id, label: p.full_name || p.email || p.id }));

  return (
    <>
      <PageHeader
        title={`Avvik ${devNumber(d)} – ${d.title}`}
        crumbs={[
          { label: 'Avvik', to: '/avvik' },
          ...(inst?.buildings?.customers ? [{ label: inst.buildings.customers.name, to: `/kunder/${inst.buildings.customers.id}` }] : []),
          ...(inst?.buildings ? [{ label: inst.buildings.name, to: `/bygg/${inst.buildings.id}` }] : []),
          ...(inst ? [{ label: inst.name, to: `/anlegg/${inst.id}` }] : []),
        ]}
        actions={<>
          <StatusBadge status={d.status} /> <SeverityBadge d={d} />
          {d.work_order_id && <OrderLink id={d.work_order_id} />}
          <MoreMenu items={[canMove && { label: 'Flytt avviket', icon: <IconArrowsRightLeft size={16} />, onClick: () => { if (changed) notifyError('Lagre endringene i avviket før du flytter det'); else setMoving(true); } }, isAdmin && { label: 'Slett avviket', danger: true, onClick: () => confirmDelete('avviket', async () => { await softDelete('deviations', id); qc.invalidateQueries({ queryKey: ['deviations'] }); if (onClose) onClose(); else nav('/avvik'); }) }]} />
        </>}
      />
      {moving && <MoveDeviationWeb d={d} onClose={() => setMoving(false)} onMoved={refresh} />}
      {isOverdue(d) && <Alert color="red" mb="md">Fristen ({dayjs(d.due_date).format('DD.MM.YYYY')}) er passert.</Alert>}
      <Grid gutter="xl">
        <Grid.Col span={{ base: 12, md: 7 }}>
          <Card withBorder>
            {/* Forvalter leser avviket, men endrer det ikke (databasen avviser det også) */}
            <fieldset disabled={isForvalter} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <Stack gap="sm">
              <DeviationTextField title={form.title} description={form.description} onChange={(v) => { set('title', v.title); set('description', v.description ?? ''); }} />
              <Textarea label="Foreslått tiltak" autosize minRows={2} value={form.action_text ?? ''} onChange={(e) => set('action_text', e.currentTarget.value)} />
              <Group grow align="flex-start">
                <TextInput label="Lokasjon" value={form.location ?? ''} onChange={(e) => set('location', e.currentTarget.value)} />
                {'tenant' in form && <TenantSelect buildingId={inst?.buildings?.id} value={form.tenant ?? null} onChange={(v) => set('tenant', v)} />}
              </Group>
              {d.tenant_id && <TenantHint d={d} />}
              <Group grow>
                <Select label="Kategori / grad" data={choiceGroups(d.installations?.discipline)} value={choiceOf(form)} allowDeselect={false} searchable
                  onChange={(v) => { const p = choicePatch((v ?? 'annet') as GradeChoice, form); setForm((f) => (f ? { ...f, ...p } : f)); }} />
                <NumberInput label="Kostnadsestimat (kr)" thousandSeparator=" " decimalSeparator="," min={0}
                  value={form.cost_estimate ?? ''} onChange={(v) => set('cost_estimate', v === '' ? null : Number(v))} />
              </Group>
              <Group grow>
                <Select label="Ansvarlig (bruker)" data={staff} clearable searchable value={form.responsible_profile_id}
                  onChange={(v) => set('responsible_profile_id', v)} />
                <TextInput label="Ansvarlig (fritekst)" placeholder="F.eks. kundens driftsleder" value={form.responsible_text ?? ''}
                  onChange={(e) => set('responsible_text', e.currentTarget.value)} />
              </Group>
              <DateInput label="Frist" valueFormat="DD.MM.YYYY" clearable value={form.due_date ? dayjs(form.due_date).toDate() : null}
                onChange={(v) => set('due_date', v ? dayjs(v).format('YYYY-MM-DD') : null)} />
              <Group justify="space-between">
                <Text size="xs" c="dimmed">Opprettet {fmtDateTime(d.created_at)} · sist endret {fmtDateTime(d.updated_at)}</Text>
                {!isForvalter && <Button leftSection={<IconDeviceFloppy size={16} />} disabled={!changed} loading={saving} onClick={save}>Lagre</Button>}
              </Group>
            </Stack>
            </fieldset>
          </Card>

        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 5 }}>
          <Card withBorder>
            <Title order={4} mb="sm">Status og utbedring</Title>
            <Group gap="xs" mb="md">
              <Group gap="xs">
                {d.status === 'apen' && <Button size="sm" color="green" onClick={() => { setClosing(true); setActionOpen(true); }}>Lukk avvik</Button>}
                <Button size="sm" variant="default" leftSection={<IconTool size={16} />} onClick={() => { setClosing(false); setActionOpen(true); }}>Registrer utbedring</Button>
              </Group>
            </Group>
            <Text size="sm">Status: <StatusBadge status={d.status} /></Text>
            {d.closed_at && <Text size="sm" c="dimmed">Lukket {fmtDateTime(d.closed_at)} av {profileName(profiles.data, d.closed_by)}</Text>}
            {d.inspection_id && (
              <Text size="sm" mt="xs">Fra kontroll: <Anchor component={Link} to={`/kontroller/${d.inspection_id}`}>åpne kontrollen</Anchor></Text>
            )}
            {sourceForm.data && (() => {
              const row = sourceForm.data.data.rows?.find((r) => r.id === d.form_row_id);
              const cols = fieldsOf(sourceForm.data.kind, sourceForm.data.definition);
              return (
                <Text size="sm" mt="xs">
                  Fra vedlegg <b>{sourceForm.data.title}</b>{row ? `: ${cols.map((c) => [c.label, displayValue(c, row.values[c.key])]).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(' · ')}` : ' (raden er slettet)'}
                </Text>
              );
            })()}
            <Title order={5} mt="md" mb="xs">Historikk</Title>
            {(actions.data ?? []).length === 0 ? <Text c="dimmed" size="sm">Ingen registrerte utbedringer</Text> : (
              <Timeline bulletSize={14} lineWidth={2}>
                {actions.data!.map((a) => (
                  <Timeline.Item key={a.id} title={isStillOpen(a) ? 'Fortsatt åpent' : a.new_status ? `Status → ${statusLabel(a.new_status)}` : 'Utbedring/merknad'}>
                    <Text size="xs" c="dimmed">{fmtDateTime(a.performed_at)} · {profileName(profiles.data, a.performed_by)}</Text>
                    {a.comment && <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>{a.comment}</Text>}
                    {(photos.data?.after ?? []).some((p) => p.deviation_action_id === a.id) && (
                      <div style={{ marginTop: 6 }}>
                        <PhotoGrid photos={photos.data!.after.filter((p) => p.deviation_action_id === a.id)} />
                      </div>
                    )}
                  </Timeline.Item>
                ))}
              </Timeline>
            )}
          </Card>
          <DropFiles accept="image/*" label="Slipp bildene her" onFiles={(f) => { if (!isForvalter) void uploadPhotos(f); }} style={{ marginTop: 'var(--mantine-spacing-lg)' }}>
          <Card withBorder>
            <Group justify="space-between" mb="xs">
              <Title order={4}>Bilder</Title>
              {!isForvalter && <FileButton multiple accept="image/*" onChange={uploadPhotos}>
                {(props) => <Button {...props} variant="default" size="xs" leftSection={<IconCamera size={14} />}>Last opp</Button>}
              </FileButton>}
            </Group>
            <BigPhoto photo={photos.data?.before[0]} onMarked={isForvalter ? undefined : refresh} />
            {(photos.data?.before.length ?? 0) > 1 && <PhotoGrid photos={photos.data?.before.slice(1)} onMarked={isForvalter ? undefined : refresh} />}
            {(photos.data?.before.length ?? 0) === 0 && <Text c="dimmed" size="sm">Ingen bilder</Text>}
          </Card>
          </DropFiles>
        </Grid.Col>
      </Grid>

      <ActionModal opened={actionOpen} onClose={() => setActionOpen(false)} current={d.status} preset={closing ? 'utbedret' : undefined}
        onSubmit={async (comment, newStatus, files) => {
          const action = await insertRow<DeviationAction>('deviation_actions', orgId, {
            deviation_id: id, performed_by: userId, performed_at: new Date().toISOString(),
            comment: comment.trim() || null, new_status: newStatus !== d.status ? newStatus : null,
          });
          if (newStatus !== d.status) await updateRow('deviations', id, statusPatch(d, newStatus, userId));
          for (const f of files) await uploadPhoto(orgId, { table: 'deviation_actions', id: action.id }, f);
          notifyOk('Utbedring registrert');
          refresh();
        }} />
    </>
  );
}

function ActionModal({ opened, onClose, current, preset, onSubmit }: {
  opened: boolean; onClose: () => void; current: DeviationStatus; preset?: DeviationStatus;
  onSubmit: (comment: string, status: DeviationStatus, files: File[]) => Promise<void>;
}) {
  const [comment, setComment] = useState('');
  const [status, setStatus] = useState<DeviationStatus>(current);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (opened) { setComment(''); setStatus(preset ?? current); setFiles([]); } }, [opened, current, preset]);
  return (
    <Modal opened={opened} onClose={onClose} title={preset === 'utbedret' ? 'Lukk avvik' : 'Registrer utbedring'}>
      <Stack>
        <Textarea label="Hva er gjort?" autosize minRows={3} value={comment} onChange={(e) => setComment(e.currentTarget.value)} />
        <Select label="Ny status" data={STATUSES} value={status} allowDeselect={false} onChange={(v) => setStatus((v as DeviationStatus) ?? current)} />
        {status !== 'apen' && current === 'apen' && <Text size="sm" c="dimmed">Avviket lukkes når du lagrer. Kommentaren er valgfri, men gjør historikken tydeligere.</Text>}
        <Group>
          <FileButton multiple accept="image/*" onChange={setFiles}>
            {(props) => <Button {...props} variant="light" leftSection={<IconCamera size={16} />}>Velg bilder (etter)</Button>}
          </FileButton>
          <Text size="sm" c="dimmed">{files.length} valgt</Text>
        </Group>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button loading={busy} disabled={!comment.trim() && status === current && files.length === 0}
            onClick={async () => {
              setBusy(true);
              try { await onSubmit(comment, status, files); onClose(); } catch (e) { notifyError(e); } finally { setBusy(false); }
            }}>Lagre</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function OrderLink({ id }: { id: string }) {
  const orders = useOrders();
  const o = orders.data?.find((x) => x.id === id);
  return o ? <Button component={Link} to={`/ordre/${id}`} size="xs" variant="light" color="grape">Ordre {orderNumber(o)}</Button> : null;
}
