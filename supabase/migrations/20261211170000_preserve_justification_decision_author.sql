-- Preserve the identity of the staff member who decided an absence justification.
-- Auth account deletion must not null decided_por on an already decided record,
-- because the table invariant requires a decision actor and timestamp.
-- The FK is intentionally restrictive: deactivate accounts instead of deleting
-- users who are referenced by academic decisions/history.

alter table public.justificacoes_faltas
  drop constraint if exists justificacoes_faltas_decidido_por_fkey;

alter table public.justificacoes_faltas
  add constraint justificacoes_faltas_decidido_por_fkey
  foreign key (decidido_por)
  references public.users(id)
  on delete restrict;
