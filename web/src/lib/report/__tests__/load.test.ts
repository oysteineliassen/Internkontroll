import { describe, expect, it } from 'vitest';
import type { Deviation, Inspection } from '../../types';
import { loadReportData, type ReportSource } from '../load';

const insp = (id: string, completed_at: string | null, status = 'fullfort') =>
  ({ id, org_id: 'o', installation_id: 'i', status, completed_at, started_at: completed_at, created_at: completed_at, title: id, deleted_at: null, performed_by: null }) as unknown as Inspection;
const closed = (id: string, closed_at: string) =>
  ({ id, inspection_id: 'gammel', installation_id: 'i', number: 1, title: id, kind: 'avvik', status: 'utbedret', created_at: '2023-01-01T00:00:00Z', closed_at, deleted_at: null }) as unknown as Deviation;

const all = [insp('k23', '2023-03-01T12:00:00.000Z'), insp('k24', '2024-03-01T12:00:00.000Z'), insp('k25', '2025-03-01T12:00:00.000Z')];
const devs = [closed('før', '2023-02-01T00:00:00Z'), closed('i24', '2023-09-01T00:00:00Z'), closed('i25', '2024-09-01T00:00:00Z')];
const source = {
  inspection: async (id: string) => all.find((k) => k.id === id)!,
  installation: async () => ({ id: 'i', name: 'Anlegg', discipline: 'brannalarm', building_id: 'b', buildings: null }),
  organization: async () => ({ id: 'o', name: 'Firma' }), customer: async () => null, building: async () => ({ id: 'b', name: 'Bygg' }),
  results: async () => [], profiles: async () => [], deviationsForInstallation: async () => devs, measurements: async () => [],
  inspectionsOn: async () => all, resultsOf: async () => [], actions: async () => [], attachments: async () => [], cover: async () => null,
  forms: async () => [], formsByIds: async () => [], tenants: async () => [], documents: async () => [], image: async () => null, logo: async () => null,
} as unknown as ReportSource;

describe('rapportdata', () => {
  it('«Utbedret siden forrige kontroll» regnes fra kontrollen før denne, også når det finnes nyere kontroller', async () => {
    const titles = async (id: string) => (await loadReportData(id, source)).recentlyClosed?.map((d) => d.title);
    expect(await titles('k24')).toEqual(['i24']);
    expect(await titles('k25')).toEqual(['i25']);
  });
});
