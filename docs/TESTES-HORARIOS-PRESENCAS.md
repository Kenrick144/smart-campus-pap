# Plano de testes — Horários e Presenças

Este plano é para executar depois de existirem associações professor–disciplina–turma e horários de teste reais. Não criar dados de teste na base de dados de produção.

## 1. Pré-requisitos

- [ ] Ano letivo de teste ativo.
- [ ] Turma ativa com pelo menos uma disciplina ativa.
- [ ] Professor com conta e situação profissional ativas.
- [ ] Professor associado à disciplina específica da turma em `professores_disciplinas_turmas`.
- [ ] Sala ativa.
- [ ] Alunos com inscrição ativa na turma (`alunos_turmas.data_fim IS NULL`).
- [ ] Contas de teste para Administrador, Administrador Adjunto, Professor, Aluno e Funcionário.

**Bloqueio conhecido:** a leitura mais recente da base de dados encontrou zero associações em `professores_disciplinas_turmas`. Sem essa associação, a criação de horários é corretamente recusada. Configurar a associação antes dos testes de criação.

## 2. Testes de criação de horários

| ID | Cenário | Resultado esperado |
|---|---|---|
| H01 | Criar aula de segunda a sexta, 50 minutos, dentro de 08:15–17:45, com turma/disciplina/professor/sala válidos | Guardar com sucesso |
| H02 | Tentar sábado ou domingo | Recusar |
| H03 | Início antes das 08:15 | Recusar |
| H04 | Fim depois das 17:45 | Recusar |
| H05 | Duração diferente de 50 minutos | Recusar |
| H06 | Hora de fim anterior ou igual à hora de início | Recusar |
| H07 | Disciplina pertencente a outra turma | Recusar |
| H08 | Professor sem associação à disciplina/turma | Recusar |
| H09 | Professor inativo ou conta inativa | Recusar |
| H10 | Sala inativa | Recusar |
| H11 | Mesmo professor em duas aulas sobrepostas | Recusar conflito |
| H12 | Mesma turma em duas aulas sobrepostas | Recusar conflito |
| H13 | Mesma sala em duas aulas sobrepostas | Recusar conflito |
| H14 | Aulas consecutivas sem sobreposição (ex.: 08:15–09:05 e 09:05–09:55) | Permitir |
| H15 | Editar um horário sem alterar o seu intervalo | Permitir, sem conflito consigo próprio |
| H16 | Editar horário para intervalo ocupado por outro registo | Recusar conflito |

## 3. Testes de permissões e visualização

- [ ] Administrador: criar, consultar e editar horários.
- [ ] Administrador Adjunto: criar, consultar e editar horários.
- [ ] Professor: consultar apenas os seus horários.
- [ ] Aluno: consultar apenas horários das suas turmas.
- [ ] Funcionário: consulta sem permissões de escrita.
- [ ] Tentativa de escrita direta por Professor, Aluno ou Funcionário: recusar no servidor.

## 4. Testes de Presenças após criar horários

- [ ] Professor regista Presente, Falta e Atraso para aluno inscrito na turma.
- [ ] Professor não consegue registar presença num horário de outro professor.
- [ ] Professor não consegue registar presença para aluno de outra turma.
- [ ] Impedir registo duplicado do mesmo aluno/horário/data.
- [ ] Aluno consulta apenas as próprias presenças.
- [ ] Aluno submete justificação de uma falta.
- [ ] Professor Coordenador ou direção autorizada decide a justificação.
- [ ] Justificação aceite atualiza o estado para Falta justificada e mantém o histórico.
- [ ] Funcionário consulta apenas os dados mínimos autorizados.

## 5. Evidências a recolher

Para cada teste, registar: ID, conta/perfil utilizado, dados do horário, resultado observado, resultado esperado e captura de ecrã ou mensagem de erro. Não usar dados pessoais reais de alunos nas evidências partilhadas.

## 6. Critério de conclusão

Horários só fica validado depois de H01–H16 e dos testes de permissões passarem. Presenças só fica validado depois dos testes da secção 4 passarem com horários e alunos de teste reais.
