import { ActionIcon, Alert, Box, Button, Group, Modal, NumberInput, Select, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { IconArrowsRightLeft, IconCamera, IconLock, IconMapPin, IconPencil, IconTrash, IconX } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { choiceGroups, choiceOf, choicePatch, fmtDateTime, type GradeChoice, STATUSES, statusLabel } from '../lib/labels';
import type { Deviation, DeviationAction, DeviationStatus, Profile } from '../lib/types';
import { addPhoto, deleteDeviation, deletePhoto, type DraftPhoto, isLocked, type Local, registerAction, rememberTenant, saveDeviation } from '../offline/repo';
import { changedFields, deleteActionDraft, loadActionDraft, loadFieldDraft, saveActionPhotos, saveActionText, saveFieldDraft } from '../offline/drafts';
import { useActionDraft, usePhotos, usePlace, useRow, useRows, useTable } from './data';
import { C, DarkHeader, DraftNotice, Empty, PhotoStrip, Screen, useDraftPhotos, useFilePicker } from './ui';
import { isStillOpen } from '../lib/previousDeviations';
import { MoveDeviation } from './MoveDeviation';
import { PlanMarkFlow } from './PlanPicker';
import { DeviationTextField } from '../components/DeviationTextField';
import { notifyError, notifyOk } from './util';
import { TenantPicker, useBuildingTenants } from './Tenants';
import { deviationTenantText, tenantFields, tenantValue } from '../lib/tenants';

function TenantHistoryHint({ d, buildingId }: { d: Deviation; buildingId: string | null | undefined }) {
  const tenants = useBuildingTenants(buildingId);
  const txt = deviationTenantText(d, tenants);
  return txt?.includes('registrert hos') ? <Text size="xs" c="dimmed" mt={-6}>{txt}</Text> : null;
}

/** Avvik: felt kan endres til første synk (deretter bare på web); utbedring/status kan alltid registreres. */
export function DeviationPage({ userId }: { userId: string }) {
  const { id = '' } = useParams();
  // ?kamera=1 (nytt avvik fra menyen): kameraet åpnes med en gang. Fjernes fra adressen så det ikke skjer igjen ved «tilbake».
  const [params, setParams] = useSearchParams();
  const [autoCamera] = useState(() => params.get('kamera') === '1');
  useEffect(() => { if (params.has('kamera')) setParams({}, { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const nav = useNavigate();
  const stored = useRow<Local<Deviation>>('deviations', id);
  const place = usePlace(stored?.installation_id);
  const actions = useRows<Local<DeviationAction>>('deviation_actions', 'deviation_id', id, (a, b) => b.performed_at.localeCompare(a.performed_at)) ?? [];
  const before = usePhotos('deviation_id', id) ?? [];
  const profiles = useTable<Profile>('profiles') ?? [];
  const me = profiles.find((p) => p.id === userId);
  const utbedrer = me?.role === 'utbedrer';
  const [draft, setDraft] = useState<Local<Deviation> | null>(null);
  const [acting, setActing] = useState<DeviationStatus | null>(null);
  // Fortsett på en påbegynt utbedring: statusen hentes fra utkastet, ellers gjelder knappen man trykket på
  const [resume, setResume] = useState(false);
  const actionDraft = useActionDraft(id);
  const [marking, setMarking] = useState(false);
  const [moving, setMoving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Ulagrede endringer ligger på telefonen, så de ikke går tapt om appen lukkes eller man går tilbake
  const [restored, setRestored] = useState(false);
  const base = useRef<Local<Deviation> | null>(null);
  useEffect(() => {
    if (!stored) return;
    if (draft?.id === stored.id) {
      // Raden er endret av synk eller lagring: behold bare det brukeren selv har endret, oppå den nye versjonen
      const from = base.current ?? stored;
      base.current = stored;
      setDraft((d) => (d ? { ...stored, ...changedFields(from, d) } : d));
      return;
    }
    let off = false;
    loadFieldDraft(stored.id).catch(() => null).then((p) => {
      if (off) return;
      const patch = p ? changedFields(stored, { ...stored, ...p }) : {};
      base.current = stored; setDraft({ ...stored, ...patch }); setRestored(Object.keys(patch).length > 0);
    });
    return () => { off = true; };
  }, [stored]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!stored || !draft || draft.id !== stored.id || base.current !== stored || utbedrer) return;
    const patch = changedFields(stored, draft);
    saveFieldDraft(stored.id, patch).catch(notifyError);
    if (Object.keys(patch).length === 0) setRestored(false);
  }, [draft, stored]); // eslint-disable-line react-hooks/exhaustive-deps

  if (stored === undefined) return null;
  if (stored && !draft) return null;
  if (stored === null || !draft) return <Screen top={<DarkHeader title="Avvik" onBack={() => nav(-1)} />}><Empty>Fant ikke avviket</Empty></Screen>;
  // Avvik kan endres også etter synk; utbedrer kan bare registrere utbedring
  const locked = utbedrer;
  const d = locked ? stored : draft;
  const set = (patch: Partial<Deviation>) => setDraft({ ...draft, ...patch });
  const staff = profiles.filter((p) => p.active && p.role !== 'forvalter').map((p) => ({ value: p.id, label: p.full_name || p.email || p.id }));
  const changed = JSON.stringify(draft) !== JSON.stringify(stored);
  /** Lagre og tilbake dit man kom fra (nødlyslisten, sjekkpunktet, kontrollen …). */
  const saveAndBack = async () => {
    try {
      if (changed) { await saveDeviation(draft); await saveFieldDraft(stored.id, {}); }
      notifyOk(`${kindName} lagret`);
      if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) nav(-1);
      else nav(stored.inspection_id ? `/m/kontroll/${stored.inspection_id}` : '/m', { replace: true });
    } catch (e) { notifyError(e); }
  };
  const kindName = d.kind === 'anbefaling' ? 'Anbefaling' : d.kind === 'observasjon' ? 'Observasjon' : 'Avvik';

  return (
    <Screen top={<DarkHeader title={`${kindName} ${d.number != null ? `#${d.number}` : '(ny)'}`} onBack={() => nav(-1)}
      right={!locked ? <Button variant="transparent" c="white" onClick={() => void saveAndBack()}>Lagre</Button> : undefined} />}>
      <Stack p={12} gap="sm">
        {actionDraft && acting == null && (
          <Group p={12} justify="space-between" wrap="nowrap" style={{ borderRadius: 10, background: '#FFF6E5', border: '1px solid #F0C36D' }}>
            <Text size="sm" fw={600} c="#5a3d00">Utbedring påbegynt, ikke lagret</Text>
            <Button size="xs" color="dark" style={{ flex: 'none' }} onClick={() => { setResume(true); setActing(stored.status); }}>Fortsett</Button>
          </Group>
        )}
        <Box p={12} bg="white" style={{ borderRadius: 12 }}>
          <Text fw={600}>Status: {statusLabel(stored.status)}</Text>
          {stored.closed_at && <Text size="sm">Lukket {fmtDateTime(stored.closed_at)}</Text>}
          <Text size="xs" c="dimmed">{[place?.customer?.name, place?.building?.name, place?.installation?.name].filter(Boolean).join(' › ')}</Text>
          {locked
            ? <Group gap={4} mt={4}><IconLock size={14} /><Text size="xs">Du kan registrere utbedring og endre status.</Text></Group>
            : <Text size="xs" c="dimmed" mt={4}>{isLocked(stored) ? 'Sendt til serveren – endringer sendes automatisk.' : 'Ikke sendt ennå – sendes automatisk når du har nett.'}</Text>}
          <Group mt="sm" gap="xs" grow>
            <Button color="dark" onClick={() => { setResume(false); setActing(stored.status); }}>Registrer utbedring</Button>
            {stored.status === 'apen' && <Button color="green" onClick={() => { setResume(false); setActing('utbedret'); }}>Lukk avvik</Button>}
          </Group>
        </Box>
        {restored && !locked && <DraftNotice text="Hentet fram endringer du ikke rakk å lagre." onDiscard={() => setDraft(stored)} />}
        <DeviationTextField title={d.title} description={d.description} disabled={locked} onChange={(v) => set(v)} />
        <Textarea label="Foreslått tiltak" autosize minRows={2} disabled={locked} value={d.action_text ?? ''} onChange={(e) => set({ action_text: e.currentTarget.value || null })} />
        <TextInput label="Lokasjon" disabled={locked} value={d.location ?? ''} onChange={(e) => set({ location: e.currentTarget.value || null })} />
        <TenantPicker buildingId={place?.building?.id} disabled={locked} value={tenantValue(d)}
          onChange={(v) => { set(tenantFields(v)); rememberTenant(d.inspection_id, v); }} />
        {d.tenant_id && <TenantHistoryHint d={d} buildingId={place?.building?.id} />}
        <Select label="Kategori / grad" disabled={locked} allowDeselect={false} value={choiceOf(d)} data={choiceGroups(place?.installation?.discipline)}
          onChange={(v) => v && set(choicePatch(v as GradeChoice, d))} comboboxProps={{ withinPortal: true }} />
        {!utbedrer && <>
          <NumberInput label="Kostnadsestimat (kr)" disabled={locked} hideControls decimalSeparator="," value={d.cost_estimate ?? ''} onChange={(v) => set({ cost_estimate: v === '' ? null : Number(v) })} />
          <Select label="Ansvarlig (bruker)" disabled={locked} clearable data={staff} value={d.responsible_profile_id} onChange={(v) => set({ responsible_profile_id: v })} comboboxProps={{ withinPortal: true }} />
          <TextInput label="Ansvarlig (fritekst, f.eks. kundens driftsleder)" disabled={locked} value={d.responsible_text ?? ''} onChange={(e) => set({ responsible_text: e.currentTarget.value || null })} />
          <TextInput label="Frist" type="date" disabled={locked} value={d.due_date ?? ''} onChange={(e) => set({ due_date: e.currentTarget.value || null })} />
        </>}
        {!locked && <Button color="dark" onClick={() => void saveAndBack()}>Lagre</Button>}

        <Text fw={600} c={C.header} mt="sm">Bilder (før)</Text>
        <PhotoStrip photos={before} onAdd={locked ? undefined : (f) => addPhoto({ table: 'deviations', id }, f).catch(notifyError)}
          onDelete={locked ? undefined : (a) => deletePhoto(a).catch(notifyError)} autoCamera={autoCamera && before.length === 0} />
        {!locked && place?.building?.id && (
          <Button variant="default" leftSection={<IconMapPin size={16} />} onClick={() => setMarking(true)} style={{ alignSelf: 'flex-start' }}>
            {stored.plan_marker ? 'Endre markering på tegning' : 'Merk på tegning'}
          </Button>
        )}
        <PlanMarkFlow buildingId={place?.building?.id} opened={marking} initial={stored.plan_marker ?? null} onClose={() => setMarking(false)}
          onSaved={async (marker, images, name) => {
            // Markøren lagres på avviket; markeringen legges til som bilder (vises i rapporten)
            await saveDeviation({ ...(draft ?? stored), plan_marker: marker });
            await addPhoto({ table: 'deviations', id }, images.detail, 'foto', { caption: `Plantegning: ${name} (utsnitt)` });
            await addPhoto({ table: 'deviations', id }, images.overview, 'foto', { caption: `Plantegning: ${name}` });
            notifyOk('Markeringen er lagret');
          }} />

        <Text fw={600} c={C.header} mt="sm">Utbedringer og historikk</Text>
        {actions.length === 0 && <Text size="sm" c="dimmed">Ingen registrerte utbedringer</Text>}
        {actions.map((a) => <ActionCard key={a.id} a={a} who={profiles.find((p) => p.id === a.performed_by)} />)}

        {!utbedrer && (
          <Button mt="lg" variant="default" leftSection={<IconArrowsRightLeft size={16} />} onClick={() => setMoving(true)} style={{ alignSelf: 'flex-start' }}>
            Flytt {kindName.toLowerCase()}
          </Button>
        )}
        {moving && <MoveDeviation d={draft} userId={userId} onClose={() => setMoving(false)} onMoved={() => { void saveFieldDraft(stored.id, {}); }} />}
        {!utbedrer && (
          <Button variant="subtle" color="red" leftSection={<IconTrash size={16} />} onClick={() => setConfirmDelete(true)} style={{ alignSelf: 'flex-start' }}>
            Slett {kindName.toLowerCase()}
          </Button>
        )}
      </Stack>
      <Modal opened={confirmDelete} onClose={() => setConfirmDelete(false)} title={`Slette ${kindName.toLowerCase()}?`} centered zIndex={400}>
        <Text size="sm">«{stored.title}»</Text>
        <Text size="sm" c="dimmed" mt="xs">
          {isLocked(stored)
            ? 'Avviket er synket. Det fjernes fra lister og rapport ved neste synk, men slettingen lagres slik at den kan spores.'
            : 'Avviket er ikke synket og fjernes helt fra telefonen, med bilder. Det får aldri nummer.'}
        </Text>
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setConfirmDelete(false)}>Avbryt</Button>
          <Button color="red" onClick={() => deleteDeviation(stored).then(() => { void deleteActionDraft(id); setConfirmDelete(false); notifyOk('Avviket er slettet'); nav(-1); }).catch(notifyError)}>Slett</Button>
        </Group>
      </Modal>
      <ActionModal deviationId={id} resume={resume} opened={acting != null} onClose={() => setActing(null)} status={stored.status} initial={acting ?? stored.status}
        onSave={(comment, status, photos) => registerAction(stored, comment, status, photos).then(() => deleteActionDraft(id)).then(() => { setActing(null); notifyOk(status === 'utbedret' ? 'Avviket er lukket. Trykk synk for å sende.' : 'Utbedring registrert. Trykk synk for å sende.'); }).catch(notifyError)} />
    </Screen>
  );
}

function ActionCard({ a, who }: { a: Local<DeviationAction>; who?: Profile }) {
  const photos = usePhotos('deviation_action_id', a.id) ?? [];
  return (
    <Box p={12} bg="white" style={{ borderRadius: 12 }}>
      <Text size="xs" c="dimmed">{fmtDateTime(a.performed_at)} · {who?.full_name || who?.email || 'Ukjent'}</Text>
      {a.new_status && !isStillOpen(a) && <Text size="sm" fw={600}>Status → {statusLabel(a.new_status)}</Text>}
      {a.comment && <Text size="sm">{a.comment}</Text>}
      {photos.length > 0 && <PhotoStrip photos={photos} />}
    </Box>
  );
}

/** Utbedring og statusendring. Kommentarfeltet vises alltid, også når avviket lukkes (det kan stå tomt). */
export function ActionModal({ deviationId, resume, opened, onClose, status, initial, onSave }: {
  deviationId: string; resume: boolean; opened: boolean; onClose: () => void; status: DeviationStatus; initial: DeviationStatus;
  onSave: (comment: string, status: DeviationStatus | null, photos: DraftPhoto[]) => Promise<void>;
}) {
  const [comment, setComment] = useState('');
  const [newStatus, setNewStatus] = useState<DeviationStatus>(status);
  const draft = useDraftPhotos(); const photos = draft.photos;
  const [open, input] = useFilePicker(draft.add);
  // Utkast: kommentar, status og bilder lagres på telefonen underveis (samme løsning som «Nytt avvik»)
  const [state, setState] = useState<'laster' | 'nytt' | 'gjenopprettet'>('laster');
  const failed = useRef(false);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!opened) { setState('laster'); return; }
    let off = false;
    loadActionDraft(deviationId).catch(() => null).then((d) => {
      if (off) return;
      failed.current = false;
      setComment(d?.action.comment ?? ''); setNewStatus((resume ? d?.action.status : null) ?? initial); draft.reset(d?.photos);
      setState(d ? 'gjenopprettet' : 'nytt');
    });
    return () => { off = true; };
  }, [opened, deviationId]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = state !== 'laster' && (comment.trim() !== '' || photos.length > 0 || newStatus !== initial);
  const draftFailed = (e: unknown) => {
    if (failed.current) return;
    failed.current = true;
    notifyError(new Error(`Utkastet kunne ikke lagres på telefonen. Lagre utbedringen før du lukker appen. (${e instanceof Error ? e.message : e})`));
  };
  useEffect(() => {
    if (!opened || state === 'laster' || saving.current) return;
    const write: PromiseLike<unknown> = dirty ? saveActionText(deviationId, { comment, status: newStatus !== status ? newStatus : null }) : deleteActionDraft(deviationId);
    write.then(undefined, draftFailed);
  }, [state, dirty, comment, newStatus]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!opened || !dirty || saving.current) return;
    saveActionPhotos(deviationId, photos).then(undefined, draftFailed);
  }, [dirty, photos]); // eslint-disable-line react-hooks/exhaustive-deps
  const discard = () => { setComment(''); setNewStatus(initial); draft.reset(); setState('nytt'); };
  const close = () => { if (busy) return; if (dirty && !failed.current) notifyOk('Utbedringen er ikke lagret ennå. Utkastet ligger på avviket.'); onClose(); };
  const save = async () => {
    saving.current = true; setBusy(true);
    try { await onSave(comment, newStatus !== status ? newStatus : null, photos); } finally { saving.current = false; setBusy(false); }
  };
  const can = comment.trim() !== '' || newStatus !== status || photos.length > 0;
  return (
    <Modal opened={opened} onClose={close} title={newStatus !== 'apen' && status === 'apen' ? 'Lukk avvik' : 'Registrer utbedring'} centered>
      {input}{draft.node}
      <Stack>
        {state === 'gjenopprettet' && <DraftNotice text="Hentet fram det du ikke rakk å lagre." onDiscard={discard} />}
        <Textarea label={newStatus !== 'apen' ? 'Kommentar ved lukking (valgfritt)' : 'Hva er gjort?'} placeholder="F.eks. byttet detektor, testet OK" data-autofocus
          autosize minRows={3} value={comment} onChange={(e) => setComment(e.currentTarget.value)} />
        <Select label="Ny status" allowDeselect={false} value={newStatus} data={STATUSES.map((s) => ({ value: s.value, label: s.label }))}
          onChange={(v) => v && setNewStatus(v as DeviationStatus)} comboboxProps={{ withinPortal: true }} />
        <Group><Button variant="default" leftSection={<IconCamera size={16} />} onClick={open}>Ta bilde (etter)</Button><Text size="sm">{photos.length} bilde(r)</Text></Group>
        {photos.length > 0 && (
          <Group gap={8}>
            {draft.urls.map((u, i) => (
              <Box key={u} pos="relative">
                <img src={u} alt={`Bilde ${i + 1}`} onClick={() => draft.edit(i)} style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8, display: 'block' }} />
                <ActionIcon size="sm" radius="xl" color="dark" pos="absolute" top={3} right={3} aria-label="Fjern bildet" onClick={() => draft.remove(i)}><IconX size={12} /></ActionIcon>
                <ActionIcon size="sm" radius="xl" color="dark" pos="absolute" bottom={3} right={3} aria-label={photos[i]?.markup ? 'Endre markering' : 'Marker bildet'} onClick={() => draft.edit(i)}><IconPencil size={12} /></ActionIcon>
              </Box>
            ))}
          </Group>
        )}
        {newStatus !== 'apen' && <Alert color="green" p="xs">Avviket lukkes når du lagrer.</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={close} disabled={busy}>Avbryt</Button>
          <Button color="dark" disabled={!can || state === 'laster'} loading={busy} onClick={() => void save()}>Lagre</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
