using System.Net.Http.Json;
using SopraPm.Api.Data;

namespace SopraPm.Api.Http;

/// <summary>
/// Melempar data ke webhook tim AI (n8n) saat ada progres pada temuan pelapor eksternal,
/// supaya pelapor diberi tahu lewat Telegram.
/// Mati otomatis bila QA_WEBHOOK_URL kosong. Gagal kirim hanya dicatat di log.
/// </summary>
public sealed class QaWebhookNotifier
{
    private readonly HttpClient _http;
    private readonly string? _url;
    private readonly string? _secret;
    private readonly ILogger<QaWebhookNotifier> _log;

    public QaWebhookNotifier(HttpClient http, IConfiguration cfg, ILogger<QaWebhookNotifier> log)
    {
        _http = http;
        _log = log;
        _url = cfg["QA_WEBHOOK_URL"];
        _secret = cfg["QA_WEBHOOK_SECRET"];
    }

    /// <summary>
    /// Isinya sengaja minim: tanpa deskripsi, catatan, atau nama orang internal.
    /// </summary>
    public void NotifyFindingResolved(QaFindingRow f, long telegramId)
    {
        if (string.IsNullOrWhiteSpace(_url)) return;

        var payload = new
        {
            @event = "finding.resolved",
            telegram_id = telegramId,
            finding_id = f.Id,
            bug_ref = f.BugRef,
            project = f.ProjectName,
            title = f.Title,
            description = f.Description,
            reported_by_id = f.ReportedById,
            reported_by_name = f.ReportedByName,
            reported_by_role = f.ReportedByRole,
            retest_status = f.RetestStatus,
            retest_note = f.RetestNote,
            status = "Resolved",
        };

        Send(payload, f.Id);
    }

    /// <summary>
    /// Progres selain retest OK: Confirm, In progress, Done, dibuka kembali, dan seterusnya.
    /// note berisi alasan bila laporan ditutup tim karena bukan bug; selain itu null.
    /// </summary>
    public void NotifyStatusChanged(QaFindingRow f, long telegramId, string status,
        string? checkStatus, string? note = null)
    {
        if (string.IsNullOrWhiteSpace(_url)) return;

        Send(new
        {
            @event = "finding.status_changed",
            telegram_id = telegramId,
            finding_id = f.Id,
            bug_ref = f.BugRef,
            project = f.ProjectName,
            title = f.Title,
            status,
            check_status = checkStatus,
            note,
        }, f.Id);
    }

    /// <summary>Pertanyaan tim untuk pelapor. False bila webhook belum dikonfigurasi.</summary>
    public bool NotifyInfoRequested(QaFindingRow f, long telegramId, string question)
    {
        if (string.IsNullOrWhiteSpace(_url)) return false;

        Send(new
        {
            @event = "finding.info_requested",
            telegram_id = telegramId,
            finding_id = f.Id,
            bug_ref = f.BugRef,
            project = f.ProjectName,
            title = f.Title,
            question,
        }, f.Id);
        return true;
    }

    /// <summary>Minta tim AI membuat rangkuman ide bulanan. False bila webhook belum dikonfigurasi.</summary>
    public bool NotifyIdeaSummaryRequested(int summaryId, string period)
    {
        if (string.IsNullOrWhiteSpace(_url)) return false;

        Send(new
        {
            @event = "ideas.summary_requested",
            summary_id = summaryId,
            period,
        }, summaryId);
        return true;
    }

    // Fire-and-forget: tombol di web tidak boleh menunggu atau gagal karena webhook.
    private void Send(object payload, int findingId)
    {
        _ = Task.Run(async () =>
        {
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Post, _url)
                {
                    Content = JsonContent.Create(payload),
                };
                if (!string.IsNullOrEmpty(_secret))
                    req.Headers.Add("X-Api-Key", _secret);

                using var res = await _http.SendAsync(req);
                if (!res.IsSuccessStatusCode)
                    _log.LogWarning("QA webhook mengembalikan {Status} untuk temuan {Id}",
                        (int)res.StatusCode, findingId);
            }
            catch (Exception ex)
            {
                _log.LogWarning(ex, "QA webhook gagal dikirim untuk temuan {Id}", findingId);
            }
        });
    }
}
