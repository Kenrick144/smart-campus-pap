-- Smart Campus: alinhar RLS de presenças, justificações e histórico às regras aprovadas.
-- O Diretor de Turma é identificado por turmas.professor_coordenador_id.
-- O estado "Falta justificada" já existe no CHECK de public.presencas.

-- PRESENCAS
drop policy if exists "presencas_professor_insert_assigned" on public.presencas;
drop policy if exists "presencas_professor_select_assigned" on public.presencas;
drop policy if exists "presencas_professor_update_assigned" on public.presencas;
drop policy if exists "presencas_select_admin" on public.presencas;
drop policy if exists "presencas_select_coordenador" on public.presencas;
drop policy if exists "presencas_select_funcionario" on public.presencas;
drop policy if exists "presencas_select_own" on public.presencas;

create policy "attendance_select_authorized_scope"
on public.presencas for select to authenticated
using (
  aluno_id = (select auth.uid())
  or exists (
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
);

create policy "attendance_insert_staff_or_assigned_teacher"
on public.presencas for insert to authenticated
with check (
  exists (
    select 1 from public.users u
    where u.id = (select auth.uid()) and u.status = 'Ativo'
      and u.role in ('Administrador', 'Administrador Adjunto', 'Funcionário')
  )
  or exists (
    select 1 from public.horarios h
    join public.turmas t on t.id = h.turma_id
    join public.alunos_turmas at on at.turma_id = h.turma_id
    join public.users u on u.id = (select auth.uid())
    where h.id = presencas.horario_id and at.aluno_id = presencas.aluno_id
      and at.data_fim is null and u.status = 'Ativo' and u.role = 'Professor'
      and (h.professor_id = (select auth.uid()) or t.professor_coordenador_id = (select auth.uid()))
  )
);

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
    select 1 from public.users u
    where u.id = (select auth.uid()) and u.status = 'Ativo'
      and u.role in ('Administrador', 'Administrador Adjunto', 'Funcionário')
  )
  or exists (
    select 1 from public.horarios h
    join public.turmas t on t.id = h.turma_id
    join public.alunos_turmas at on at.turma_id = h.turma_id
    join public.users u on u.id = (select auth.uid())
    where h.id = presencas.horario_id and at.aluno_id = presencas.aluno_id
      and at.data_fim is null and u.status = 'Ativo' and u.role = 'Professor'
      and (h.professor_id = (select auth.uid()) or t.professor_coordenador_id = (select auth.uid()))
  )
);

-- JUSTIFICACOES
drop policy if exists "justificacoes_aluno_insert_own" on public.justificacoes_faltas;
drop policy if exists "justificacoes_aluno_select_own" on public.justificacoes_faltas;
drop policy if exists "justificacoes_coordenador_select" on public.justificacoes_faltas;
drop policy if exists "justificacoes_staff_decide" on public.justificacoes_faltas;
drop policy if exists "justificacoes_staff_select" on public.justificacoes_faltas;

create policy "justifications_select_own_staff_teacher_or_director"
on public.justificacoes_faltas for select to authenticated
using (
  aluno_id = (select auth.uid())
  or exists (
    select 1 from public.users u
    where u.id = (select auth.uid()) and u.status = 'Ativo'
      and u.role in ('Administrador', 'Administrador Adjunto', 'Funcionário')
  )
  or exists (
    select 1 from public.presencas p
    join public.horarios h on h.id = p.horario_id
    join public.turmas t on t.id = h.turma_id
    join public.users u on u.id = (select auth.uid())
    where p.id = justificacoes_faltas.presenca_id and u.status = 'Ativo'
      and u.role = 'Professor'
      and (h.professor_id = (select auth.uid()) or t.professor_coordenador_id = (select auth.uid()))
  )
);

create policy "justifications_insert_own_or_authorized_staff_teacher"
on public.justificacoes_faltas for insert to authenticated
with check (
  estado = 'Pendente' and decidido_por is null and decidido_em is null
  and exists (
    select 1 from public.presencas p
    join public.horarios h on h.id = p.horario_id
    join public.turmas t on t.id = h.turma_id
    join public.users u on u.id = (select auth.uid())
    where p.id = justificacoes_faltas.presenca_id and p.aluno_id = justificacoes_faltas.aluno_id
      and p.estado in ('Falta', 'Atraso') and u.status = 'Ativo'
      and (
        (u.role = 'Aluno' and p.aluno_id = (select auth.uid()))
        or (u.role = 'Professor' and (h.professor_id = (select auth.uid()) or t.professor_coordenador_id = (select auth.uid())))
        or u.role in ('Administrador', 'Administrador Adjunto', 'Funcionário')
      )
  )
);

create policy "justifications_update_director_of_class_only"
on public.justificacoes_faltas for update to authenticated
using (
  estado = 'Pendente'
  and exists (
    select 1 from public.presencas p
    join public.horarios h on h.id = p.horario_id
    join public.turmas t on t.id = h.turma_id
    join public.users u on u.id = (select auth.uid())
    where p.id = justificacoes_faltas.presenca_id
      and t.professor_coordenador_id = (select auth.uid())
      and u.status = 'Ativo' and u.role = 'Professor'
  )
)
with check (
  estado in ('Aceite', 'Rejeitada')
  and decidido_por = (select auth.uid()) and decidido_em is not null
  and exists (
    select 1 from public.presencas p
    join public.horarios h on h.id = p.horario_id
    join public.turmas t on t.id = h.turma_id
    join public.users u on u.id = (select auth.uid())
    where p.id = justificacoes_faltas.presenca_id
      and t.professor_coordenador_id = (select auth.uid())
      and u.status = 'Ativo' and u.role = 'Professor'
  )
);

-- HISTORICO
drop policy if exists "justificacoes_historico_select_coordenador" on public.justificacoes_faltas_historico;
drop policy if exists "justificacoes_historico_select_own" on public.justificacoes_faltas_historico;
drop policy if exists "justificacoes_historico_select_staff" on public.justificacoes_faltas_historico;
drop policy if exists "justificacoes_historico_select_teacher" on public.justificacoes_faltas_historico;

create policy "justification_history_select_scoped"
on public.justificacoes_faltas_historico for select to authenticated
using (
  exists (
    select 1 from public.justificacoes_faltas j
    where j.id = justificacoes_faltas_historico.justificacao_id and j.aluno_id = (select auth.uid())
  )
  or exists (
    select 1 from public.users u
    where u.id = (select auth.uid()) and u.status = 'Ativo'
      and u.role in ('Administrador', 'Administrador Adjunto', 'Funcionário')
  )
  or exists (
    select 1 from public.justificacoes_faltas j
    join public.presencas p on p.id = j.presenca_id
    join public.horarios h on h.id = p.horario_id
    join public.turmas t on t.id = h.turma_id
    join public.users u on u.id = (select auth.uid())
    where j.id = justificacoes_faltas_historico.justificacao_id
      and u.status = 'Ativo' and u.role = 'Professor'
      and (h.professor_id = (select auth.uid()) or t.professor_coordenador_id = (select auth.uid()))
  )
);

create policy "justification_history_insert_director_only"
on public.justificacoes_faltas_historico for insert to authenticated
with check (
  alterado_por = (select auth.uid())
  and exists (
    select 1 from public.justificacoes_faltas j
    join public.presencas p on p.id = j.presenca_id
    join public.horarios h on h.id = p.horario_id
    join public.turmas t on t.id = h.turma_id
    join public.users u on u.id = (select auth.uid())
    where j.id = justificacoes_faltas_historico.justificacao_id
      and j.estado in ('Aceite', 'Rejeitada')
      and t.professor_coordenador_id = (select auth.uid())
      and u.status = 'Ativo' and u.role = 'Professor'
  )
);
