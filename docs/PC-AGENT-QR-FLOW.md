# PC Agent — QR permanente e autorização por computador

## QR permanente

Cada registo em `public.computadores` recebe um `qr_public_id` UUID aleatório, único e sem significado operacional. O QR impresso aponta para:

`https://<dominio-da-escola>/pc/<qr_public_id>`

O identificador é público e apenas localiza o computador. Não é token de autenticação, não inicia sessões e não deve conter credenciais.

API de consulta pública:
- `GET /api/pc/lookup/{qrPublicId}`
- Devolve nome, sala, estado de inventário e se o computador está operacional.
- Não devolve UUID interno, email, utilizador atual, segredo de dispositivo ou informação de sessão.

## Emissão de código

O utilizador autentica-se primeiro no Smart Campus com Supabase Auth. O cliente envia:
- `Authorization: Bearer <access_token>`
- `POST /api/pc/codes`
- JSON: `{ "qr_public_id": "<uuid do QR>" }`

O servidor:
1. valida o token com `auth.getUser`;
2. consulta `public.users` e confirma estado Ativo e perfil Aluno. Professores e funcionários não emitem códigos: usam a entrada Windows institucional normal;
3. resolve o QR para o registo `computadores` e exige estado Operacional;
4. gera código aleatório de seis dígitos e guarda apenas SHA-256;
5. chama `issue_pc_temporary_code`, que faz rate limit (5 por 15 minutos), valida a elegibilidade e grava o código associado ao `computador_id`, com validade de 600 segundos.

O código é apresentado uma única vez. Nunca é escrito em logs. Funcionário não tem acesso a esta operação porque a sua permissão no módulo é de leitura.

## Validação pelo agente

`POST /api/pc/agent/start` recebe `computer_id` e código, mais a credencial do agente em `x-pc-agent-key`. O servidor envia apenas hashes para `pc_agent_start_session_guarded`. A função protegida:
- valida a credencial ativa de `pc_device_credentials` para aquele computador;
- valida código não usado, não revogado, não expirado e associado ao mesmo computador;
- revalida o estado da conta e a elegibilidade escolar antes de consumir o código;
- impede sessão ativa duplicada por utilizador e por computador;
- aplica bloqueio do dispositivo após cinco tentativas inválidas durante dez minutos;
- cria a sessão e consome o código na mesma transação.

## Fim da sessão

`POST /api/pc/agent/end` valida a credencial do mesmo dispositivo e termina apenas uma sessão pertencente a esse computador. O motivo normal é `desligado`. A chamada de API apenas fecha a sessão Smart Campus; o agente Windows deve terminar a sessão Windows por mecanismo próprio e só depois confirmar o fim. Não apagar pastas OneDrive nem documentos do utilizador.

## Migração e rollout

Na base Supabase consultada em 2026-12-10, a integração QR e a função protegida do agente já aparecem aplicadas sob as versões `20261202203626` e `20261202203638`. A migração `20261210120000_pc_qr_student_only.sql` desta alteração ainda está pendente. Ela revoga códigos não utilizados de perfis que não sejam alunos e impede que novas linhas de código sejam criadas para esses perfis. Aplicar a migração de política somente depois de revisão e no procedimento habitual de deploy.

Para a migração QR inicial (em ambientes onde ainda não esteja instalada):
1. backup;
2. confirmar zero registos órfãos ao preencher `user_id`;
3. rever SQL e RLS/grants;
4. testar numa base de staging;
5. obter autorização do responsável técnico da escola.

## Limitações atuais

- A página visual `/pc/[qrPublicId]`, o painel de enrollment e a impressão do QR já estão integrados. A API web permite gerar, consultar e cancelar códigos apenas a perfis Aluno.
- Existe uma solução Windows .NET 10 com serviço, launcher, provisioning DPAPI e endpoints start/end/heartbeat. A alteração atual precisa de build com SDK .NET 10 e teste num PC Windows real.
- A ligação inequívoca entre a identidade Windows/Entra ID e a conta Smart Campus ainda não está implementada. O agente valida apenas o domínio Windows permitido, pelo que não deve ser usado em produção até esta associação ser resolvida.
- O agente não apaga ficheiros OneDrive, mas o comportamento de sincronização pendente e logout ainda precisa de teste no PC piloto.
- O fluxo existente de demonstração em localStorage não deve ser usado como prova de integração real.

## Enrollment e impressão do QR

O painel `/computadores` inclui o registo administrativo inicial:
- Só Administrador e Administrador Adjunto podem consultar ou registar computadores.
- Cada PC recebe um segredo aleatório individual; o servidor persiste apenas o hash SHA-256.
- O segredo bruto é apresentado uma única vez e não faz parte do QR.
- O QR contém apenas o URL público `/pc/{qr_public_id}` e pode ser impresso como etiqueta.
- A operação requer `computadores.qr_public_id`. Na base consultada em 2026-12-10, o schema QR inicial já está aplicado; a nova migração que restringe códigos a Alunos continua pendente.

A instalação assistida e armazenamento DPAPI da credencial estão implementados em `windows-agent/`; falta confirmação CI no target .NET 10, validação do domínio com IT, associação Windows/Entra ID aos grupos da escola e testes no PC piloto.
