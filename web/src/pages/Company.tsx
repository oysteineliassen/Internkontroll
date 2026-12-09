import { Alert, Button, Card, Checkbox, FileButton, Grid, Group, Image, MultiSelect, Paper, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { IconUpload } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { PageHeader, notifyError, notifyOk, Loading } from '../components/Ui';
import { LookupInput } from '../components/LookupInput';
import { useAuth, useMe } from '../lib/auth';
import { blanksToNull, updateRow } from '../lib/db';
import { q, useProfiles } from '../lib/queries';
import { DEFAULT_INTRO, DEFAULT_OUTRO, DEFAULT_SIGNATURE, signature } from '../lib/reportMail';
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
  const [sig, setSig] = useState(org.mail_signature ?? DEFAULT_SIGNATURE);
  const [footer, setFooter] = useState(org.mail_footer ?? '');
  const [withLogo, setWithLogo] = useState(org.mail_logo !== false);
  const [banner, setBanner] = useState(org.mail_banner_path ?? null);
  const [busy, setBusy] = useState(false);
  const { profile: me } = useAuth();
  const signed = (path: string | null | undefined) => ({
    queryKey: ['signed', path], enabled: !!path,
    queryFn: async () => (await supabase.storage.from(BUCKET).createSignedUrl(path!, 3600)).data?.signedUrl ?? null,
  });
  const logoUrl = useQuery(signed(org.logo_path));
  const bannerUrl = useQuery(signed(banner));
  const preview = signature(sig, footer, {
    navn: me?.full_name || 'Navn Navnesen', stilling: me?.job_title || 'Stilling', epost: me?.email || 'navn@firma.no', telefon: me?.phone || '+47 900 00 000', firma: org.name,
  }, { logo: withLogo ? logoUrl.data : null, banner: banner ? bannerUrl.data : null });

  async function uploadBanner(file: File | null) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/gif'].includes(file.type)) { notifyError('Bildet må være PNG, JPG eller GIF'); return; }
    if (file.size > 1024 * 1024) { notifyError('Bildet er for stort (maks 1 MB) – store bilder gjør e-posten tung'); return; }
    try {
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/gif' ? 'gif' : 'jpg';
      const path = `${org.id}/organizations/${org.id}/signatur-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw new Error(error.message);
      setBanner(path);
    } catch (e) { notifyError(e); }
  }
  const staff = (profiles.data ?? []).filter((p) => p.active && p.role !== 'forvalter' && p.email)
    .map((p) => ({ value: p.id, label: `${p.full_name || p.email} (${p.email})` }));
  return (
    <Card withBorder>
      <Text fw={600}>E-post med rapporter</Text>
      <Text size="xs" c="dimmed" mb="sm">
        Brukes av «Send rapport på e-post» på Kontroller. Til: byggets e-post for servicerapporter (ellers kontaktpersonen på bygget).
        Kopi: kundeansvarlig, ansvarlig for serviceavtaler og ekstra kopi på bygget. Plassholdere: {'{bygg}'}, {'{kunde}'}, {'{saksnr}'}.
      </Text>
      <Stack gap="sm">
        <MultiSelect label="Ansvarlig for serviceavtaler" description="Får alltid kopi" data={staff} value={ids} onChange={setIds} searchable clearable />
        <Textarea label="Tekst før listen over rapporter" autosize minRows={3} value={intro} onChange={(e) => setIntro(e.currentTarget.value)} />
        <Text size="xs" c="dimmed">Deretter én linje per rapport, f.eks. «Rapport fra årskontroll nødlys» eller «Rapport fra internkontroll elbillading».</Text>
        <Textarea label="Tekst etter listen" autosize minRows={2} value={outro} onChange={(e) => setOutro(e.currentTarget.value)} />
        <Grid mt="xs">
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Stack gap="sm">
              <Textarea label="Signatur" autosize minRows={7} value={sig} onChange={(e) => setSig(e.currentTarget.value)}
                description="Navn, stilling, e-post og telefon hentes fra brukeren som sender: {navn} {stilling} {epost} {telefon}. {firma} = firmanavnet. Resten skriver dere inn her (avdeling, adresse, nettside)." />
              <Text size="xs" c="dimmed">«# » først på linjen gir stor, fet skrift (brukes til navnet). **tekst** gir fet skrift. Linjer der feltet er tomt hos brukeren, tas bort. Stilling og telefon settes på brukeren under Brukere.</Text>
              <Checkbox label="Ta med firmalogoen (samme som i rapportene)" checked={withLogo} onChange={(e) => setWithLogo(e.currentTarget.checked)} disabled={!org.logo_path}
                description={org.logo_path ? undefined : 'Last opp logo øverst på siden først'} />
              <Textarea label="Liten tekst under logoen" autosize minRows={2} value={footer} onChange={(e) => setFooter(e.currentTarget.value)} placeholder="F.eks. om konsernet" />
              <div>
                <Text size="sm" fw={500}>Bilde nederst (valgfritt)</Text>
                <Text size="xs" c="dimmed" mb={4}>F.eks. et kampanjebanner. PNG, JPG eller GIF, maks 1 MB. Vises opptil 480 px bredt.</Text>
                <Group gap="xs">
                  <FileButton onChange={uploadBanner} accept="image/png,image/jpeg,image/gif">
                    {(props) => <Button {...props} size="xs" variant="default" leftSection={<IconUpload size={14} />}>{banner ? 'Bytt bilde' : 'Last opp bilde'}</Button>}
                  </FileButton>
                  {banner && <Button size="xs" variant="subtle" color="red" onClick={() => setBanner(null)}>Fjern bildet</Button>}
                </Group>
              </div>
            </Stack>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Text size="sm" fw={500} mb={4}>Forhåndsvisning (med dine opplysninger)</Text>
            <Paper withBorder p="md" bg="white" style={{ overflow: 'hidden' }}>
              <div dangerouslySetInnerHTML={{ __html: preview.html }} />
            </Paper>
          </Grid.Col>
        </Grid>
        <Group justify="flex-end">
          <Button loading={busy} onClick={async () => {
            setBusy(true);
            try {
              await updateRow('organizations', org.id, {
                service_manager_ids: ids,
                report_mail_intro: intro.trim() && intro.trim() !== DEFAULT_INTRO ? intro.trim() : null,
                report_mail_outro: outro.trim() && outro.trim() !== DEFAULT_OUTRO ? outro.trim() : null,
                mail_signature: sig.trim() && sig.trim() !== DEFAULT_SIGNATURE ? sig.trim() : null,
                mail_footer: footer.trim() || null,
                mail_logo: withLogo,
                mail_banner_path: banner,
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
