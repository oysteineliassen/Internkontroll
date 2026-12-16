-- =============================================================================
-- Avvik kan endres fra mobilappen (PWA) også etter synk.
-- Appen ble endret 06.12.2026 slik at synkede avvik kan redigeres, men serveren
-- beholdt låsen for «x-ik-client: pwa» og forkastet endringene stille (alt unntatt
-- status). Nå låses bare:
--   - utbedrer (kan bare endre status, som før)
--   - de avviklede Android-/iPhone-appene (android/ios)
-- Tilgang styres fortsatt av RLS. Konflikter løses som før med last-write-wins.
-- =============================================================================
create or replace function public.ik_deviation_lock_from_app()
returns trigger language plpgsql as $$
begin
  if public.ik_request_client() in ('android', 'ios') or public.is_utbedrer() then
    new := jsonb_populate_record(
      new,
      to_jsonb(old) - array['status', 'closed_at', 'closed_by',
                            'client_updated_at', 'updated_at', 'updated_by']
    );
  end if;
  return new;
end;
$$;
