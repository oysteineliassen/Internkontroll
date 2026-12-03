import { ActionIcon, Box, Button, Drawer, Group, NumberInput, Select, Stack, Text, Textarea, TextInput, UnstyledButton } from '@mantine/core';
import { IconCamera, IconCheck, IconCircleMinus, IconQuestionMark, IconX } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { choiceGroups, choicePatch, type GradeChoice, usesAg } from '../lib/labels';
import type { ChecklistItem, CheckpointBankItem, Inspection, InspectionResult, Installation } from '../lib/types';
import { addPhoto, createDeviationFrom, type Local } from '../offline/repo';
import { useRow } from './data';
import { C, useFilePicker } from './ui';
import { notifyError } from './util';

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
  const tpl = useRow<ChecklistItem>('checklist_items', r.checklist_item_id);
  const bank = useRow<CheckpointBankItem>('checkpoint_bank', r.bank_item_id);
  const insp = useRow<Inspection>('inspections', r.inspection_id);
  const inst = useRow<Installation>('installations', insp?.installation_id);
  const item = tpl ?? bank;
  const ag = usesAg(inst?.discipline);
  const quick: { value: GradeChoice; label: string }[] = ag
    ? [{ value: 'AG3', label: 'AG3 Alvorlig' }, { value: 'AG2', label: 'AG2 Vesentlig' }, { value: 'AG1', label: 'AG1 Mindre' }]
    : [{ value: '3', label: '3 Haster' }, { value: '2', label: '2 Må utbedres' }, { value: '1', label: '1 Bør utbedres' }];
  const [title, setTitle] = useState('');
  const [grade, setGrade] = useState<GradeChoice>('annet');
  const [location, setLocation] = useState('');
  const [action, setAction] = useState('');
  const [comment, setComment] = useState('');
  const [cost, setCost] = useState<number | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [openCamera, cameraInput] = useFilePicker((f) => setPhotos((p) => [...p, f]));
  const urls = useMemo(() => photos.map((f) => URL.createObjectURL(f)), [photos]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  useEffect(() => {
    if (!opened) return;
    const sev = item?.default_severity ?? null;
    setTitle(item?.default_deviation_title ?? r.item_text);
    setGrade(sev ? ((ag ? `AG${sev}` : String(sev)) as GradeChoice) : 'annet');
    setAction(item?.default_deviation_action ?? '');
    setLocation(''); setComment(''); setCost(null);
    setPhotos([]);
  }, [opened, item?.id, ag]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (full: boolean) => {
    setBusy(true);
    try {
      const id = await createDeviationFrom(r, 'avvik', {
        title: title.trim() || r.item_text, action: action.trim() || null, location: location.trim() || null,
        grade: choicePatch(grade), cost, comment: comment.trim() || null,
      });
      for (const f of photos) await addPhoto({ table: 'deviations', id }, f);
      if (full) onFullForm(id); else onSaved(id);
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  };
  const inQuick = quick.some((q) => q.value === grade);

  return (
    <Drawer opened={opened} onClose={onClose} position="bottom" size="auto" title={<Text fw={700}>Nytt avvik</Text>}
      styles={{ content: { borderTopLeftRadius: 18, borderTopRightRadius: 18, maxHeight: '94dvh' }, body: { overflowY: 'auto' } }}>
      {cameraInput}
      <Stack gap="sm" pb="md">
        <Textarea label="Tittel" autosize minRows={2} maxRows={6} value={title} onChange={(e) => setTitle(e.currentTarget.value)} size="md" />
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
          <Button variant="default" size="md" leftSection={<IconCamera size={18} />} onClick={openCamera}>{photos.length ? 'Ta flere bilder' : 'Ta bilde'}</Button>
          <Button color="dark" size="md" loading={busy} onClick={() => void save(false)}>Lagre og neste</Button>
        </Group>
        {photos.length > 0 && (
          <Box>
            <Text size="sm" fw={500} mb={6}>Bilder ({photos.length})</Text>
            <Group gap={8}>
              {urls.map((u, i) => (
                <Box key={u} pos="relative">
                  <img src={u} alt={`Bilde ${i + 1}`} style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 10, display: 'block' }} />
                  <ActionIcon size="sm" radius="xl" color="dark" pos="absolute" top={4} right={4} aria-label="Fjern bildet"
                    onClick={() => setPhotos((p) => p.filter((_, j) => j !== i))}><IconX size={12} /></ActionIcon>
                </Box>
              ))}
            </Group>
          </Box>
        )}
        <UnstyledButton onClick={() => void save(true)} disabled={busy}><Text size="sm" c="dimmed" ta="center">Lagre og åpne fullt skjema (frist, ansvarlig)</Text></UnstyledButton>
      </Stack>
    </Drawer>
  );
}
