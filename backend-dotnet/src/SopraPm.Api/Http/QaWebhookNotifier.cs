using System.Net.Http.Json;
using SopraPm.Api.Data;

namespace SopraPm.Api.Http;

/// <summary>
/// Melempar data ke webhook tim AI saat developer menanggapi temuan QA.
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

    public void NotifyFindingChecked(QaFindingRow f)
    {
        if (string.IsNullOrWhiteSpace(_url)) return;

        var payload = new
        {
            @event = "finding.checked",
            finding_id = f.Id,
            bug_ref = f.BugRef,
            project = f.ProjectName,
            title = f.Title,
            description = f.Description,
            check_status = f.CheckStatus,
            check_note = f.CheckNote,
            check_by = f.CheckByName,
            check_at = f.CheckAt is DateTime checkAt ? DateTime.SpecifyKind(checkAt, DateTimeKind.Utc) : (DateTime?)null,
            tester = f.ReportedByName,
            retest_by = f.RetestByName,
        };

        // Fire-and-forget: tombol Done tidak boleh menunggu atau gagal karena webhook.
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
                        (int)res.StatusCode, f.Id);
            }
            catch (Exception ex)        
            {
                _log.LogWarning(ex, "QA webhook gagal dikirim untuk temuan {Id}", f.Id);
            }
        });
    }
}