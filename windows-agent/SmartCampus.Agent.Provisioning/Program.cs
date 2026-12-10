using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.Json;

if (!OperatingSystem.IsWindows())
{
    Console.Error.WriteLine("A configuração do PC Agent só pode ser executada no Windows.");
    return 1;
}

var values = ParseArgs(args);
var setupMode = values.ContainsKey("setup");
string? computerId;
string? apiUrl;
string? allowedDomain;
if (values.ContainsKey("help"))
{
    Console.WriteLine("Smart Campus Agent Provisioning");
    Console.WriteLine("Instalação assistida: SmartCampus.Agent.Provisioning.exe --setup");
    Console.WriteLine("Configuração avançada: SmartCampus.Agent.Provisioning.exe --computer-id <UUID> --api-url <HTTPS_URL> --allowed-domain <DOMINIO_WINDOWS>");
    return 0;
}

if (setupMode)
{
    Console.WriteLine("SMART CAMPUS PC AGENT — INSTALAÇÃO");
    Console.WriteLine("A credencial do computador será pedida em separado e não será mostrada no ecrã.");
    Console.WriteLine();
    computerId = Prompt("ID interno do computador (do painel Smart Campus)");
    var defaultApiUrl = Environment.GetEnvironmentVariable("SMART_CAMPUS_API_URL");
    if (string.IsNullOrWhiteSpace(defaultApiUrl)) defaultApiUrl = "https://smart-campus-pap.vercel.app";
    apiUrl = Prompt("URL HTTPS do Smart Campus", defaultApiUrl);
    allowedDomain = Prompt("Domínio Windows autorizado pela escola", Environment.UserDomainName);
}
else
{
    values.TryGetValue("computer-id", out computerId);
    values.TryGetValue("api-url", out apiUrl);
    values.TryGetValue("allowed-domain", out allowedDomain);
}

if (string.IsNullOrWhiteSpace(computerId) || string.IsNullOrWhiteSpace(apiUrl) || string.IsNullOrWhiteSpace(allowedDomain))
{
    Console.Error.WriteLine("Faltam parâmetros. Executa com --setup ou --help.");
    return 2;
}

if (!Guid.TryParse(computerId, out _) || !Uri.TryCreate(apiUrl, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
{
    Console.Error.WriteLine("O identificador do PC ou URL HTTPS não é válido.");
    return 2;
}

using var identity = WindowsIdentity.GetCurrent();
var principal = new WindowsPrincipal(identity);
if (!principal.IsInRole(WindowsBuiltInRole.Administrator))
{
    Console.Error.WriteLine("Executa esta ferramenta como Administrador local.");
    return 5;
}

var packageRoot = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, ".."));
if (setupMode && (!File.Exists(Path.Combine(packageRoot, "service", "SmartCampus.Agent.Service.exe")) ||
    !File.Exists(Path.Combine(packageRoot, "launcher", "SmartCampus.Agent.Launcher.exe"))))
{
    Console.Error.WriteLine("Não encontrei os ficheiros do serviço e do launcher. Extrai primeiro o ZIP completo do PC Agent.");
    return 2;
}

Console.Write("Cola a credencial de dispositivo apresentada uma única vez no enrollment: ");
var secret = ReadSecret();
if (secret.Length != 64 || !secret.All(Uri.IsHexDigit))
{
    Console.Error.WriteLine("\nA credencial deve ter 64 caracteres hexadecimais.");
    return 2;
}

var root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "SmartCampus");
Directory.CreateDirectory(root);
RunIcacls(root, "/inheritance:r", "/grant:r", "*S-1-5-18:(OI)(CI)F", "*S-1-5-32-544:(OI)(CI)F");
var secretPath = Path.Combine(root, "agent.secret");
var configPath = Path.Combine(root, "agent.json");
var clearBytes = Encoding.UTF8.GetBytes(secret);
var protectedBytes = ProtectedData.Protect(clearBytes, optionalEntropy: null, DataProtectionScope.LocalMachine);
CryptographicOperations.ZeroMemory(clearBytes);
secret = string.Empty;

File.WriteAllBytes(secretPath, protectedBytes);
var config = new
{
    ApiBaseUrl = uri.GetLeftPart(UriPartial.Authority),
    ComputerId = computerId,
    AllowedDomain = allowedDomain,
    SecretFile = secretPath
};
File.WriteAllText(configPath, JsonSerializer.Serialize(config, new JsonSerializerOptions { WriteIndented = true }), new UTF8Encoding(false));

RunIcacls(root, "/inheritance:r", "/grant:r", "*S-1-5-18:(OI)(CI)F", "*S-1-5-32-544:(OI)(CI)F");
RunIcacls(secretPath, "/inheritance:r", "/grant:r", "*S-1-5-18:F", "*S-1-5-32-544:F");
RunIcacls(configPath, "/inheritance:r", "/grant:r", "*S-1-5-18:F", "*S-1-5-32-544:F");

Console.WriteLine();
Console.WriteLine("Configuração protegida criada em ProgramData\\SmartCampus.");
Console.WriteLine("A credencial foi protegida com DPAPI (LocalMachine). Não a guardes noutro ficheiro.");
if (setupMode)
{
    try
    {
        InstallAgent(packageRoot);
        Console.WriteLine("Instalação concluída. Abre 'Smart Campus' no ambiente de trabalho para iniciar o modo QR do aluno.");
    }
    catch (Exception exception)
    {
        Console.Error.WriteLine("A configuração segura foi guardada, mas a instalação do serviço falhou: " + exception.Message);
        Console.Error.WriteLine("Podes voltar a executar setup-agent.cmd depois de resolver o erro.");
        return 1;
    }
}
else
{
    Console.WriteLine("Configuração criada. Executa install-agent.ps1 para instalar manualmente, se necessário.");
}
return 0;

static string Prompt(string label, string? defaultValue = null)
{
    var suffix = string.IsNullOrWhiteSpace(defaultValue) ? ": " : $" [{defaultValue}]: ";
    Console.Write(label + suffix);
    var value = Console.ReadLine()?.Trim();
    return string.IsNullOrWhiteSpace(value) ? defaultValue?.Trim() ?? string.Empty : value;
}

static void InstallAgent(string packageRoot)
{
    const string serviceName = "SmartCampusPCAgent";
    var legacyStartupShortcut = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.CommonStartup),
        "Smart Campus Agent.lnk");
    File.Delete(legacyStartupShortcut);

    var installDirectory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "SmartCampus", "Agent");
    var launcherDirectory = Path.Combine(installDirectory, "Launcher");
    var servicePath = Path.Combine(installDirectory, "SmartCampus.Agent.Service.exe");
    var launcherPath = Path.Combine(launcherDirectory, "SmartCampus.Agent.Launcher.exe");

    var existing = RunSc(false, "query", serviceName);
    if (existing.ExitCode == 0)
    {
        _ = RunSc(false, "stop", serviceName);
        _ = RunSc(false, "delete", serviceName);
        for (var attempt = 0; attempt < 20; attempt++)
        {
            Thread.Sleep(500);
            if (RunSc(false, "query", serviceName).ExitCode != 0) break;
        }
        if (RunSc(false, "query", serviceName).ExitCode == 0)
            throw new InvalidOperationException("O serviço anterior continua em execução. Reinicia o PC e tenta novamente.");
    }

    CopyDirectory(Path.Combine(packageRoot, "service"), installDirectory);
    CopyDirectory(Path.Combine(packageRoot, "launcher"), launcherDirectory);
    _ = RunSc(true,
        "create", serviceName,
        "binPath=", $"\"{servicePath}\"",
        "start=", "auto",
        "DisplayName=", "Smart Campus PC Agent");
    _ = RunSc(true, "description", serviceName, "Gestão segura das sessões Smart Campus neste computador.");
    _ = RunSc(true, "start", serviceName);

    try
    {
        var desktop = Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory);
        Directory.CreateDirectory(desktop);
        var shellType = Type.GetTypeFromProgID("WScript.Shell", throwOnError: true)!;
        dynamic shell = Activator.CreateInstance(shellType)!;
        dynamic shortcut = shell.CreateShortcut(Path.Combine(desktop, "Smart Campus.lnk"));
        shortcut.TargetPath = launcherPath;
        shortcut.WorkingDirectory = launcherDirectory;
        shortcut.Description = "Iniciar o modo QR do Smart Campus neste computador";
        shortcut.Save();
        Marshal.FinalReleaseComObject(shortcut);
        Marshal.FinalReleaseComObject(shell);
    }
    catch (Exception exception)
    {
        Console.WriteLine("Aviso: não foi possível criar o atalho no ambiente de trabalho: " + exception.Message);
        Console.WriteLine("O launcher ficou instalado em " + launcherPath);
    }

    Console.WriteLine("Serviço SmartCampusPCAgent instalado e iniciado.");
    Console.WriteLine("O launcher não abre automaticamente em todas as contas Windows.");
}

static void CopyDirectory(string source, string destination)
{
    if (!Directory.Exists(source)) throw new DirectoryNotFoundException("Pasta do pacote não encontrada: " + source);
    Directory.CreateDirectory(destination);
    foreach (var file in Directory.GetFiles(source))
        File.Copy(file, Path.Combine(destination, Path.GetFileName(file)), overwrite: true);
    foreach (var directory in Directory.GetDirectories(source))
        CopyDirectory(directory, Path.Combine(destination, Path.GetFileName(directory)));
}

static (int ExitCode, string Output) RunSc(bool requireSuccess, params string[] arguments)
{
    var start = new ProcessStartInfo("sc.exe")
    {
        UseShellExecute = false,
        CreateNoWindow = true,
        RedirectStandardOutput = true,
        RedirectStandardError = true
    };
    foreach (var argument in arguments) start.ArgumentList.Add(argument);
    using var process = Process.Start(start) ?? throw new InvalidOperationException("Não foi possível iniciar o gestor de serviços do Windows.");
    var output = process.StandardOutput.ReadToEnd();
    var error = process.StandardError.ReadToEnd();
    process.WaitForExit();
    var result = string.Join(" ", new[] { output, error }.Where(value => !string.IsNullOrWhiteSpace(value))).Trim();
    if (requireSuccess && process.ExitCode != 0)
        throw new InvalidOperationException($"O comando do serviço falhou (código {process.ExitCode}). {result}");
    return (process.ExitCode, result);
}

static Dictionary<string, string> ParseArgs(string[] args)
{
    var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    for (var i = 0; i < args.Length; i++)
    {
        if (args[i] is "--help" or "--setup") { result[args[i][2..]] = "true"; continue; }
        if (!args[i].StartsWith("--", StringComparison.Ordinal) || i + 1 >= args.Length) continue;
        result[args[i][2..]] = args[++i];
    }
    return result;
}

static string ReadSecret()
{
    // When stdin is piped (e.g. PowerShell Get-Clipboard | executable), ReadKey
    // throws because the process no longer owns an interactive console input.
    // ReadLine consumes the redirected input without echoing it to the terminal.
    if (Console.IsInputRedirected)
    {
        return (Console.In.ReadLine() ?? string.Empty).Trim();
    }

    var builder = new StringBuilder();
    while (true)
    {
        var key = Console.ReadKey(intercept: true);
        if (key.Key == ConsoleKey.Enter) break;
        if (key.Key == ConsoleKey.Backspace)
        {
            if (builder.Length > 0) builder.Length--;
            continue;
        }
        if (!char.IsControl(key.KeyChar)) builder.Append(key.KeyChar);
    }
    Console.WriteLine();
    return builder.ToString().Trim();
}

static void RunIcacls(string path, params string[] arguments)
{
    var start = new ProcessStartInfo("icacls.exe")
    {
        UseShellExecute = false,
        CreateNoWindow = true,
        RedirectStandardOutput = true,
        RedirectStandardError = true
    };
    start.ArgumentList.Add(path);
    foreach (var argument in arguments) start.ArgumentList.Add(argument);
    using var process = Process.Start(start) ?? throw new InvalidOperationException("Não foi possível configurar permissões NTFS.");
    var output = process.StandardOutput.ReadToEnd();
    var error = process.StandardError.ReadToEnd();
    process.WaitForExit();
    if (process.ExitCode != 0)
    {
        var detail = string.Join(" ", new[] { output, error }.Where(value => !string.IsNullOrWhiteSpace(value))).Trim();
        throw new InvalidOperationException($"icacls falhou ao proteger os ficheiros do agente (código {process.ExitCode}). {detail}");
    }
}
