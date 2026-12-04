# Atribuição de Docentes — proposta funcional e técnica

## 1. Objetivo

Evoluir o módulo existente para um fluxo pedagógico centrado em **Turma → Disciplina → Docente**. A Direção Pedagógica deve conseguir ver a matriz curricular de uma turma, identificar disciplinas pendentes, atribuir ou substituir o docente responsável e acompanhar a distribuição por professor.

Esta proposta é para implementação na branch `feature/atribuicoes-docentes-por-turma`. Não autoriza alterações à `main`, nem aplicação de migrações em produção.

## 2. Auditoria do modelo atual

O Smart Campus já possui:

- `turmas`, com `ano_letivo_id` e estado;
- `anos_letivos`, com indicador `ativo`;
- `disciplinas`;
- `disciplinas_turmas`, que representa a disciplina incluída numa turma e contém `carga_horaria_semanal` e `ativa`;
- `professores` e `users`, com estados profissionais e de conta;
- `professores_disciplinas_turmas`, que liga `professor_id` a `disciplina_turma_id`;
- `professores_turmas`, relação separada entre professor e turma;
- `horarios`, que referencia turma, disciplina da turma e professor.

A API já expõe `/atribuicoes`, valida professor ativo, conta ativa, disciplina-turma ativa e duplicação do mesmo par professor/disciplina-turma. A autorização de escrita está limitada a Administrador e Administrador Adjunto.

### Limitações identificadas

1. A listagem atual parte das atribuições já existentes. Não apresenta naturalmente todas as disciplinas da turma com estado pendente.
2. A restrição atual é `UNIQUE (professor_id, disciplina_turma_id)`. Impede repetir o mesmo professor na mesma disciplina/turma, mas não impede dois professores diferentes para a mesma disciplina/turma.
3. Não foi identificada uma tabela própria de habilitações/qualificações professor-disciplina. A tabela `professores_disciplinas_turmas` representa atribuições concretas, não deve ser interpretada como catálogo de habilitações.
4. Não existe, no modelo inspecionado, histórico completo de substituições com utilizador que executou a alteração.
5. O ano letivo pode ser obtido pela turma através de `turmas.ano_letivo_id`; não deve ser duplicado na atribuição sem uma necessidade funcional e de integridade demonstrada.

Na consulta de auditoria, a tabela de atribuições tinha 2 registos, sem mais do que uma atribuição por `disciplina_turma_id`. O esquema de produção tinha a constraint `UNIQUE (professor_id, disciplina_turma_id)`.

## 3. UX proposta

### Página: Académico → Atribuição de Docentes

A página terá dois modos principais:

- **Por turma** (vista principal): selecionar ano letivo e turma; apresentar todas as disciplinas ativas da turma, docente atual, estado e carga horária semanal.
- **Por docente**: selecionar professor e consultar disciplinas/turmas atribuídas, total de turmas e carga horária semanal calculada a partir de `disciplinas_turmas.carga_horaria_semanal` ou, quando aplicável, dos blocos de horário.

Indicadores no modo turma:

- disciplinas atribuídas;
- disciplinas pendentes;
- percentagem de conclusão.

Cada linha apresenta disciplina, carga horária, docente selecionado e estado. Ações: guardar alterações, limpar seleção e consultar histórico. Guardar deve apresentar um resumo das alterações antes de confirmar quando houver várias mudanças.

### Atribuição em massa

Fluxo: escolher ano letivo, disciplina e docente; selecionar várias turmas que contenham essa disciplina; validar todas as linhas; apresentar conflitos/itens ignorados; confirmar uma única operação lógica. A operação deve ser idempotente e nunca criar duplicados.

## 4. Regras de negócio

1. Cada registo ativo de `disciplinas_turmas` pode ter no máximo um docente responsável.
2. Um professor pode estar atribuído a várias disciplinas/turmas.
3. Não aceitar contas inativas nem professores com `professional_status` diferente de `Ativo`.
4. Só permitir atribuir a disciplinas-turma ativas e turmas ativas do ano letivo selecionado.
5. A atribuição deve ser única por `disciplina_turma_id`; ao substituir docente, atualizar a atribuição existente em vez de inserir outra.
6. Atribuição repetida do mesmo docente deve ser tratada como operação sem alteração, não como erro nem duplicação.
7. A API deve validar todas as regras no servidor; a interface não é uma fronteira de segurança.
8. Atribuições já usadas em horários não podem ser apagadas/substituídas silenciosamente. Antes da alteração, identificar horários dependentes e exigir decisão explícita ou bloquear com mensagem clara.
9. Guardar utilizador executor, data, operação, professor anterior/novo e disciplina-turma afetada no histórico.
10. O ano letivo é derivado da turma. A consulta deve filtrar por `turmas.ano_letivo_id`.

## 5. Habilitações docentes — decisão necessária

O esquema identificado não contém uma relação de qualificações professor-disciplina independente das atribuições. Por isso, não é seguro filtrar “docentes habilitados” usando `professores_disciplinas_turmas`: isso criaria uma dependência circular, pois a tabela já representa a atribuição que estamos a tentar criar.

Proposta: criar, após validação funcional, uma tabela de catálogo `professores_disciplinas` (ou nome institucional equivalente), com:
- `id`;
- `professor_id` FK para `professores`;
- `disciplina_id` FK para `disciplinas`;
- `created_at`, `created_by`;
- constraint única `(professor_id, disciplina_id)`.

Esta tabela só deve ser criada se a escola confirmar que existe e mantém formalmente essa informação. Até lá, a interface pode apresentar professores ativos, mas não deve afirmar que estão “habilitados”; deve identificá-los como “docentes ativos disponíveis”.

## 6. Modelo de dados recomendado

### Manter a tabela de atribuições existente

Manter `professores_disciplinas_turmas` como fonte operacional, evitando uma segunda tabela `teacher_assignments` que duplicaria a mesma relação.

Depois de uma verificação de dados e revisão da migração, reforçar a regra de um único responsável com índice/constraint única em `disciplina_turma_id`. Antes de aplicar, verificar e resolver eventuais duplicados; nunca apagar dados automaticamente.

### Histórico

Criar tabela própria, por exemplo `historico_atribuicoes_docentes`, com:
- `id`;
- `disciplina_turma_id`;
- `professor_anterior_id` (nullable);
- `professor_novo_id` (nullable para remoção);
- `acao` (criação, substituição, remoção);
- `executado_por`;
- `created_at`;
- `observacao` (opcional).

O histórico deve ser append-only para os perfis da aplicação. O registo do histórico e a alteração da atribuição devem ocorrer na mesma transação, idealmente numa função SQL/RPC ou endpoint transacional.

## 7. APIs propostas

- `GET /api/academic/teacher-assignments?academicYearId=...&classId=...`: matriz completa da turma, incluindo disciplinas pendentes, docente atribuído, carga horária e estado.
- `PUT /api/academic/teacher-assignments`: guardar um conjunto de alterações para uma turma, com validação completa e resposta por disciplina.
- `POST /api/academic/teacher-assignments/bulk`: atribuir disciplina/docente a várias turmas.
- `GET /api/academic/teachers/:teacherId/assignments`: vista por docente e resumo de carga horária.
- `GET /api/academic/teacher-assignments/:id/history`: histórico da atribuição.

A implementação pode adaptar estes contratos ao padrão de rotas já usado no repositório, sem criar endpoints redundantes se o endpoint atual puder ser estendido com segurança.

## 8. Integração com horários e carga horária

- Os horários continuam a referenciar `disciplina_turma_id` e `professor_id`.
- Ao criar/editar um horário, o professor escolhido tem de corresponder à atribuição ativa daquela disciplina-turma.
- Ao substituir um docente, verificar os horários já existentes para essa disciplina-turma. Não reatribuir horários automaticamente sem confirmação.
- Carga horária pedagógica: somar `carga_horaria_semanal` das disciplinas-turma atribuídas ao professor.
- Carga horária efetivamente calendarizada: somar duração dos blocos em `horarios`. Mostrar separadamente os dois valores para evitar confundir carga curricular com horas já distribuídas.

## 9. Permissões

- Administrador e Administrador Adjunto: consultar, atribuir, substituir, atribuir em massa e consultar histórico.
- Professor: apenas consultar as próprias atribuições, se a política do produto assim o permitir; não gerir atribuições.
- Funcionário e Aluno: sem acesso à gestão de atribuições.
- Todas as verificações devem existir na API e, quando aplicável, em RLS.

## 10. Casos de teste

- turma sem disciplinas;
- turma com todas as disciplinas pendentes;
- turma parcialmente atribuída;
- turma totalmente atribuída;
- atribuição individual e substituição;
- impedir dois docentes na mesma disciplina-turma;
- impedir docente inativo ou conta inativa;
- filtrar por ano letivo;
- atribuição em massa com turmas válidas e inválidas;
- repetição idempotente da mesma operação;
- substituição com horários associados;
- histórico com executor e valores anterior/novo;
- permissões dos cinco perfis;
- consistência entre atribuições e horários.

## 11. Plano de implementação na branch

1. Confirmar o esquema, estados e dados reais sem os alterar.
2. Definir o catálogo de habilitações com a Direção Pedagógica.
3. Implementar endpoint de matriz turma-disciplina-docente e validação no servidor.
4. Criar interface principal por turma e indicadores.
5. Implementar edição em lote e atribuição em massa.
6. Implementar histórico e vista por docente.
7. Integrar validações com horários e carga horária.
8. Testar build, permissões e cenários de regressão.
9. Preparar PR para revisão. Não fazer merge nem aplicar migrações em produção sem autorização explícita.

## 12. Fora do âmbito desta primeira entrega

- atribuição automática baseada em IA;
- otimização automática de distribuição de carga;
- alterações automáticas aos horários existentes;
- migrações em produção sem revisão e autorização.

