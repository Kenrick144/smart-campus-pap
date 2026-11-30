CREATE OR REPLACE FUNCTION private.registar_historico_justificacao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.justificacoes_faltas_historico
      (justificacao_id, estado_anterior, estado_novo, motivo_decisao, alterado_por)
    VALUES (NEW.id, NULL, NEW.estado, NULL, NEW.aluno_id);
    RETURN NEW;
  END IF;

  IF OLD.estado <> 'Pendente' THEN
    RAISE EXCEPTION 'Uma justificação decidida não pode ser alterada.';
  END IF;

  IF NEW.estado IN ('Aceite', 'Rejeitada') THEN
    INSERT INTO public.justificacoes_faltas_historico
      (justificacao_id, estado_anterior, estado_novo, motivo_decisao, alterado_por)
    VALUES (NEW.id, OLD.estado, NEW.estado, NEW.decisao_motivo, NEW.decidido_por);

    IF NEW.estado = 'Aceite' THEN
      UPDATE public.presencas
      SET estado = 'Falta justificada', updated_at = now()
      WHERE id = NEW.presenca_id
        AND aluno_id = NEW.aluno_id
        AND estado = 'Falta';
      IF NOT FOUND THEN
        RAISE EXCEPTION 'A falta original já não está pendente de justificação.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS justificacoes_faltas_historico_trigger
  ON public.justificacoes_faltas;

CREATE TRIGGER justificacoes_faltas_historico_trigger
AFTER INSERT OR UPDATE ON public.justificacoes_faltas
FOR EACH ROW
EXECUTE FUNCTION private.registar_historico_justificacao();
