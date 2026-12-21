import { describe, expect, it } from 'vitest';
import { changedFields } from '../drafts';

describe('utkast på avvikssiden', () => {
  const stored = { title: 'A', location: null, status: 'apen' as const, action_text: 'x' };
  it('tar bare med felt brukeren har endret, og aldri status', () => {
    expect(changedFields(stored, { ...stored, location: 'Plan 3', status: 'utbedret' })).toEqual({ location: 'Plan 3' });
  });
  it('tar med felt som er tømt, og skiller ikke mellom null og manglende', () => {
    expect(changedFields(stored, { title: 'A', status: 'apen', action_text: null })).toEqual({ action_text: null });
  });
  it('en endring fra serveren beholdes når utkastet legges oppå', () => {
    const edited = { ...stored, location: 'Plan 3' };
    const synced = { ...stored, action_text: 'fra server' };
    expect({ ...synced, ...changedFields(stored, edited) }).toEqual({ ...synced, location: 'Plan 3' });
  });
});
