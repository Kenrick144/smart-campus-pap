using System.Drawing.Drawing2D;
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
        BackColor = Color.White,
        ForeColor = Color.FromArgb(18, 27, 48),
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
        ForeColor = Color.FromArgb(211, 220, 237),
        Dock = DockStyle.Fill,
        Padding = new Padding(6),
        Margin = new Padding(0)
    };
    private readonly RoundedPanel _card;
    private readonly NotifyIcon _trayIcon;
    private bool _allowClose;

    public LauncherForm()
    {
        Text = "Smart Campus PC Agent";
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.None;
        WindowState = FormWindowState.Maximized;
        TopMost = true;
        ShowInTaskbar = false;
        BackColor = Color.FromArgb(8, 15, 30);
        ForeColor = Color.White;
        KeyPreview = true;
        MinimumSize = new Size(480, 560);

        _card = new RoundedPanel
        {
            BackColor = Color.FromArgb(12, 21, 43),
            CornerRadius = 24,
            Padding = new Padding(22),
            Anchor = AnchorStyles.None
        };

        var layout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            RowCount = 7,
            BackColor = Color.Transparent,
            Padding = new Padding(0),
            Margin = new Padding(0)
        };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 10));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 18));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 10));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 14));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 10));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 16));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 16));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 16));

        var title = new Label
        {
            Text = "SMART CAMPUS",
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 24, FontStyle.Bold),
            ForeColor = Color.FromArgb(126, 174, 255),
            TextAlign = ContentAlignment.MiddleCenter
        };
        var heading = new Label
        {
            Text = "Acesso ao computador",
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 38, FontStyle.Bold),
            ForeColor = Color.White,
            TextAlign = ContentAlignment.MiddleCenter
        };
        var help = new Label
        {
            Text = "Introduz o teu código temporário",
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 20),
            ForeColor = Color.FromArgb(211, 220, 237),
            TextAlign = ContentAlignment.MiddleCenter
        };
        var codeHost = new Panel
        {
            Dock = DockStyle.Fill,
            BackColor = Color.White,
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
        _card.Controls.Add(layout);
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
        var width = Math.Min(760, Math.Max(420, ClientSize.Width - 32));
        var height = Math.Min(700, Math.Max(500, ClientSize.Height - 32));
        _card.Size = new Size(width, height);
        _card.Location = new Point(
            Math.Max(0, (ClientSize.Width - _card.Width) / 2),
            Math.Max(0, (ClientSize.Height - _card.Height) / 2));
        var scale = Math.Min(width / 760f, height / 700f);
        _card.Padding = new Padding(Math.Max(12, (int)(22 * scale)));
        foreach (Control control in _card.Controls)
            ScaleControlTree(control, scale);
    }

    private static void ScaleControlTree(Control control, float scale)
    {
        foreach (Control child in control.Controls)
        {
            if (child is Label label)
            {
                var baseSize = label.Text == "SMART CAMPUS" ? 24f :
                    label.Text == "Acesso ao computador" ? 38f :
                    label.Text == "Introduz o teu código temporário" ? 20f : 14f;
                label.Font = new Font("Segoe UI", Math.Max(12, baseSize * scale), label.Font.Style);
            }
            else if (child is Button button)
                button.Font = new Font("Segoe UI", Math.Max(11, 18 * scale), FontStyle.Bold);
            else if (child is TextBox textBox)
                textBox.Font = new Font("Segoe UI", Math.Max(18, 26 * scale), FontStyle.Bold);
            ScaleControlTree(child, scale);
        }
    }

    private void ShowLauncher()
    {
        Show();
        WindowState = FormWindowState.Maximized;
        TopMost = true;
        Activate();
        _code.Focus();
    }

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        if (keyData == (Keys.Alt | Keys.F4) || keyData == Keys.Escape)
            return true;
        return base.ProcessCmdKey(ref msg, keyData);
    }

    private static void StyleButton(Button button, bool primary)
    {
        button.BackColor = primary ? Color.FromArgb(38, 99, 235) : Color.FromArgb(12, 21, 43);
        button.ForeColor = Color.White;
        button.FlatStyle = FlatStyle.Flat;
        button.FlatAppearance.BorderColor = Color.FromArgb(76, 94, 126);
        button.FlatAppearance.BorderSize = primary ? 0 : 1;
        button.Font = new Font("Segoe UI", 18, FontStyle.Bold);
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

            if (result.Ok && action == "start")
            {
                _code.Clear();
                Hide();
                _trayIcon.ShowBalloonTip(2500, "Smart Campus", "Acesso autorizado. O painel ficou disponível na área de notificação.", ToolTipIcon.Info);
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

    private sealed record PipeResponse(bool Ok, string Message);

    private sealed class RoundedPanel : Panel
    {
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