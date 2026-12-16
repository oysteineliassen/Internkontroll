import { Alert, Button, Card, FileButton, Grid, Group, Image, MultiSelect, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { IconUpload } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { PageHeader, notifyError, notifyOk, Loading } from '../components/Ui';
import { LookupInput } from '../components/LookupInput';
import { useMe } from '../lib/auth';
import { blanksToNull, updateRow } from '../lib/db';
import { q, useProfiles } from '../lib/queries';
import { DEFAULT_INTRO, DEFAULT_OUTRO } from '../lib/reportMail';
import { BUCKET, supabase } from '../lib/supabase';
import type { Organization } from '../lib/types';

type Form = Pick<Organization, 'name' | 'org_no' | 'address' | 'phone' | 'email'>;

/** Firmaopplysninger og logo – brukes i kontrollrapporten. */
export function CompanyPage() {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const org = useQuery({ queryKey: ['organization'], queryFn: () => q<Organization>(supabase.from('organizations').select('*').eq('id', orgId).single()) });
  const logoUrl = useQuery({
    queryKey: ['logo', org.data?.logo_path],
    enabled: !!org.data?.logo_path,
    queryFn: async () => (await supabase.storage.from(BUCKET).createSignedUrl(org.data!.logo_path!, 3600)).data?.signedUrl ?? null,
  });
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (org.data) setForm({ name: org.data.name, org_no: org.data.org_no, address: org.data.address, phone: org.data.phone, email: org.data.email });
  }, [org.data]);
  if (org.isLoading || !form) return <Loading what="firmaopplysninger" />;
  const set = (k: keyof Form, v: string) => setForm((f) => (f ? { ...f, [k]: v } : f));

  async function uploadLogo(file: File | null) {
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) { notifyError('Logoen må være PNG eller JPG'); return; }
    try {
      const path = `${orgId}/organizations/${orgId}/logo-${Date.now()}.${file.type === 'image/png' ? 'png' : 'jpg'}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw new Error(error.message);
      await updateRow('organizations', orgId, { logo_path: path });
      notifyOk('Logoen er lastet opp');
      qc.invalidateQueries({ queryKey: ['organization'] });
    } catch (e) { notifyError(e); }
  }

  return (
    <>
      <PageHeader title="Firma" subtitle="Opplysningene og logoen vises i kontrollrapportene" />
      <Grid>
        <Grid.Col span={{ base: 12, md: 7 }}>
          <Card withBorder>
            <Stack gap="sm">
              <LookupInput kind="company" label="Firmanavn" required value={form.name ?? ''} onChange={(v) => set('name', v)}
                description="Skriv navn eller org.nr for å hente fra Brønnøysundregistrene"
                onPick={(c) => setForm((f) => f && ({ ...f, name: c.name, org_no: c.orgNo, address: [c.address, [c.postalCode, c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') }))} />
              <TextInput label="Org.nr" value={form.org_no ?? ''} onChange={(e) => set('org_no', e.currentTarget.value)} />
              <TextInput label="Adresse" value={form.address ?? ''} onChange={(e) => set('address', e.currentTarget.value)} />
              <Group grow>
                <TextInput label="Telefon" value={form.phone ?? ''} onChange={(e) => set('phone', e.currentTarget.value)} />
                <TextInput label="E-post" value={form.email ?? ''} onChange={(e) => set('email', e.currentTarget.value)} />
              </Group>
              <Group justify="flex-end">
                <Button loading={busy} onClick={async () => {
                  if (!form.name?.trim()) { notifyError('Firmanavn må fylles ut'); return; }
                  setBusy(true);
                  try { await updateRow('organizations', orgId, blanksToNull({ ...form })); notifyOk('Lagret'); qc.invalidateQueries({ queryKey: ['organization'] }); }
                  catch (e) { notifyError(e); } finally { setBusy(false); }
                }}>Lagre</Button>
              </Group>
            </Stack>
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Card withBorder>
            <Text fw={600} mb="xs">Logo</Text>
            {org.data?.logo_path
              ? <Image src={logoUrl.data ?? undefined} h={80} fit="contain" mb="sm" alt="Logo" />
              : <Alert color="gray" mb="sm">Ingen logo. Rapporten viser da firmanavnet øverst.</Alert>}
            <FileButton accept="image/png,image/jpeg" onChange={uploadLogo}>
              {(props) => <Button {...props} variant="light" leftSection={<IconUpload size={16} />}>Last opp logo</Button>}
            </FileButton>
            <Text size="xs" c="dimmed" mt="xs">PNG (gjerne med gjennomsiktig bakgrunn) eller JPG. Liggende logo passer best.</Text>
          </Card>
        </Grid.Col>
        <Grid.Col span={12}>
          {org.data && <ReportMailSettings org={org.data} />}
        </Grid.Col>
      </Grid>
    </>
  );
}

/** «Send rapport på e-post»: ansvarlig(e) for serviceavtaler (alltid kopi) og standardteksten. */
function ReportMailSettings({ org }: { org: Organization }) {
  const qc = useQueryClient();
  const profiles = useProfiles();
  const [ids, setIds] = useState<string[]>(org.service_manager_ids ?? []);
  const [intro, setIntro] = useState(org.report_mail_intro ?? DEFAULT_INTRO);
  const [outro, setOutro] = useState(org.report_mail_outro ?? DEFAULT_OUTRO);
  const [busy, setBusy] = useState(false);
  const staff = (profiles.data ?? []).filter((p) => p.active && p.role !== 'forvalter' && p.email)
    .map((p) => ({ value: p.id, label: `${p.full_name || p.email} (${p.email})` }));
  return (
    <Card withBorder>
      <Text fw={600}>E-post med rapporter</Text>
      <Text size="xs" c="dimmed" mb="sm">
        Brukes av «Send rapport på e-post» på Kontroller. Til: byggets e-post for servicerapporter (ellers kontaktpersonen på bygget).
        Kopi: kundeansvarlig, ansvarlig for serviceavtaler og ekstra kopi på bygget. Plassholdere: {'{bygg}'}, {'{kunde}'}, {'{prosjektnr}'}.
      </Text>
      <Stack gap="sm">
        <MultiSelect label="Ansvarlig for serviceavtaler" description="Får alltid kopi" data={staff} value={ids} onChange={setIds} searchable clearable />
        <Textarea label="Tekst før listen over rapporter" autosize minRows={3} value={intro} onChange={(e) => setIntro(e.currentTarget.value)} />
        <Text size="xs" c="dimmed">Deretter én linje per rapport, f.eks. «Rapport fra årskontroll nødlys» eller «Rapport fra internkontroll elbillading».</Text>
        <Textarea label="Tekst etter listen" autosize minRows={2} value={outro} onChange={(e) => setOutro(e.currentTarget.value)} />
        <Text size="xs" c="dimmed">Ingen signatur legges til – legg inn din egen Outlook-signatur før du sender.</Text>
        <Group justify="flex-end">
          <Button loading={busy} onClick={async () => {
            setBusy(true);
            try {
              await updateRow('organizations', org.id, {
                service_manager_ids: ids,
                report_mail_intro: intro.trim() && intro.trim() !== DEFAULT_INTRO ? intro.trim() : null,
                report_mail_outro: outro.trim() && outro.trim() !== DEFAULT_OUTRO ? outro.trim() : null,
              });
              notifyOk('Lagret');
              qc.invalidateQueries({ queryKey: ['organization'] });
            } catch (e) { notifyError(e); } finally { setBusy(false); }
          }}>Lagre</Button>
        </Group>
      </Stack>
    </Card>
  );
}
