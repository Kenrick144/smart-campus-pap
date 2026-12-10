-- Student QR access is the kiosk path. Teachers and staff use institutional
-- Windows sign-in and must not have a temporary student PC code.
begin;

-- Invalidate any still-unused codes issued before the student-only policy.
update public.codigos_temporarios c
set revoked_at = now()
where c.used_at is null
  and c.revoked_at is null
  and exists (
    select 1
    from public.users u
    where u.id = c.user_id
      and (u.role <> 'Aluno' or u.status <> 'Ativo')
  );

create or replace function public.enforce_pc_temporary_code_student_only()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $function$
begin
  if not exists (
    select 1
    from public.users u
    where u.id = new.user_id
      and u.role = 'Aluno'
      and u.status = 'Ativo'
  ) then
    raise exception 'PC_CODES_STUDENT_ONLY' using errcode = 'P0001';
  end if;

  return new;
end;
$function$;

drop trigger if exists pc_temporary_codes_student_only
  on public.codigos_temporarios;

create trigger pc_temporary_codes_student_only
before insert or update of user_id on public.codigos_temporarios
for each row execute function public.enforce_pc_temporary_code_student_only();

revoke all on function public.enforce_pc_temporary_code_student_only()
  from public, anon, authenticated;

commit;
