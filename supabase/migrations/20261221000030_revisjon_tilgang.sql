-- =============================================================================
-- Revisjon 2026-12-06 (audit/findings.json):
--  F1  Ordre kan bare opprettes/flyttes til bygg innenfor brukerens tilgang.
--      «Tildelt meg / laget av meg» gir fortsatt innsyn i egne ordre (lesing), men ikke skriving utenfor tilgangen.
--  F3  Forvalter ser bare interne brukere (og seg selv) – aldri eksterne brukere eller andre forvaltere.
-- =============================================================================

drop policy if exists work_orders_scope on public.work_orders;
create policy work_orders_scope on public.work_orders as restrictive for all to authenticated
  using (public.ik_unscoped()
         or building_id in (select public.ik_scope_building_ids())
         or assignee_id = auth.uid() or created_by = auth.uid())
  with check (public.ik_unscoped()
              or building_id in (select public.ik_scope_building_ids())
              or (building_id is null and (assignee_id = auth.uid() or created_by = auth.uid())));

drop policy if exists profiles_select_forvalter on public.profiles;
create policy profiles_select_forvalter on public.profiles for select to authenticated
  using (org_id = public.auth_org_id() and public.is_forvalter()
         and (id = auth.uid() or (user_type = 'intern' and role <> 'forvalter')));
