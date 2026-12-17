create table if not exists public.entidades_ocultas (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  hidden_by uuid not null references auth.users(id) on delete restrict,
  hidden_at timestamptz not null default now(),
  constraint entidades_ocultas_entity_type_check check (entity_type in ('turmas', 'users')),
  constraint entidades_ocultas_entity_unique unique (entity_type, entity_id)
);

create index if not exists entidades_ocultas_entity_type_idx
  on public.entidades_ocultas (entity_type);

alter table public.entidades_ocultas enable row level security;

-- A API usa exclusivamente a service_role; não expor a tabela a anon/authenticated.
grant select, insert, update, delete on public.entidades_ocultas to service_role;

-- A tabela é acedida exclusivamente pela API de servidor com service role.
-- Não criar políticas para acesso direto pelos clientes.
