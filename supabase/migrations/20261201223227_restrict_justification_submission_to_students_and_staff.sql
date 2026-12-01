-- Impede professores de criar justificações, inclusive através do acesso direto à API do Supabase.
drop policy if exists "justifications_insert_own_or_authorized_staff_teacher"
on public.justificacoes_faltas;

create policy "justifications_insert_student_or_staff_only"
on public.justificacoes_faltas
for insert
to authenticated
with check (
  estado = 'Pendente'
  and decidido_por is null
  and decidido_em is null
  and exists (
    select 1
    from public.presencas p
    join public.users u on u.id = (select auth.uid())
    where p.id = justificacoes_faltas.presenca_id
      and p.aluno_id = justificacoes_faltas.aluno_id
      and p.estado in ('Falta', 'Atraso')
      and u.status = 'Ativo'
      and (
        (u.role = 'Aluno' and p.aluno_id = (select auth.uid()))
        or u.role in ('Administrador', 'Administrador Adjunto', 'Funcionário')
      )
  )
);