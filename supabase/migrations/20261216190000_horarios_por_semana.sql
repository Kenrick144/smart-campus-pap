-- Horários passam a pertencer a uma semana letiva concreta.
-- Os registos já existentes correspondem à semana de 14–18/12/2026,
-- que deve ser preservada; não são copiados para as restantes semanas.
ALTER TABLE public.horarios
  ADD COLUMN IF NOT EXISTS semana_inicio date;

UPDATE public.horarios
SET semana_inicio = DATE '2026-12-14'
WHERE semana_inicio IS NULL;

ALTER TABLE public.horarios
  ALTER COLUMN semana_inicio SET NOT NULL;

ALTER TABLE public.horarios
  ADD CONSTRAINT horarios_semana_inicio_segunda_check
  CHECK (EXTRACT(ISODOW FROM semana_inicio) = 1);

CREATE INDEX IF NOT EXISTS horarios_semana_inicio_idx
  ON public.horarios (semana_inicio, dia_semana, hora_inicio);
