-- Temporary, teacher-controlled attendance QR sessions.
-- Intentionally not applied to Supabase in this implementation pass.
create table if not exists public.presencas_qr_sessoes (
  id uuid primary key default gen_random_uuid(),
  horario_id uuid not null references public.horarios(id) on delete cascade,
  professor_id uuid not null references public.users(id) on delete restrict,
  token_hash text not null,
  token_expires_at timestamptz not null,
  expires_at timestamptz not null,
  estado text not null default 'Ativa' check (estado in ('Ativa','Encerrada')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists presencas_qr_sessoes_professor_active_idx
  on public.presencas_qr_sessoes (professor_id, estado, expires_at);
create index if not exists presencas_qr_sessoes_schedule_active_idx
  on public.presencas_qr_sessoes (horario_id, estado, expires_at);
alter table public.presencas_qr_sessoes enable row level security;
revoke all on table public.presencas_qr_sessoes from anon, authenticated;
