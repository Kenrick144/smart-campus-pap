# Estado atual do Smart Campus PAP

**Última atualização:** 30-11-2026  
**Repositório:** `Kenrick144/smart-campus-pap`  
**Objetivo deste ficheiro:** servir como ponto único de situação, para retomar o projeto sem repetir tarefas nem confundir trabalho preparado com trabalho concluído.

## Mapa funcional preliminar

Este é um mapa de módulos baseado no trabalho já identificado. O grafo técnico completo será gerado localmente pelo Graphify e poderá corrigir ou detalhar estas ligações.

```mermaid
flowchart TD
    U[Utilizadores] --> A[Autenticação]
    A --> P[Perfis e permissões]
    P --> H[Horários]
    P --> R[Presenças e justificações]
    P --> C[Computadores]
    H --> D[(Supabase: turmas, disciplinas, professores, salas e horários)]
    R --> E[(Supabase: presenças, justificações e histórico)]
    C --> F[(Supabase: PCs, QR, códigos e reservas)]
    H <--> I[Untis: importação e exportação a integrar]
    A --> S[Microsoft 365 / OneDrive]
```

## Ponto de situação por área

| Área | O que está confirmado | O que falta / estado |
|---|---|---|
| Base e permissões | A aplicação usa Next.js, TypeScript e Supabase Auth/PostgreSQL com RLS. Foram definidos cinco perfis: Aluno, Professor, Funcionário, Administrador Adjunto e Administrador. | Voltar a validar as permissões com sessões reais dos cinco perfis, sem assumir que testes antigos cobrem o código atual. |
| Horários | PR #35 integrada: validações de dados, horário letivo, duração de aula e conflitos. PR #36 integrada: gestão de atribuições professor–disciplina–turma. | Falta confirmar a grelha semanal dedicada, os cenários completos H01–H16 e permissões. A carga semanal final da turma ainda precisa de confirmação; não inventar uma regra de 35 horas. |
| Presenças e justificações | Existe implementação identificada para registo de presenças pelo professor, submissão de justificação pelo aluno e decisão pela Direção/Professor Coordenador. | Testes reais de ponta a ponta e permissões dos cinco perfis por confirmar. Confirmar também histórico e atualização para “Falta justificada”. Não declarar o módulo concluído antes desses testes. |
| Computadores | O módulo foi escolhido como área de trabalho numa fase anterior. | Fazer inventário do estado real dos ficheiros e funcionalidades antes de continuar; não repetir implementação sem verificar o que já existe. |
| Untis | Existe um projeto/repositório separado para a integração Untis. | Manter separado do repositório PAP. Não importar alterações para este projeto sem decisão explícita. |
| Graphify | Configuração e documentação preparadas na PR #37, branch `chore/graphify-integration`. | CI da revisão atual ainda por concluir. A CLI ainda não foi instalada no PC e o grafo real ainda não foi gerado. |

## Alterações Graphify em preparação

PR: https://github.com/Kenrick144/smart-campus-pap/pull/37

- `.graphifyrc` e `.graphifyignore` adicionados.
- `graphify-out/` excluído do Git.
- Instruções em `docs/GRAPHIFY.md`.
- A análise deve ser feita com `--code-only`.
- Não incluir ficheiros `.env`, tokens, credenciais, dados pessoais ou exports.
- A configuração não altera Supabase, dados ou migrations.

## Próximos passos — pela ordem certa

1. Concluir a validação automática da PR #37 e integrá-la em `main` apenas se passar.
2. No PC Windows, dentro da pasta local do repositório, instalar Graphify e gerar o grafo.
3. Rever o grafo real e comparar com este mapa preliminar; atualizar este ficheiro com o que for confirmado no código.
4. Fazer um inventário do módulo Computadores e dos pontos pendentes de Horários e Presenças, sem reimplementar o que já estiver feito.
5. Só depois escolher a próxima tarefa e criar uma PR pequena com testes.

## Regras para evitar repetição e regressões

- Antes de começar uma tarefa, consultar este ficheiro, a branch atual, as PRs abertas e o código existente.
- Não marcar uma funcionalidade como concluída só porque os ficheiros existem; exigir testes adequados.
- Não desenvolver diretamente em `main`; usar branches e PRs.
- Não executar migrations Supabase nem alterar dados de produção sem autorização explícita.
- Depois de cada PR integrada, atualizar a secção da área correspondente com commit/PR e testes confirmados.
- Se algo estiver por confirmar, manter o estado como “por confirmar”; não adivinhar.
