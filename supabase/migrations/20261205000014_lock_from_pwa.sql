-- =============================================================================
-- Mobilappen (PWA i nettleseren) sender "x-ik-client: pwa". Synkede avvik låses
-- for endring fra den, på samme måte som fra Android- og iPhone-appen.
-- =============================================================================

create or replace function public.ik_deviation_lock_from_app()
returns trigger language plpgsql as $$
begin
  if public.ik_request_client() in ('android', 'ios', 'pwa') or public.is_utbedrer() then
    new := jsonb_populate_record(
      new,
      to_jsonb(old) - array['status', 'closed_at', 'closed_by',
                            'client_updated_at', 'updated_at', 'updated_by']
    );
  end if;
  return new;
end;
$$;
