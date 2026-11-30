-- Integridade e desempenho da importação de horários Untis.
-- A tabela horarios já existe; esta migração apenas restringe dias letivos
-- a segunda-sexta e acelera verificações de sobreposição por recurso.

alter table public.horarios
  drop constraint if exists horarios_dia_semana_check;

alter table public.horarios
  add constraint horarios_dia_semana_check
  check (dia_semana between 1 and 5);

create index if not exists horarios_turma_dia_intervalo_idx
  on public.horarios (turma_id, dia_semana, hora_inicio, hora_fim);

create index if not exists horarios_professor_dia_intervalo_idx
  on public.horarios (professor_id, dia_semana, hora_inicio, hora_fim);

create index if not exists horarios_sala_dia_intervalo_idx
  on public.horarios (sala_id, dia_semana, hora_inicio, hora_fim);
