# Smart Campus PC Agent — Windows

## Interface

O launcher é uma janela clara, redimensionável e centrada. O ambiente de trabalho continua visível; o painel não cobre o monitor com um fundo escuro. Usa tipografia de tamanho fixo, escala por DPI do Windows e apresenta Edge, Word, Excel e Visual Studio Code depois de o código ser validado.

A janela não é um quiosque seguro. O bloqueio do ambiente do aluno tem de ser configurado pelas políticas suportadas do Windows, com uma conta IT de recuperação separada. O instalador do Smart Campus não aplica políticas de quiosque.

## Modos de utilização

1. **Aluno — QR:** só alunos podem gerar, consultar ou cancelar códigos de acesso. Leem o QR permanente do PC, autenticam-se no Smart Campus e introduzem o código único de seis dígitos no launcher.
2. **Professor e funcionário — Windows normal:** entram diretamente com a conta institucional, sem QR nem código Smart Campus. O instalador coloca um atalho no ambiente de trabalho; não abre a janela para todas as contas. Se a escola quiser arranque automático no perfil de aluno, deve aplicá-lo apenas ao grupo/conta de alunos.

Atualmente, o serviço Windows valida o domínio autorizado, mas ainda não identifica grupos de Alunos, Professores e IT. Essa regra depende da configuração de identidade da escola e ainda tem de ser implementada no agente. O QR já está limitado a Alunos na API; a migração de base de dados student-only está pendente.

## Instalação fácil

### Gerar o pacote

Requer Windows e .NET SDK 10:

```powershell
dotnet restore windows-agent/SmartCampus.Agent.sln
dotnet build windows-agent/SmartCampus.Agent.sln --configuration Release
pwsh -File windows-agent/scripts/build-installer-package.ps1
```

O ZIP é criado em `windows-agent/artifacts/SmartCampus-PC-Agent-win-x64.zip`. É self-contained para Windows x64; o PC de destino não precisa do SDK .NET.

### Instalar num PC

1. Em `/computadores`, regista o PC e guarda o UUID interno e a credencial apresentada uma única vez.
2. Copia e extrai o ZIP no PC através do canal IT da escola.
3. Executa `setup-agent.cmd`. O Windows pede elevação de Administrador.
4. Introduz o UUID, confirma a URL HTTPS e o domínio Windows.
5. Cola a credencial no pedido oculto. O instalador protege-a com DPAPI LocalMachine, grava a configuração em `ProgramData\SmartCampus` e instala/inicia o serviço Windows.
6. Abre o atalho **Smart Campus** para iniciar manualmente o modo QR do aluno.

O instalador não cria um arranque comum para todos os utilizadores. Para iniciar automaticamente apenas para alunos, configura a política de arranque da escola com escopo de aluno. Não coloques a credencial em argumentos, scripts, email, tickets ou capturas de ecrã.

## Conta Microsoft e aplicações

O launcher não pede nem guarda palavras-passe Microsoft. O aluno/professor inicia sessão no Windows com a conta institucional; a autenticação do Office acontece dentro do próprio Word/Excel.

O PC Agent abre as aplicações que já estejam instaladas. A instalação de software curricular ainda não está integrada no Smart Campus. Para autonomia do professor, a escola deve publicar aplicações aprovadas num catálogo de autoatendimento gerido por IT; tarefas administrativas precisam de regras de elevação específicas. Não conceder administração local geral aos docentes.

## Componentes e tecnologia

- `SmartCampus.Agent.Service`: serviço .NET 10 Windows, heartbeat, autenticação do dispositivo, Named Pipe e chamadas HTTPS.
- `SmartCampus.Agent.Launcher`: WinForms .NET 10, janela interativa do aluno.
- `SmartCampus.Agent.Provisioning`: instalador assistido, UAC, DPAPI, instalação do serviço e atalho comum.
- `windows-agent/scripts/build-installer-package.ps1`: publica os executáveis self-contained single-file e gera o ZIP.

O agente não apaga documentos nem pastas OneDrive. O logout Windows, sincronização pendente do OneDrive, recuperação local, RDP/multi-sessão e políticas de quiosque exigem validação num PC piloto.

## Remoção

Revoga primeiro a credencial no Smart Campus. Depois executa `scripts/uninstall-agent.ps1` como Administrador. Só remove os segredos locais com `-RemoveDeviceSecrets` depois da revogação.
