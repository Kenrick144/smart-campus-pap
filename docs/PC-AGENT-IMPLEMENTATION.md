# Smart Campus PC Agent — estado atual

Atualizado em 10 de dezembro de 2026. Este documento substitui as notas históricas antigas deste ficheiro.

## Decisões de utilização

- **Aluno:** acesso por QR permanente do computador e código temporário de seis dígitos, válido por 10 minutos e uma utilização.
- **Professor/funcionário:** início de sessão institucional normal no Windows, sem código de aluno.
- **IT:** usa uma conta separada de manutenção para políticas e instalações administrativas. O PC Agent não deve guardar credenciais de IT nem conceder administração local geral aos docentes.
- A conta Microsoft é usada dentro do Windows/Office; o Smart Campus não recolhe a palavra-passe Microsoft.

## O que já existe

- Enrollment de computadores com QR público e credencial de dispositivo apresentada uma única vez.
- Rotas de lookup, emissão/consulta/cancelamento de códigos e start/end/heartbeat do agente.
- O código é ligado ao computador pedido; o agente autentica a credencial própria do dispositivo.
- Serviço Windows LocalSystem, provisioning DPAPI, Named Pipe e launcher WinForms interativo.
- O launcher abre Edge, Word, Excel e VS Code depois da autorização do código.
- A API `/api/pc/codes` permite códigos apenas a perfis Aluno; a página QR informa professores e funcionários de que devem entrar pelo Windows.
- Foi preparado um pacote de instalação ZIP com `setup-agent.cmd`, saída self-contained e atalho para o launcher.
- O fluxo atual do launcher ainda exige o código QR temporário. A entrada normal de docentes/funcionários sem QR ainda não está implementada; autenticar no Windows ou abrir Office não cria uma sessão Smart Campus.

## Alterações concluídas nesta etapa

- Projetos do agente atualizados de .NET 8 para .NET 10 LTS e pacotes Microsoft correspondentes.
- Janela fullscreen escura substituída por um launcher claro, redimensionável e centrado, com suporte a DPI.
- Instalação assistida implementada: pede os dados do computador, protege a credencial com DPAPI, instala o serviço e cria um atalho no ambiente de trabalho.
- Arranque automático global removido; a escola pode configurar arranque apenas para perfis de aluno.
- Migração criada para revogar códigos antigos de outros perfis e bloquear novas emissões que não sejam de alunos.

## Pendências antes do piloto

1. **Identidade e modo sem QR:** o serviço ainda valida apenas o domínio permitido e o launcher pede sempre um código. Falta escolher e configurar a identidade institucional (por exemplo, Microsoft Entra ID ou grupos do domínio) e associar essa identidade a Aluno, Professor e IT; depois é preciso implementar autenticação segura do docente no Smart Campus sem QR. O agente não pode inferir essa associação a partir de nomes sem configuração institucional.
2. **Migração de segurança:** `supabase/migrations/20261210120000_pc_qr_student_only.sql` ainda não foi aplicada. As versões da integração QR inicial já constam na base consultada; aplicar a nova migração pelo processo normal e validar o resultado.
3. **Instalação de software:** não existe catálogo integrado. Para docentes instalarem aplicações sem esperarem por IT, a escola precisa de publicar software num catálogo gerido (por exemplo, Company Portal se usar Intune) e definir elevação específica para programas que a exijam.
4. **Arranque/quiosque:** a escola tem de configurar o arranque apenas no perfil de aluno e testar Assigned Access/Shell Launcher, com conta de recuperação IT. O launcher sozinho não é uma fronteira de segurança do Windows.
5. **Validação real:** executar o pacote num PC piloto e validar login Windows, Office/OneDrive, aplicações instaladas, logout, falhas de rede e recuperação. A solução já compilou com SDK .NET 10 e o ZIP de instalação foi gerado localmente.

## Segurança e limites

- A credencial do dispositivo não vai no QR; o servidor guarda o hash e o agente protege o valor local com DPAPI LocalMachine.
- O serviço não deve mostrar UI na Session 0 nem recolher palavras-passe de utilizadores.
- A janela do launcher é visual e não substitui políticas Windows.
- Não aplicar automaticamente migrações de produção, políticas de quiosque ou privilégios administrativos sem o processo técnico da escola.

## Construir o pacote

Em Windows com .NET SDK 10:

```powershell
dotnet restore windows-agent/SmartCampus.Agent.sln
dotnet build windows-agent/SmartCampus.Agent.sln --configuration Release
pwsh -File windows-agent/scripts/build-installer-package.ps1
```

O pacote gerado fica em `windows-agent/artifacts/SmartCampus-PC-Agent-win-x64.zip`. O build .NET 10 local passou e o ZIP inclui os três executáveis self-contained, o assistente `setup-agent.cmd`, instruções e scripts de remoção. O instalador ainda precisa de ser executado num PC piloto da escola.
