-- Tighten presence write policies: every inserted/updated row must match an active student membership in the schedule's class.
drop policy if exists "attendance_insert_staff_or_assigned_teacher" on public.presencas;
create policy "attendance_insert_staff_or_assigned_teacher"
on public.presencas for insert to authenticated
with check (
  exists (
    select 1
    from public.horarios h
    join public.alunos_turmas at on at.turma_id = h.turma_id
    where h.id = presencas.horario_id
      and at.aluno_id = presencas.aluno_id
      and at.data_fim is null
  )
  and (
    exists (
      select 1 from public.users u
      where u.id = (select auth.uid()) and u.status = 'Ativo'
        and u.role in ('Administrador', 'Administrador Adjunto', 'Funcionário')
    )
    or exists (
      select 1
      from public.horarios h
      join public.turmas t on t.id = h.turma_id
      join public.users u on u.id = (select auth.uid())
      where h.id = presencas.horario_id and u.status = 'Ativo' and u.role = 'Professor'
        and (h.professor_id = (select auth.uid()) or t.professor_coordenador_id = (select auth.uid()))
    )
  )
);

drop policy if exists "attendance_update_staff_or_assigned_teacher" on public.presencas;
create policy "attendance_update_staff_or_assigned_teacher"
on public.presencas for update to authenticated
using (
  exists (
    select 1 from public.users u
    where u.id = (select auth.uid()) and u.status = 'Ativo'
      and u.role in ('Administrador', 'Administrador Adjunto', 'Funcionário')
  )
  or exists (
    select 1 from public.horarios h
    join public.turmas t on t.id = h.turma_id
    join public.users u on u.id = (select auth.uid())
    where h.id = presencas.horario_id and u.status = 'Ativo' and u.role = 'Professor'
      and (h.professor_id = (select auth.uid()) or t.professor_coordenador_id = (select auth.uid()))
  )
)
with check (
  exists (
    select 1
    from public.horarios h
    join public.alunos_turmas at on at.turma_id = h.turma_id
    where h.id = presencas.horario_id
      and at.aluno_id = presencas.aluno_id
      and at.data_fim is null
  )
  and (
    exists (
      select 1 from public.users u
      where u.id = (select auth.uid()) and u.status = 'Ativo'
        and u.role in ('Administrador', 'Administrador Adjunto', 'Funcionário')
    )
    or exists (
      select 1
      from public.horarios h
      join public.turmas t on t.id = h.turma_id
      join public.users u on u.id = (select auth.uid())
      where h.id = presencas.horario_id and u.status = 'Ativo' and u.role = 'Professor'
        and (h.professor_id = (select auth.uid()) or t.professor_coordenador_id = (select auth.uid()))
    )
  )
);
