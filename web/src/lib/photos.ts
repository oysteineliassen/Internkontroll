import { useQuery } from '@tanstack/react-query';
import { insertRow, newId, updateRow } from './db';
import { markedPath, type Markup } from './markup';
import { compressImage } from './images';
import { BUCKET, supabase } from './supabase';
import type { Attachment } from './types';

export type PhotoOwner =
  | { table: 'deviations'; id: string }
  | { table: 'deviation_actions'; id: string }
  | { table: 'inspection_results'; id: string }
  | { table: 'installations'; id: string }
  | { table: 'buildings'; id: string }
  | { table: 'customers'; id: string }
  | { table: 'inspection_forms'; id: string; rowId: string };

const ownerColumn: Record<PhotoOwner['table'], string> = {
  deviations: 'deviation_id',
  deviation_actions: 'deviation_action_id',
  inspection_results: 'inspection_result_id',
  installations: 'installation_id',
  buildings: 'building_id',
  customers: 'customer_id',
  inspection_forms: 'inspection_form_id',
};

/** Signerte URL-er (privat bucket), gyldige i 1 time. */
export function useSignedUrls(attachments: Attachment[] | undefined) {
  const paths = (attachments ?? []).map((a) => a.storage_path).sort();
  return useQuery({
    queryKey: ['signed', paths],
    enabled: paths.length > 0,
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
      if (error) throw new Error(error.message);
      const map: Record<string, string> = {};
      for (const d of data ?? []) if (d.path && d.signedUrl) map[d.path] = d.signedUrl;
      return map;
    },
  });
}

/** Originalbildet (umarkert) som URL, for å markere eller endre markering. */
export async function originalUrl(a: Attachment): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(a.original_path ?? a.storage_path, 600);
  if (error || !data) throw new Error(error?.message ?? 'Fant ikke bildet');
  return data.signedUrl;
}

/** Lagre markert bilde fra nettsiden: ny fil (originalen blir liggende), så metadata. */
export async function saveMarkupWeb(a: Attachment, marked: Blob, markup: Markup): Promise<Attachment> {
  const { blob, width, height } = await compressImage(marked);
  const path = markedPath(a.storage_path);
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
  if (error) throw new Error(`Opplasting feilet: ${error.message}`);
  return updateRow<Attachment>('attachments', a.id, {
    storage_path: path, original_path: a.original_path ?? a.storage_path, annotations: markup,
    mime_type: 'image/jpeg', width, height, size_bytes: blob.size,
  });
}

/** Last opp bilde fra PC: komprimer → fil i storage → metadata-rad (fil før metadata, som i appen). */
export async function uploadPhoto(orgId: string, owner: PhotoOwner, file: File | Blob, kind: Attachment['kind'] = 'foto',
  opts: { caption?: string | null; maxSide?: number } = {}): Promise<Attachment> {
  const id = newId();
  const { blob, width, height } = await compressImage(file, opts.maxSide);
  const path = `${orgId}/${owner.table}/${owner.id}/${id}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
  if (error) throw new Error(`Opplasting feilet: ${error.message}`);
  return insertRow<Attachment>('attachments', orgId, {
    id,
    [ownerColumn[owner.table]]: owner.id,
    ...(owner.table === 'inspection_forms' ? { form_row_id: owner.rowId } : {}),
    kind,
    storage_path: path,
    mime_type: 'image/jpeg',
    width,
    height,
    size_bytes: blob.size,
    taken_at: new Date().toISOString(),
    ...(opts.caption ? { caption: opts.caption } : {}),
  });
}

/**
 * «Last opp fil» på en kontroll: PDF lastes opp uendret, bilder komprimeres.
 * Lagres som vedlegg (kind = dokument) på kontrollen. Filnavnet blir bildeteksten.
 */
export async function uploadDocument(orgId: string, inspectionId: string, file: File): Promise<Attachment> {
  const id = newId();
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  let blob: Blob = file;
  let width: number | null = null;
  let height: number | null = null;
  if (!isPdf) ({ blob, width, height } = await compressImage(file));
  const ext = isPdf ? 'pdf' : 'jpg';
  const mime = isPdf ? 'application/pdf' : 'image/jpeg';
  const path = `${orgId}/inspections/${inspectionId}/${id}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: mime });
  if (error) throw new Error(`Opplasting feilet: ${error.message}`);
  return insertRow<Attachment>('attachments', orgId, {
    id, inspection_id: inspectionId, kind: 'dokument', storage_path: path, mime_type: mime,
    width, height, size_bytes: blob.size, caption: file.name.replace(/\.[^.]+$/, ''),
  });
}

const DOC_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/plain', 'text/csv', 'application/xml', 'text/xml',
  'application/json', 'application/zip', 'application/x-bzip2']);

/**
 * Dokument på et bygg eller en kunde (Dokumenter-fanen). Filen lastes opp uendret, med opprinnelig filnavn.
 * Plantegning som bilde på et bygg lagres som plantegning (komprimert), slik at den kan brukes i appen.
 */
export async function uploadOwnedDocument(orgId: string, owner: { table: 'buildings' | 'customers'; id: string }, file: File,
  category: string, caption: string, planMaxSide: number): Promise<Attachment> {
  if (category === 'Plantegning' && owner.table === 'buildings' && file.type.startsWith('image/')) {
    return uploadPhoto(orgId, owner, file, 'plantegning', { caption, maxSide: planMaxSide });
  }
  const id = newId();
  const ext = (file.name.match(/\.([A-Za-z0-9]{1,8})$/)?.[1] ?? 'bin').toLowerCase();
  const mime = DOC_MIME.has(file.type) ? file.type : 'application/octet-stream';
  const path = `${orgId}/${owner.table}/${owner.id}/${id}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: true, contentType: mime });
  if (error) throw new Error(`Opplasting feilet: ${error.message}`);
  return insertRow<Attachment>('attachments', orgId, {
    id, [ownerColumn[owner.table]]: owner.id, kind: 'dokument', category, file_name: file.name,
    storage_path: path, mime_type: mime, size_bytes: file.size, caption, taken_at: new Date().toISOString(),
  });
}
