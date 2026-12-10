-- Teacher subject qualifications and one responsible teacher per class-subject.
-- Feature branch migration. Not applied to production.

create table if not exists public.professores_disciplinas (
  id uuid primary key default gen_random_uuid(),
  professor_id uuid not null references public.professores(id) on delete cascade,
  disciplina_id uuid not null references public.disciplinas(id) on delete restrict,
  estado text not null default 'Ativo' check (estado in ('Ativo', 'Inativo')),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint professores_disciplinas_professor_disciplina_key unique (professor_id, disciplina_id)
);

create index if not exists professores_disciplinas_disciplina_estado_idx
  on public.professores_disciplinas (disciplina_id, estado);

create or replace function public.set_professores_disciplinas_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists professores_disciplinas_set_updated_at on public.professores_disciplinas;
create trigger professores_disciplinas_set_updated_at
before update on public.professores_disciplinas
for each row execute function public.set_professores_disciplinas_updated_at();

alter table public.professores_disciplinas enable row level security;
revoke all on public.professores_disciplinas from anon, authenticated;
grant all on public.professores_disciplinas to service_role;

do $$
begin
  if exists (
    select 1 from public.professores_disciplinas_turmas
    group by disciplina_turma_id having count(*) > 1
  ) then
    raise exception 'Existem disciplinas-turma com mais de um docente. Resolver manualmente antes de aplicar a restrição.';
  end if;
end;
$$;

create unique index if not exists professores_disciplinas_turmas_disciplina_turma_unique
  on public.professores_disciplinas_turmas (disciplina_turma_id);
