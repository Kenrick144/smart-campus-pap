-- Protect equipment inventory when a room is deleted and keep updated_at current.
-- Equipment must be moved or explicitly removed before its room can be deleted.

ALTER TABLE public.equipamentos
  DROP CONSTRAINT IF EXISTS equipamentos_sala_id_fkey;

ALTER TABLE public.equipamentos
  ADD CONSTRAINT equipamentos_sala_id_fkey
  FOREIGN KEY (sala_id)
  REFERENCES public.salas(id)
  ON DELETE RESTRICT;

CREATE OR REPLACE FUNCTION public.set_equipamentos_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS equipamentos_set_updated_at ON public.equipamentos;

CREATE TRIGGER equipamentos_set_updated_at
BEFORE UPDATE ON public.equipamentos
FOR EACH ROW
EXECUTE FUNCTION public.set_equipamentos_updated_at();
