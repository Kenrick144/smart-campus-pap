[CmdletBinding()]
param(
    [string]$OutputZip = (Join-Path $PSScriptRoot "..\artifacts\SmartCampus-PC-Agent-win-x64.zip")
)

$ErrorActionPreference = "Stop"
if (-not $IsWindows -and $env:OS -ne "Windows_NT") {
    throw "Este pacote instala um serviço Windows e tem de ser construído num Windows ou runner Windows."
}
$installedSdks = & dotnet --list-sdks
if ($LASTEXITCODE -ne 0) { throw "Não foi possível consultar os SDKs .NET instalados." }
if (-not ($installedSdks | Where-Object { $_ -match '^\s*10\.' })) {
    $available = if ($installedSdks) { $installedSdks -join ", " } else { "nenhum" }
    throw "Este pacote requer o SDK .NET 10. SDKs encontrados: $available. Instala o SDK 10 e volta a executar este script."
}

$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\.."))
$stagingRoot = Join-Path $env:TEMP ("SmartCampus-PC-Agent-" + [Guid]::NewGuid().ToString("N"))
$projectRoot = Join-Path $repoRoot "windows-agent"
$publishTargets = @(
    @{ Project = "SmartCampus.Agent.Service"; Folder = "service" },
    @{ Project = "SmartCampus.Agent.Launcher"; Folder = "launcher" },
    @{ Project = "SmartCampus.Agent.Provisioning"; Folder = "provisioning" }
)

try {
    New-Item -ItemType Directory -Force -Path $stagingRoot | Out-Null
    foreach ($target in $publishTargets) {
        $projectFile = Join-Path $projectRoot "$($target.Project)\$($target.Project).csproj"
        $publishDirectory = Join-Path $stagingRoot $target.Folder
        & dotnet publish $projectFile --configuration Release --runtime win-x64 --self-contained true "-p:PublishSingleFile=true" --output $publishDirectory
        if ($LASTEXITCODE -ne 0) { throw "A publicação de $($target.Project) falhou (código $LASTEXITCODE)." }
    }

    $scriptDirectory = Join-Path $stagingRoot "scripts"
    $docsDirectory = Join-Path $stagingRoot "docs"
    New-Item -ItemType Directory -Force -Path $scriptDirectory, $docsDirectory | Out-Null
    Copy-Item (Join-Path $PSScriptRoot "install-agent.ps1") $scriptDirectory
    Copy-Item (Join-Path $PSScriptRoot "uninstall-agent.ps1") $scriptDirectory
    Copy-Item (Join-Path $repoRoot "docs\PC-AGENT-WINDOWS.md") $docsDirectory
    Copy-Item (Join-Path $PSScriptRoot "setup-agent.cmd") $stagingRoot

    @'
SMART CAMPUS PC AGENT - WINDOWS X64

Instalação:
1. Extrai o ZIP completo para uma pasta local.
2. Executa setup-agent.cmd. O Windows pede confirmação de Administrador.
3. Introduz o ID interno do computador, confirma a URL e o domínio Windows.
4. Quando a ferramenta abrir, cola a credencial única do PC. O valor não aparece no ecrã.
5. Depois da instalação, abre o atalho Smart Campus no ambiente de trabalho para iniciar o modo QR do aluno.

O launcher não é iniciado automaticamente para todas as contas Windows. A escola pode configurar arranque apenas no perfil de aluno através das políticas institucionais. O quiosque de Windows é uma configuração separada e tem de incluir uma conta IT de recuperação.

Para remover, revoga primeiro a credencial do PC no Smart Campus e executa scripts/uninstall-agent.ps1 como Administrador.
Consulta docs/PC-AGENT-WINDOWS.md para os requisitos, limites e procedimento completo.
'@ | Set-Content -LiteralPath (Join-Path $stagingRoot "LE-ME.txt") -Encoding UTF8

    $outputPath = [IO.Path]::GetFullPath($OutputZip)
    $outputDirectory = Split-Path -Parent $outputPath
    New-Item -ItemType Directory -Force -Path $outputDirectory | Out-Null
    Compress-Archive -Path (Join-Path $stagingRoot "*") -DestinationPath $outputPath -CompressionLevel Optimal -Force
    Write-Host "Pacote de instalação criado: $outputPath" -ForegroundColor Green
}
finally {
    $tempRoot = [IO.Path]::GetFullPath($env:TEMP).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    $stagingPath = [IO.Path]::GetFullPath($stagingRoot)
    if ($stagingPath.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase)) {
        Remove-Item -LiteralPath $stagingPath -Recurse -Force -ErrorAction SilentlyContinue
    }
}
