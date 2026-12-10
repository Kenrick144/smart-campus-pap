using System.Drawing.Drawing2D;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Text.Json;

namespace SmartCampus.Agent.Launcher;

public sealed class LauncherForm : Form
{
    private readonly TextBox _code = new()
    {
        MaxLength = 6,
        Font = new Font("Segoe UI", 26, FontStyle.Bold),
        TextAlign = HorizontalAlignment.Center,
        BackColor = Color.FromArgb(248, 250, 252),
        ForeColor = Color.FromArgb(17, 24, 39),
        BorderStyle = BorderStyle.None,
        PlaceholderText = "______",
        Dock = DockStyle.Fill,
        Margin = new Padding(0)
    };

    private readonly Button _start = new() { Text = "AUTORIZAR COMPUTADOR", Dock = DockStyle.Fill };
    private readonly Button _logout = new() { Text = "Terminar sessão Windows", Dock = DockStyle.Fill };
    private readonly Button _shutdown = new() { Text = "Desligar computador", Dock = DockStyle.Fill };
    private readonly Label _status = new()
    {
        AutoSize = false,
        TextAlign = ContentAlignment.MiddleCenter,
        Text = "",
        Font = new Font("Segoe UI", 14),
        ForeColor = Color.FromArgb(107, 114, 128),
        Dock = DockStyle.Fill,
        Padding = new Padding(6),
        Margin = new Padding(0)
    };
    private readonly RoundedPanel _card;
    private readonly Panel _entryView = new() { Dock = DockStyle.Fill, BackColor = Color.White };
    private readonly Panel _appsView = new() { Dock = DockStyle.Fill, BackColor = Color.White, Visible = false };
    private readonly NotifyIcon _trayIcon;
    private bool _allowClose;

    public LauncherForm()
    {
        Text = "Smart Campus PC Agent";
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.Sizable;
        WindowState = FormWindowState.Normal;
        Size = new Size(780, 680);
        TopMost = false;
        ShowInTaskbar = true;
        BackColor = Color.FromArgb(242, 242, 247);
        ForeColor = Color.FromArgb(17, 24, 39);
        KeyPreview = true;
        MinimumSize = new Size(520, 560);

        _card = new RoundedPanel
        {
            BackColor = Color.White,
            CornerRadius = 24,
            Padding = new Padding(22),
            Anchor = AnchorStyles.None
        };

        var layout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            RowCount = 8,
            BackColor = Color.Transparent,
            Padding = new Padding(0),
            Margin = new Padding(0)
        };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 9));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 16));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 9));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 13));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 9));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 14));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 15));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 15));

        var title = new Label
        {
            Text = "SMART CAMPUS",
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 16, FontStyle.Bold),
            ForeColor = Color.FromArgb(0, 122, 255),
            TextAlign = ContentAlignment.MiddleCenter
        };
        var heading = new Label
        {
            Text = "Acesso ao computador",
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 30, FontStyle.Bold),
            ForeColor = Color.FromArgb(17, 24, 39),
            TextAlign = ContentAlignment.MiddleCenter
        };
        var help = new Label
        {
            Text = "Introduz o teu código temporário",
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 15),
            ForeColor = Color.FromArgb(107, 114, 128),
            TextAlign = ContentAlignment.MiddleCenter
        };
        var codeHost = new Panel
        {
            Dock = DockStyle.Fill,
            BackColor = Color.FromArgb(248, 250, 252),
            Padding = new Padding(18, 4, 18, 4),
            Margin = new Padding(0, 6, 0, 6)
        };
        codeHost.Controls.Add(_code);

        StyleButton(_start, true);
        StyleButton(_logout, false);
        StyleButton(_shutdown, false);

        layout.Controls.Add(title, 0, 0);
        layout.Controls.Add(heading, 0, 1);
        layout.Controls.Add(help, 0, 2);
        layout.Controls.Add(codeHost, 0, 3);
        layout.Controls.Add(_status, 0, 4);
        layout.Controls.Add(_start, 0, 5);
        layout.Controls.Add(_logout, 0, 6);
        layout.Controls.Add(_shutdown, 0, 7);
        _entryView.Controls.Add(layout);

        var appsLayout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 2,
            RowCount = 5,
            Padding = new Padding(12),
            BackColor = Color.Transparent
        };
        appsLayout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        appsLayout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        appsLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 20));
        appsLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 20));
        appsLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 20));
        appsLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 20));
        appsLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 20));
        var appsTitle = new Label
        {
            Text = "Acesso autorizado",
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 28, FontStyle.Bold),
            ForeColor = Color.FromArgb(17, 24, 39),
            TextAlign = ContentAlignment.MiddleCenter
        };
        appsLayout.Controls.Add(appsTitle, 0, 0);
        appsLayout.SetColumnSpan(appsTitle, 2);
        var appsHelp = new Label
        {
            Name = "AppHelp",
            Text = "Escolhe uma aplicação. Inicia sessão Microsoft com a conta institucional dentro do Office.",
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 15),
            ForeColor = Color.FromArgb(107, 114, 128),
            TextAlign = ContentAlignment.MiddleCenter
        };
        appsLayout.Controls.Add(appsHelp, 0, 1);
        appsLayout.SetColumnSpan(appsHelp, 2);
        AddAppButton(appsLayout, "Microsoft Edge", "edge", 0, 2);
        AddAppButton(appsLayout, "Microsoft Word", "word", 1, 2);
        AddAppButton(appsLayout, "Microsoft Excel", "excel", 0, 3);
        AddAppButton(appsLayout, "Visual Studio Code", "vscode", 1, 3);
        var appStatus = new Label
        {
            Name = "AppStatus",
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 13),
            ForeColor = Color.FromArgb(107, 114, 128),
            TextAlign = ContentAlignment.MiddleCenter
        };
        appsLayout.Controls.Add(appStatus, 0, 4);
        appsLayout.SetColumnSpan(appStatus, 2);
        _appsView.Controls.Add(appsLayout);

        _card.Controls.Add(_appsView);
        _card.Controls.Add(_entryView);
        Controls.Add(_card);

        var trayMenu = new ContextMenuStrip();
        trayMenu.Items.Add("Abrir painel Smart Campus", null, (_, _) => ShowLauncher());
        trayMenu.Items.Add("Terminar sessão Windows", null, async (_, _) => await RunTrayCommandAsync("logout"));
        trayMenu.Items.Add("Desligar computador", null, async (_, _) => await RunTrayCommandAsync("shutdown"));
        _trayIcon = new NotifyIcon
        {
            Text = "Smart Campus PC Agent",
            Icon = SystemIcons.Application,
            ContextMenuStrip = trayMenu,
            Visible = true
        };
        _trayIcon.DoubleClick += (_, _) => ShowLauncher();

        Resize += (_, _) => CenterCard();
        Shown += (_, _) => CenterCard();
        CenterCard();

        _code.KeyPress += (_, eventArgs) =>
        {
            if (!char.IsControl(eventArgs.KeyChar) && !char.IsDigit(eventArgs.KeyChar))
                eventArgs.Handled = true;
        };
        _start.Click += async (_, _) => await SendCommandAsync("start");
        _logout.Click += async (_, _) => await SendCommandAsync("logout");
        _shutdown.Click += async (_, _) => await SendCommandAsync("shutdown");
        FormClosing += (_, eventArgs) =>
        {
            if (!_allowClose)
            {
                eventArgs.Cancel = true;
                Hide();
            }
        };
    }

    private void CenterCard()
    {
        var width = Math.Min(680, Math.Max(460, ClientSize.Width - 32));
        var height = Math.Min(600, Math.Max(480, ClientSize.Height - 32));
        _card.Size = new Size(width, height);
        _card.Location = new Point(
            Math.Max(0, (ClientSize.Width - _card.Width) / 2),
            Math.Max(0, (ClientSize.Height - _card.Height) / 2));
        var scale = Math.Min(width / 680f, height / 600f);
        _card.Padding = new Padding(Math.Max(16, (int)(22 * scale)));
    }

    private void ShowLauncher()
    {
        Show();
        WindowState = FormWindowState.Normal;
        CenterCard();
        BringToFront();
        Activate();
        _ = RefreshSessionViewAsync();
    }

    private async Task RefreshSessionViewAsync()
    {
        try
        {
            using var pipe = new NamedPipeClientStream(".", "SmartCampusAgent", PipeDirection.InOut, PipeOptions.Asynchronous);
            await pipe.ConnectAsync(1500);
            using var writer = new StreamWriter(pipe, new UTF8Encoding(false), leaveOpen: true) { AutoFlush = true };
            using var reader = new StreamReader(pipe, Encoding.UTF8, leaveOpen: true);
            await writer.WriteLineAsync(JsonSerializer.Serialize(new { Action = "status", Code = (string?)null }));
            var line = await reader.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(3));
            var result = JsonSerializer.Deserialize<PipeResponse>(line ?? "");
            if (result is not null)
                SetAuthorizedView(result.Authorized);
        }
        catch
        {
            SetAuthorizedView(false);
        }
    }

    private void SetAuthorizedView(bool authorized)
    {
        _entryView.Visible = !authorized;
        _appsView.Visible = authorized;
        if (authorized) _status.Text = "";
        else _code.Focus();
    }

    private void AddAppButton(TableLayoutPanel layout, string title, string application, int column, int row)
    {
        var button = new Button { Text = title, Dock = DockStyle.Fill };
        StyleButton(button, false);
        button.Margin = new Padding(8);
        button.Click += (_, _) => LaunchApplication(application);
        layout.Controls.Add(button, column, row);
    }

    private void LaunchApplication(string application)
    {
        string? executable = application switch
        {
            "edge" => FindExecutable(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "Edge", "Application", "msedge.exe"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "Edge", "Application", "msedge.exe")),
            "word" => FindExecutable(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft Office", "root", "Office16", "WINWORD.EXE"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft Office", "root", "Office16", "WINWORD.EXE")),
            "excel" => FindExecutable(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft Office", "root", "Office16", "EXCEL.EXE"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft Office", "root", "Office16", "EXCEL.EXE")),
            "vscode" => FindExecutable(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Microsoft VS Code", "Code.exe"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft VS Code", "Code.exe")),
            _ => null
        };

        try
        {
            var startInfo = executable is not null
                ? new ProcessStartInfo(executable) { UseShellExecute = true }
                : new ProcessStartInfo(application switch { "word" => "ms-word:", "excel" => "ms-excel:", _ => "" }) { UseShellExecute = true };
            if (string.IsNullOrWhiteSpace(startInfo.FileName)) throw new FileNotFoundException();
            Process.Start(startInfo);
            Hide();
        }
        catch
        {
            var status = _appsView.Controls.Find("AppStatus", true).FirstOrDefault() as Label;
            if (status is not null)
            {
                status.Text = "Esta aplicação não está instalada neste computador. Contacta o responsável IT.";
                status.ForeColor = Color.FromArgb(255, 130, 120);
            }
        }
    }

    private static string? FindExecutable(params string[] paths)
    {
        foreach (var path in paths)
            if (File.Exists(path)) return path;
        return null;
    }

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        if (keyData == (Keys.Alt | Keys.F4) || keyData == Keys.Escape)
            return true;
        return base.ProcessCmdKey(ref msg, keyData);
    }

    private static void StyleButton(Button button, bool primary)
    {
        button.BackColor = primary ? Color.FromArgb(0, 122, 255) : Color.FromArgb(242, 242, 247);
        button.ForeColor = primary ? Color.White : Color.FromArgb(31, 41, 55);
        button.FlatStyle = FlatStyle.Flat;
        button.FlatAppearance.BorderColor = Color.FromArgb(220, 223, 230);
        button.FlatAppearance.BorderSize = primary ? 0 : 1;
        button.Font = new Font("Segoe UI", 15, FontStyle.Bold);
        button.Margin = new Padding(0, 5, 0, 5);
        button.Cursor = Cursors.Hand;
        button.UseVisualStyleBackColor = false;
    }

    private async Task RunTrayCommandAsync(string action)
    {
        ShowLauncher();
        await SendCommandAsync(action);
    }

    private async Task SendCommandAsync(string action)
    {
        SetButtonsEnabled(false);
        _status.ForeColor = Color.FromArgb(107, 114, 128);
        _status.Text = "A comunicar com o serviço Smart Campus…";
        try
        {
            using var pipe = new NamedPipeClientStream(".", "SmartCampusAgent", PipeDirection.InOut, PipeOptions.Asynchronous);
            await pipe.ConnectAsync(4000);
            using var writer = new StreamWriter(pipe, new UTF8Encoding(false), leaveOpen: true) { AutoFlush = true };
            using var reader = new StreamReader(pipe, Encoding.UTF8, leaveOpen: true);
            var command = JsonSerializer.Serialize(new { Action = action, Code = action == "start" ? _code.Text : null });
            await writer.WriteLineAsync(command);
            var line = await reader.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(25));
            if (string.IsNullOrWhiteSpace(line))
                throw new InvalidOperationException("O serviço não devolveu uma resposta.");
            var result = JsonSerializer.Deserialize<PipeResponse>(line)
                ?? throw new InvalidOperationException("Resposta inválida do serviço.");
            _status.Text = result.Message;
            _status.ForeColor = result.Ok ? Color.FromArgb(34, 197, 94) : Color.FromArgb(239, 68, 68);

            if (result.Ok && action == "start")
            {
                _code.Clear();
                SetAuthorizedView(true);
                _trayIcon.ShowBalloonTip(2500, "Smart Campus", "Acesso autorizado. Escolhe uma aplicação escolar.", ToolTipIcon.Info);
                return;
            }

            if (result.Ok && action is "logout" or "shutdown")
            {
                _allowClose = true;
                _trayIcon.Visible = false;
                Close();
                return;
            }

            SetButtonsEnabled(true);
        }
        catch (Exception exception)
        {
            _status.ForeColor = Color.FromArgb(239, 68, 68);
            _status.Text = "Não foi possível contactar o serviço Smart Campus. Confirma que o agente está instalado e em execução. " + exception.Message;
            SetButtonsEnabled(true);
        }
    }

    private void SetButtonsEnabled(bool enabled)
    {
        _start.Enabled = enabled;
        _logout.Enabled = enabled;
        _shutdown.Enabled = enabled;
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _trayIcon.Dispose();
        base.Dispose(disposing);
    }

    private sealed record PipeResponse(bool Ok, string Message, bool Authorized = false);

    private sealed class RoundedPanel : Panel
    {
        [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
        public int CornerRadius { get; set; } = 24;

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using var path = new GraphicsPath();
            var d = CornerRadius * 2;
            path.AddArc(0, 0, d, d, 180, 90);
            path.AddArc(Width - d - 1, 0, d, d, 270, 90);
            path.AddArc(Width - d - 1, Height - d - 1, d, d, 0, 90);
            path.AddArc(0, Height - d - 1, d, d, 90, 90);
            path.CloseFigure();
            Region = new Region(path);
        }
    }
}
