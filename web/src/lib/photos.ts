import { useQuery } from '@tanstack/react-query';
import { insertRow, newId } from './db';
import { compressImage } from './images';
import { BUCKET, supabase } from './supabase';
import type { Attachment } from './types';

export type PhotoOwner =
  | { table: 'deviations'; id: string }
  | { table: 'deviation_actions'; id: string }
  | { table: 'inspection_results'; id: string }
  | { table: 'installations'; id: string }
  | { table: 'buildings'; id: string };

const ownerColumn: Record<PhotoOwner['table'], string> = {
  deviations: 'deviation_id',
  deviation_actions: 'deviation_action_id',
  inspection_results: 'inspection_result_id',
  installations: 'installation_id',
  buildings: 'building_id',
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

/** Last opp bilde fra PC: komprimer → fil i storage → metadata-rad (fil før metadata, som i appen). */
export async function uploadPhoto(orgId: string, owner: PhotoOwner, file: File, kind: Attachment['kind'] = 'foto'): Promise<Attachment> {
  const id = newId();
  const { blob, width, height } = await compressImage(file);
  const path = `${orgId}/${owner.table}/${owner.id}/${id}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
  if (error) throw new Error(`Opplasting feilet: ${error.message}`);
  return insertRow<Attachment>('attachments', orgId, {
    id,
    [ownerColumn[owner.table]]: owner.id,
    kind,
    storage_path: path,
    mime_type: 'image/jpeg',
    width,
    height,
    size_bytes: blob.size,
    taken_at: new Date().toISOString(),
  });
}
