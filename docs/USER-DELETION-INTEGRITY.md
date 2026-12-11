# Integridade da eliminação de utilizadores

## Causa confirmada em produção

O log de Auth de 11-12-2026 registou `SQLSTATE 23514` ao apagar um utilizador que tinha decidido uma justificação. A FK `justificacoes_faltas.decidido_por` usava `ON DELETE SET NULL`, mas a constraint `justificacoes_faltas_decisao_consistente` exige que decisões `Aceite`/`Rejeitada` mantenham `decidido_por` e `decidido_em` preenchidos.

## Correção proposta nesta branch

- Trocar a FK `decidido_por` para `ON DELETE RESTRICT`, preservando a autoria e o histórico.
- O utilizador referenciado deve ser desativado (`status = 'Inativo'`) e não eliminado fisicamente enquanto houver decisões associadas.
- Não é aplicada qualquer migration a produção nesta branch.

## Verificação

A migration deve ser testada em ambiente isolado e a rota DELETE deve devolver uma mensagem clara para contas com decisões/histórico, antes de qualquer deploy.

## Migration

```sql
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
```

## Limitações de validação

Não foi possível executar TypeScript/ESLint/Build neste ambiente. A branch deve permanecer separada de `main` até CI e teste funcional passarem.