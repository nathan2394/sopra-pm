using System.Net.Http.Json;

namespace SopraPm.Api.Http;

/// <summary>
/// Mengirim komentar dan jawaban Q&amp;A Weekly Summary ke webhook tim AI, yang meneruskannya ke Telegram.
/// URL dan kuncinya terpisah dari <see cref="QaWebhookNotifier"/>.
/// Mati otomatis bila WEEKLY_WEBHOOK_URL kosong.
/// </summary>
public sealed class WeeklyWebhookNotifier
{
    private readonly HttpClient _http;
    private readonly string? _url;
    private readonly string? _secret;
    private readonly ILogger<WeeklyWebhookNotifier> _log;

    public WeeklyWebhookNotifier(HttpClient http, IConfiguration cfg, ILogger<WeeklyWebhookNotifier> log)
    {
        _http = http;
        _log = log;
        _url = cfg["WEEKLY_WEBHOOK_URL"];
        _secret = cfg["WEEKLY_WEBHOOK_SECRET"];
    }

    /// <summary>True bila webhook menerima. Isi pesan tidak ditulis ke log.</summary>
    public async Task<bool> SendAsync(object payload, int id)
    {
        if (string.IsNullOrWhiteSpace(_url)) return false;

        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, _url)
            {
                Content = JsonContent.Create(payload),
            };
            if (!string.IsNullOrEmpty(_secret))
                req.Headers.Add("X-Api-Key", _secret);

            using var res = await _http.SendAsync(req);
            if (res.IsSuccessStatusCode) return true;

            _log.LogWarning("Webhook Weekly mengembalikan {Status} untuk komentar atau Q&A {Id}",
                (int)res.StatusCode, id);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Webhook Weekly gagal dikirim untuk komentar atau Q&A {Id}", id);
        }
        return false;
    }
}
