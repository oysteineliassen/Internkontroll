import { ActionIcon, Box, Button, Drawer, Group, Modal, NumberInput, Select, Stack, Text, Textarea, TextInput, UnstyledButton } from '@mantine/core';
import { IconCamera, IconCheck, IconCircleMinus, IconCopy, IconMapPin, IconPencil, IconQuestionMark, IconSearch, IconX } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { categoryInfo, choiceGroups, choiceOf, choicePatch, type GradeChoice, usesAg } from '../lib/labels';
import type { ChecklistItem, CheckpointBankItem, Deviation, DeviationOption, Inspection, InspectionResult, Installation } from '../lib/types';
import { PlanMarkFlow } from './PlanPicker';
import { addDraftPhoto, addPhoto, createDeviationFrom, type Local } from '../offline/repo';
import { deleteQuickDraft, type DraftPlan, type DraftText, loadQuickDraft, saveQuickImages, saveQuickText } from '../offline/drafts';
import { localDb } from '../offline/localdb';
import { useRow, useRows } from './data';
import { C, DraftNotice, useAutoCamera, useDraftPhotos, useFilePicker } from './ui';
import { notifyError, notifyOk } from './util';

export type Answer = 'ok' | 'avvik' | 'ia' | 'ik';
const OPTIONS: { value: Answer; label: string; color: string; icon: typeof IconCheck }[] = [
  { value: 'ok', label: 'OK', color: C.ok, icon: IconCheck },
  { value: 'avvik', label: 'Avvik', color: C.avvik, icon: IconX },
  { value: 'ia', label: 'Ikke aktuelt', color: C.ia, icon: IconCircleMinus },
  { value: 'ik', label: 'Ikke kontrollert', color: C.ik, icon: IconQuestionMark },
];

/** Fire store svarknapper (minst 64 px høye) – lette å treffe med tommel og hansker. */
export function AnswerButtons({ value, disabled, onPick }: { value: string | null; disabled?: boolean; onPick: (v: Answer) => void }) {
  return (
    <Box style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
      {OPTIONS.map((o) => {
        const on = value === o.value;
        return (
          <UnstyledButton key={o.value} disabled={disabled} onClick={() => onPick(o.value)} aria-pressed={on}
            style={{
              minHeight: 64, borderRadius: 12, border: `2px solid ${o.color}`, background: on ? o.color : 'white', color: on ? 'white' : o.color,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontWeight: 700, fontSize: 17, opacity: disabled ? 0.45 : 1,
            }}>
            <o.icon size={20} stroke={2.5} />{o.label}
          </UnstyledButton>
        );
      })}
    </Box>
  );
}

/**
 * Avvik på ett ark: tittel, grad og tiltak er fylt ut fra malen eller banken; kommentar, prisoverslag og
 * bilder i samme ark (bildene vises nederst). Brannalarm bruker AG-gradering som standard (FG), andre fag 3/2/1;
 * alle grader (også TG) ligger i nedtrekkslisten. Lagring setter punktet til «Avvik» og knytter avviket til punktet.
 */
export function QuickDeviationSheet({ r, opened, onClose, onSaved, onFullForm }: {
  r: Local<InspectionResult>; opened: boolean; onClose: () => void; onSaved: (deviationId: string) => void; onFullForm: (deviationId: string) => void;
}) {
  const insp = useRow<Inspection>('inspections', r.inspection_id);
  const inst = useRow<Installation>('installations', insp?.installation_id);
  // «Kopier fra annet avvik»: avvikene i denne kontrollen (nyeste først)
  const siblings = (useRows<Local<Deviation>>('deviations', 'inspection_id', r.inspection_id) ?? [])
    .filter((d) => d.deleted_at == null && d.kind === 'avvik').sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
  const results = useRows<Local<InspectionResult>>('inspection_results', 'inspection_id', r.inspection_id) ?? [];
  const [copying, setCopying] = useState(false);
  const [copyQ, setCopyQ] = useState('');
  const copyFrom = (d: Local<Deviation>) => {
    // Kommentar = beskrivelsen uten det som lages automatisk (sjekkpunktets tekst, henvisning, målt verdi)
    const auto = new Set([d.title, results.find((x) => x.id === d.inspection_result_id)?.item_text].filter(Boolean) as string[]);
    const comment = (d.description ?? '').split('\n').filter((l) => l.trim() && !auto.has(l.trim()) && !/^(Henvisning|Målt):/.test(l.trim())).join('\n');
    setTitle(d.title); { const g = choiceOf(d); setGrade(ag && /^[123]$/.test(g) ? (`AG${g}` as GradeChoice) : g); } setAction(d.action_text ?? ''); setComment(comment); setCost(d.cost_estimate ?? null);
    setCopying(false);
  };
  const ag = usesAg(inst?.discipline);
  const quick: { value: GradeChoice; label: string }[] = ag
    ? [{ value: 'AG3', label: 'AG3 Alvorlig' }, { value: 'AG2', label: 'AG2 Vesentlig' }, { value: 'AG1', label: 'AG1 Mindre' }]
    : [{ value: '3', label: '3 Haster' }, { value: '2', label: '2 Må utbedres' }, { value: '1', label: '1 Bør utbedres' }];
  const [title, setTitle] = useState('');
  const [options, setOptions] = useState<DeviationOption[]>([]);
  const [grade, setGrade] = useState<GradeChoice>('annet');
  const [location, setLocation] = useState('');
  const [action, setAction] = useState('');
  const [comment, setComment] = useState('');
  const [cost, setCost] = useState<number | null>(null);
  const draft = useDraftPhotos(); const photos = draft.photos;
  // Merking på plantegning (lagres sammen med avviket)
  const [marking, setMarking] = useState(false);
  const [plan, setPlan] = useState<DraftPlan | null>(null);
  const planUrl = useMemo(() => (plan ? URL.createObjectURL(plan.images.detail) : null), [plan]);
  useEffect(() => () => { if (planUrl) URL.revokeObjectURL(planUrl); }, [planUrl]);
  const [busy, setBusy] = useState(false);
  const [openCamera, cameraInput, takePhoto] = useFilePicker(draft.add);
  const urls = draft.urls;
  // Utkast: alt som skrives og alle bilder lagres på telefonen underveis, og hentes fram igjen neste gang arket åpnes
  const [state, setState] = useState<'laster' | 'nytt' | 'gjenopprettet'>('laster');
  const defaults = useRef<DraftText | null>(null);
  const failed = useRef(false);
  const fill = (t: DraftText) => { setTitle(t.title); setGrade(t.grade); setLocation(t.location); setAction(t.action); setComment(t.comment); setCost(t.cost); };
  useEffect(() => {
    if (!opened) { setState('laster'); return; }
    let off = false;
    void (async () => {
      const get = async <T,>(table: string, id: string | null | undefined) => (id ? ((await localDb().t(table).get(id)) as unknown as T | undefined) : undefined);
      const item = (await get<ChecklistItem>('checklist_items', r.checklist_item_id)) ?? (await get<CheckpointBankItem>('checkpoint_bank', r.bank_item_id));
      const place = await get<Installation>('installations', (await get<Inspection>('inspections', r.inspection_id))?.installation_id);
      const saved = await loadQuickDraft(r.id);
      if (off) return;
      const many = item?.deviation_options ?? [];
      setOptions(many);
      // Flere forslag: ingenting er valgt på forhånd, så feil forslag ikke blir med av vane
      const sev = many.length ? null : item?.default_severity ?? null;
      defaults.current = {
        title: many.length ? '' : item?.default_deviation_title ?? r.item_text, action: many.length ? '' : item?.default_deviation_action ?? '', location: '', comment: '', cost: null,
        grade: sev ? ((usesAg(place?.discipline) ? `AG${sev}` : String(sev)) as GradeChoice) : 'annet',
      };
      failed.current = false;
      fill(saved?.text ?? defaults.current); draft.reset(saved?.images.photos); setPlan(saved?.images.plan ?? null);
      setState(saved ? 'gjenopprettet' : 'nytt');
    })().catch(notifyError);
    return () => { off = true; };
  }, [opened, r.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nytt avvik: kameraet åpnes med en gang, så bildet tas før teksten skrives. Ikke når et utkast hentes fram.
  useAutoCamera(opened && state === 'nytt', takePhoto);

  const text: DraftText = { title, grade, location, action, comment, cost };
  const dirty = state !== 'laster' && (photos.length > 0 || !!plan || JSON.stringify(text) !== JSON.stringify({ ...text, ...defaults.current }));
  const draftFailed = (e: unknown) => {
    if (failed.current) return;
    failed.current = true; // si fra én gang, ikke for hvert tastetrykk
    notifyError(new Error(`Utkastet kunne ikke lagres på telefonen. Lagre avviket før du lukker appen. (${e instanceof Error ? e.message : e})`));
  };
  useEffect(() => {
    if (!opened || state === 'laster' || busy) return;
    const write: PromiseLike<unknown> = dirty ? saveQuickText(r.id, r.inspection_id, text) : deleteQuickDraft(r.id);
    write.then(undefined, draftFailed);
  }, [state, dirty, title, grade, location, action, comment, cost]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!opened || !dirty || busy) return;
    saveQuickImages(r.id, { photos, plan }).catch(draftFailed);
  }, [dirty, photos, plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const discard = () => { if (defaults.current) fill(defaults.current); draft.reset(); setPlan(null); setState('nytt'); };
  const close = () => { if (dirty && !failed.current) notifyOk('Avviket er ikke lagret ennå. Utkastet ligger på sjekkpunktet.'); onClose(); };

  const save = async (full: boolean) => {
    setBusy(true);
    try {
      const id = await createDeviationFrom(r, 'avvik', {
        title: title.trim() || r.item_text, action: action.trim() || null, location: location.trim() || null,
        grade: choicePatch(grade), cost, comment: comment.trim() || null, planMarker: plan?.marker ?? null,
      });
      for (const f of photos) await addDraftPhoto({ table: 'deviations', id }, f);
      if (plan) {
        await addPhoto({ table: 'deviations', id }, plan.images.detail, 'foto', { caption: `Plantegning: ${plan.name} (utsnitt)` });
        await addPhoto({ table: 'deviations', id }, plan.images.overview, 'foto', { caption: `Plantegning: ${plan.name}` });
      }
      await deleteQuickDraft(r.id);
      if (full) onFullForm(id); else onSaved(id);
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  };
  const inQuick = quick.some((q) => q.value === grade);

  return (
    <Drawer opened={opened} onClose={close} position="bottom" size="auto" title={<Text fw={700}>Nytt avvik</Text>}
      styles={{ content: { borderTopLeftRadius: 18, borderTopRightRadius: 18, maxHeight: '94dvh' }, body: { overflowY: 'auto' } }}>
      {cameraInput}{draft.node}
      <Stack gap="sm" pb="md">
        {state === 'gjenopprettet' && <DraftNotice text="Hentet fram det du ikke rakk å lagre." onDiscard={discard} />}
        {siblings.length > 0 && (
          <Button variant="light" size="sm" leftSection={<IconCopy size={16} />} onClick={() => { setCopyQ(''); setCopying(true); }} style={{ alignSelf: 'flex-start' }}>
            Kopier fra annet avvik
          </Button>
        )}
        {options.length > 0 && (
          <div>
            <Text size="sm" fw={500} mb={6}>Hva er galt?</Text>
            <Group gap={8}>
              {options.map((o) => {
                const on = title === o.title;
                return (
                  <UnstyledButton key={o.label} aria-pressed={on} onClick={() => { setTitle(o.title); setAction(o.action ?? ''); setGrade(o.severity ? ((ag ? `AG${o.severity}` : String(o.severity)) as GradeChoice) : 'annet'); }} px={14} py={10}
                    style={{ borderRadius: 10, border: `2px solid ${on ? C.header : C.line}`, background: on ? C.header : 'white', color: on ? 'white' : undefined, fontWeight: 600, fontSize: 15 }}>
                    {o.label}
                  </UnstyledButton>
                );
              })}
            </Group>
          </div>
        )}
        <Textarea label="Tittel" placeholder={options.length ? 'Velg over, eller skriv selv' : undefined} autosize minRows={2} maxRows={6} value={title} onChange={(e) => setTitle(e.currentTarget.value)} size="md" />
        <div>
          <Text size="sm" fw={500} mb={4}>Grad</Text>
          <Group gap={6}>
            {quick.map((g) => {
              const on = grade === g.value;
              return (
                <UnstyledButton key={g.value} onClick={() => setGrade(g.value)} px={12} py={8}
                  style={{ borderRadius: 18, border: `2px solid ${on ? C.avvik : C.line}`, background: on ? '#FDECEC' : 'white', color: on ? C.avvik : undefined, fontWeight: 600, fontSize: 14 }}>
                  {g.label}
                </UnstyledButton>
              );
            })}
          </Group>
          <Select mt={8} placeholder="Annen grad …" data={choiceGroups(inst?.discipline)} value={inQuick ? null : grade} searchable
            onChange={(v) => setGrade((v ?? (ag ? 'AG2' : 'annet')) as GradeChoice)} comboboxProps={{ withinPortal: true }}
            styles={{ input: !inQuick && grade !== 'annet' ? { borderColor: C.avvik, borderWidth: 2, color: C.avvik, fontWeight: 600 } : undefined }} />
        </div>
        <TextInput label="Sted (valgfritt)" placeholder="F.eks. 2. etg trapp B" value={location} onChange={(e) => setLocation(e.currentTarget.value)} size="md" />
        <Textarea label="Tiltak" autosize minRows={2} maxRows={8} value={action} onChange={(e) => setAction(e.currentTarget.value)} size="md" />
        <Textarea label="Kommentar" placeholder="Hva du så, detaljer for den som skal utbedre …" autosize minRows={2} maxRows={8} value={comment}
          onChange={(e) => setComment(e.currentTarget.value)} size="md" />
        <NumberInput label="Prisoverslag (kr)" hideControls min={0} thousandSeparator=" " decimalSeparator="," value={cost ?? ''}
          onChange={(v) => setCost(v === '' ? null : Number(v))} size="md" />
        <Group grow>
          <Button variant="default" size="md" leftSection={<IconCamera size={18} />} onClick={openCamera}>{photos.length ? 'Flere bilder' : 'Legg til bilde'}</Button>
          <Button variant="default" size="md" leftSection={<IconMapPin size={18} />} onClick={() => setMarking(true)} disabled={!inst?.building_id}>{plan ? 'Endre merking' : 'Merk på tegning'}</Button>
        </Group>
        <Button color="dark" size="md" loading={busy} onClick={() => void save(false)}>Lagre og neste</Button>
        {plan && planUrl && (
          <Box>
            <Text size="sm" fw={500} mb={6}>Plantegning: {plan.name}</Text>
            <Box pos="relative" w={120}>
              <img src={planUrl} alt="Markering på plantegning" style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: 10, display: 'block' }} onClick={() => setMarking(true)} />
              <ActionIcon size="sm" radius="xl" color="dark" pos="absolute" top={4} right={4} aria-label="Fjern markeringen" onClick={() => setPlan(null)}><IconX size={12} /></ActionIcon>
            </Box>
          </Box>
        )}
        {photos.length > 0 && (
          <Box>
            <Text size="sm" fw={500} mb={6}>Bilder ({photos.length})</Text>
            <Group gap={8}>
              {urls.map((u, i) => (
                <Box key={u} pos="relative">
                  <img src={u} alt={`Bilde ${i + 1}`} onClick={() => draft.edit(i)} style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 10, display: 'block' }} />
                  <ActionIcon size="sm" radius="xl" color="dark" pos="absolute" bottom={4} right={4} aria-label={photos[i]?.markup ? 'Endre markering' : 'Marker bildet'}
                    onClick={() => draft.edit(i)}><IconPencil size={12} /></ActionIcon>
                  <ActionIcon size="sm" radius="xl" color="dark" pos="absolute" top={4} right={4} aria-label="Fjern bildet"
                    onClick={() => draft.remove(i)}><IconX size={12} /></ActionIcon>
                </Box>
              ))}
            </Group>
          </Box>
        )}
        <UnstyledButton onClick={() => void save(true)} disabled={busy}><Text size="sm" c="dimmed" ta="center">Lagre og åpne fullt skjema (frist, ansvarlig)</Text></UnstyledButton>
      </Stack>
      <PlanMarkFlow buildingId={inst?.building_id} opened={marking} initial={plan?.marker ?? null} onClose={() => setMarking(false)}
        onSaved={(marker, images, name) => { setPlan({ marker, images, name }); }} />
      <Modal opened={copying} onClose={() => setCopying(false)} title="Kopier fra annet avvik" centered>
        <TextInput placeholder="Søk" leftSection={<IconSearch size={16} />} value={copyQ} onChange={(e) => setCopyQ(e.currentTarget.value)} mb="xs" />
        <Text size="xs" c="dimmed" mb={6}>Tittel, grad, tiltak, kommentar og prisoverslag kopieres. Sted og bilder kopieres ikke.</Text>
        <Stack gap={0} mah="55vh" style={{ overflowY: 'auto' }}>
          {siblings.filter((d) => !copyQ.trim() || `${d.title} ${d.action_text ?? ''}`.toLowerCase().includes(copyQ.trim().toLowerCase())).map((d) => (
            <UnstyledButton key={d.id} onClick={() => copyFrom(d)} py={10} px={6} style={{ borderBottom: `1px solid ${C.line}` }}>
              <Text fw={600} size="sm" lineClamp={2}>{d.title}</Text>
              <Text size="xs" c="dimmed" lineClamp={1}>{[categoryInfo(d).label, d.action_text].filter(Boolean).join(' · ')}</Text>
            </UnstyledButton>
          ))}
        </Stack>
      </Modal>
    </Drawer>
  );
}
