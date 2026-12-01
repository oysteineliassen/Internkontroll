import { Box, Button, Drawer, Group, Stack, Text, Textarea, TextInput, UnstyledButton } from '@mantine/core';
import { IconCamera, IconCheck, IconCircleMinus, IconQuestionMark, IconX } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import type { ChecklistItem, CheckpointBankItem, InspectionResult } from '../lib/types';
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

const GRADES: { value: number | null; label: string }[] = [
  { value: 3, label: '3 Haster' }, { value: 2, label: '2 Må utbedres' }, { value: 1, label: '1 Bør utbedres' }, { value: null, label: 'Annet' },
];

/**
 * Avvik på ett ark: tittel, grad og tiltak er fylt ut fra malen eller banken; bilde og lagre i samme ark.
 * Lagring setter punktet til «Avvik» og knytter avviket til punktet.
 */
export function QuickDeviationSheet({ r, opened, onClose, onSaved, onFullForm }: {
  r: Local<InspectionResult>; opened: boolean; onClose: () => void; onSaved: (deviationId: string) => void; onFullForm: (deviationId: string) => void;
}) {
  const tpl = useRow<ChecklistItem>('checklist_items', r.checklist_item_id);
  const bank = useRow<CheckpointBankItem>('checkpoint_bank', r.bank_item_id);
  const item = tpl ?? bank;
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState<number | null>(null);
  const [location, setLocation] = useState('');
  const [action, setAction] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [openCamera, cameraInput] = useFilePicker((f) => setPhotos((p) => [...p, f]));
  useEffect(() => {
    if (!opened) return;
    setTitle(item?.default_deviation_title ?? r.item_text);
    setSeverity(item?.default_severity ?? null);
    setAction(item?.default_deviation_action ?? '');
    setLocation('');
    setPhotos([]);
  }, [opened, item?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (full: boolean) => {
    setBusy(true);
    try {
      const id = await createDeviationFrom(r, 'avvik', { title: title.trim() || r.item_text, severity, action: action.trim() || null, location: location.trim() || null });
      for (const f of photos) await addPhoto({ table: 'deviations', id }, f);
      if (full) onFullForm(id); else onSaved(id);
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  };

  return (
    <Drawer opened={opened} onClose={onClose} position="bottom" size="auto" title={<Text fw={700}>Nytt avvik</Text>}
      styles={{ content: { borderTopLeftRadius: 18, borderTopRightRadius: 18 } }}>
      {cameraInput}
      <Stack gap="sm" pb="md">
        <TextInput label="Tittel" value={title} onChange={(e) => setTitle(e.currentTarget.value)} size="md" />
        <div>
          <Text size="sm" fw={500} mb={4}>Grad</Text>
          <Group gap={6}>
            {GRADES.map((g) => {
              const on = severity === g.value;
              return (
                <UnstyledButton key={g.label} onClick={() => setSeverity(g.value)} px={12} py={8}
                  style={{ borderRadius: 18, border: `2px solid ${on ? C.avvik : C.line}`, background: on ? '#FDECEC' : 'white', color: on ? C.avvik : undefined, fontWeight: 600, fontSize: 14 }}>
                  {g.label}
                </UnstyledButton>
              );
            })}
          </Group>
        </div>
        <TextInput label="Sted (valgfritt)" placeholder="F.eks. 2. etg trapp B" value={location} onChange={(e) => setLocation(e.currentTarget.value)} size="md" />
        <Textarea label="Tiltak" autosize minRows={1} value={action} onChange={(e) => setAction(e.currentTarget.value)} />
        <Group grow>
          <Button variant="default" size="md" leftSection={<IconCamera size={18} />} onClick={openCamera}>{photos.length ? `${photos.length} bilde${photos.length > 1 ? 'r' : ''}` : 'Ta bilde'}</Button>
          <Button color="dark" size="md" loading={busy} onClick={() => void save(false)}>Lagre og neste</Button>
        </Group>
        <UnstyledButton onClick={() => void save(true)} disabled={busy}><Text size="sm" c="dimmed" ta="center">Lagre og åpne fullt skjema (frist, ansvarlig, kostnad)</Text></UnstyledButton>
      </Stack>
    </Drawer>
  );
}
