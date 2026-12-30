using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using SopraPm.Api.Auth;
using SopraPm.Api.Data;
using SopraPm.Api.Http;

namespace SopraPm.Api.Endpoints;

/// <summary>
/// Jalur untuk bot Telegram (n8n). Bot mengirim Telegram ID; email hanya dipakai
/// sekali untuk menautkan. Setelah tertaut, Telegram ID saja sudah cukup.
/// </summary>
public static class BotEndpoints
{
    // Token bot berlaku 7 hari; bot meminta yang baru lewat identify.
    private const int TokenMinutes = 10080;

    public sealed class BotIdentifyRequest
    {
        public long? TelegramId { get; set; }
        public string? Email { get; set; }
    }

    public sealed class BotLogoutRequest
    {
        public long? TelegramId { get; set; }
    }

    public sealed class BotIdentifyResponse
    {
        public string Status { get; init; } = "";
        public string? AccessToken { get; init; }
        public string? Name { get; init; }
    }

    public sealed class BotIdeaSummaryPost
    {
        public int? SummaryId { get; set; }
        public string? Period { get; set; }
        public string? Status { get; set; }              // done atau failed
        public string? Summary { get; set; }
        public string? ImpactHighlight { get; set; }
        public List<IdeaEndpoints.IdeaThemeInput>? Themes { get; set; }
        public List<string>? ActionPlan { get; set; }
        public string? RenderedText { get; set; }
        public string? Error { get; set; }
    }

    public sealed class BotIdeaDto
    {
        public int Id { get; init; }
        public int ProjectId { get; init; }
        public string ProjectName { get; init; } = "";
        public string Idea { get; init; } = "";
        public int? ImpactRating { get; init; }   // 10, 8, 5, 2; null hanya untuk ide lama
        public string Period { get; init; } = "";
        public DateTime CreatedAt { get; init; }
        public int ReporterId { get; init; }
    }

    // Di luar filter token: bot memakai kunci rahasia, bukan login.
    public static void MapBotEndpoints(this WebApplication app)
    {
        app.MapPost("/api/bot/identify", async (
            BotIdentifyRequest data, HttpContext http, Db db,
            AuthService auth, IConfiguration cfg) =>
        {
            RequireBotKey(http, cfg);
            await ExternalSchema.RequireAsync(db);

            if (data.TelegramId is null or <= 0)
                throw ApiException.BadRequest("telegram_id wajib diisi.");
            var telegramId = data.TelegramId.Value;

            // 1) Sudah tertaut: dikenali dari Telegram ID saja.
            var linked = await db.FetchOneAsync<ExternalUserRow>(
                "SELECT * FROM dbo.ExternalUsers WHERE TelegramId=@p0",
                SqlParams.Positional(telegramId));
            if (linked is not null) return Ok(auth, linked);

            // 2) Belum tertaut dan belum ada email: minta email.
            var email = (data.Email ?? "").Trim().ToLowerInvariant();
            if (email.Length == 0) return new BotIdentifyResponse { Status = "need_email" };

            // 3) Tautkan hanya bila akun itu belum punya Telegram ID. Satu perintah
            //    saja, jadi dua klaim bersamaan tidak bisa sama-sama berhasil.
            int affected;
            try
            {
                affected = await db.ExecuteAsync(
                    "UPDATE dbo.ExternalUsers SET TelegramId=@p0 WHERE Email=@p1 AND TelegramId IS NULL",
                    SqlParams.Positional(telegramId, email));
            }
            catch (SqlException ex) when (ex.Number is 2601 or 2627)
            {
                affected = 0;
            }

            // Email tidak ada dan akun yang sudah tertaut sengaja dijawab sama,
            // supaya orang tidak bisa mengecek email siapa yang terdaftar.
            if (affected == 0) return new BotIdentifyResponse { Status = "rejected" };

            var row = await db.FetchOneAsync<ExternalUserRow>(
                "SELECT * FROM dbo.ExternalUsers WHERE TelegramId=@p0",
                SqlParams.Positional(telegramId))
                ?? throw ApiException.NotFound("External user not found");
            return Ok(auth, row);
        });

        // Pelapor melepas tautan Telegram dari bot. Jawabannya selalu sama,
        // supaya orang tidak bisa mengecek ID mana yang tertaut.
        app.MapPost("/api/bot/logout", async (
            BotLogoutRequest data, HttpContext http, Db db, IConfiguration cfg) =>
        {
            RequireBotKey(http, cfg);
            await ExternalSchema.RequireAsync(db);

            if (data.TelegramId is null or <= 0)
                throw ApiException.BadRequest("telegram_id wajib diisi.");

            await db.ExecuteAsync(
                "UPDATE dbo.ExternalUsers SET TelegramId=NULL WHERE TelegramId=@p0",
                SqlParams.Positional(data.TelegramId.Value));
            return Results.Ok(new { ok = true });
        });

        // Untuk tim AI: semua usulan satu bulan. Hanya ID pelapor, tanpa nama dan email.
        app.MapGet("/api/bot/ideas", async (
            string? period, int? project_id, HttpContext http, Db db, IConfiguration cfg) =>
        {
            RequireBotKey(http, cfg);
            await ExternalQaEndpoints.RequireIdeaSchemaAsync(db);

            if (string.IsNullOrWhiteSpace(period))
                throw ApiException.BadRequest("period wajib diisi (YYYY-MM).");
            ExternalQaEndpoints.RequirePeriod(period);

            var values = new List<object?> { period };
            var where = "i.Period=@p0";
            if (project_id.HasValue)
            {
                where += " AND i.ProjectId=@p1";
                values.Add(project_id.Value);
            }
            return await db.FetchAllAsync<BotIdeaDto>(
                $"""
                SELECT i.Id, i.ProjectId, p.Name AS ProjectName, i.IdeaText AS Idea,
                       CAST(i.ImpactRating AS INT) AS ImpactRating, i.Period, i.CreatedAt,
                       i.ExternalUserId AS ReporterId
                  FROM dbo.IdeaSubmissions i
                  JOIN dbo.Projects p ON p.Id = i.ProjectId
                 WHERE {where}
                 ORDER BY p.Name, i.CreatedAt, i.Id
                """,
                SqlParams.Positional(values));
        });

        // Hasil rangkuman dari tim AI. Mengirim ulang dengan summary_id yang sama menimpa hasil lama.
        app.MapPost("/api/bot/idea-summaries", async (
            BotIdeaSummaryPost data, HttpContext http, Db db, IConfiguration cfg) =>
        {
            RequireBotKey(http, cfg);
            await ExternalQaEndpoints.RequireIdeaSchemaAsync(db);
            await IdeaEndpoints.RequireSummarySchemaAsync(db);

            if (data.SummaryId is null or <= 0)
                throw ApiException.BadRequest("summary_id wajib diisi.");
            if (string.IsNullOrWhiteSpace(data.Period))
                throw ApiException.BadRequest("period wajib diisi (YYYY-MM).");
            ExternalQaEndpoints.RequirePeriod(data.Period);

            var storedPeriod = await db.FetchOneAsync<string>(
                "SELECT Period FROM dbo.IdeaSummaries WHERE Id = @p0",
                SqlParams.Positional(data.SummaryId.Value))
                ?? throw ApiException.NotFound("Summary not found");
            if (storedPeriod != data.Period)
                throw ApiException.BadRequest("period tidak cocok dengan permintaan.");

            var status = (data.Status ?? "").Trim().ToLowerInvariant();
            if (status == "failed")
            {
                await db.ExecuteAsync(
                    "UPDATE dbo.IdeaSummaries SET Status = 'Failed' WHERE Id = @p0",
                    SqlParams.Positional(data.SummaryId.Value));
                return Results.Ok(new { ok = true });
            }
            if (status != "done")
                throw ApiException.BadRequest("status harus done atau failed.");

            var summary = (data.Summary ?? "").Trim();
            if (summary.Length == 0) throw ApiException.BadRequest("summary wajib diisi.");
            if (summary.Length > 8000) throw ApiException.BadRequest("summary maksimal 8000 karakter.");
            var highlight = (data.ImpactHighlight ?? "").Trim();
            if (highlight.Length > 4000)
                throw ApiException.BadRequest("impact_highlight maksimal 4000 karakter.");
            var rendered = (data.RenderedText ?? "").Trim();
            if (rendered.Length > 20000)
                throw ApiException.BadRequest("rendered_text maksimal 20000 karakter.");

            var themes = data.Themes ?? throw ApiException.BadRequest("themes wajib diisi.");
            var seen = new HashSet<int>();
            var clean = new List<IdeaEndpoints.IdeaThemeInput>();
            foreach (var t in themes)
            {
                var name = (t.Name ?? "").Trim();
                if (name.Length == 0 || name.Length > 200)
                    throw ApiException.BadRequest("Nama tema wajib diisi, maksimal 200 karakter.");
                var description = (t.Description ?? "").Trim();
                if (description.Length > 1000)
                    throw ApiException.BadRequest("Deskripsi tema maksimal 1000 karakter.");
                if (t.IdeaIds is null || t.IdeaIds.Count == 0)
                    throw ApiException.BadRequest($"Tema \"{name}\" harus punya idea_ids.");
                foreach (var id in t.IdeaIds)
                    if (!seen.Add(id))
                        throw ApiException.BadRequest(
                            $"Satu ide hanya boleh masuk satu tema (id {id}).");
                clean.Add(new IdeaEndpoints.IdeaThemeInput
                {
                    Name = name,
                    Description = description.Length == 0 ? null : description,
                    IdeaIds = t.IdeaIds,
                });
            }

            // Rencana aksi opsional: butir kosong dibuang, kiriman lama tanpa field ini tetap diterima.
            var plan = new List<string>();
            foreach (var raw in data.ActionPlan ?? new List<string>())
            {
                var item = (raw ?? "").Trim();
                if (item.Length == 0) continue;
                if (item.Length > 1000)
                    throw ApiException.BadRequest("Tiap butir action_plan maksimal 1000 karakter.");
                plan.Add(item);
            }
            if (plan.Count > 10)
                throw ApiException.BadRequest("action_plan maksimal 10 butir.");

            if (seen.Count > 0)
            {
                var valid = await db.FetchAllAsync<int>(
                    $"SELECT Id FROM dbo.IdeaSubmissions WHERE Period = @p0 AND {ProjectAccess.InClause("Id", seen.ToList())}",
                    SqlParams.Positional(data.Period));
                var missing = seen.Except(valid).ToList();
                if (missing.Count > 0)
                    throw ApiException.BadRequest(
                        $"idea_ids bukan milik bulan {data.Period}: {string.Join(", ", missing)}.");
            }

            await db.ExecuteAsync(
                """
                UPDATE dbo.IdeaSummaries
                   SET Status = 'Done', CompletedAt = SYSUTCDATETIME(),
                       Summary = @p1, ImpactHighlight = @p2, ThemesJson = @p3, RenderedText = @p4,
                       IdeaCountAtGeneration =
                           (SELECT COUNT(*) FROM dbo.IdeaSubmissions WHERE Period = @p5)
                 WHERE Id = @p0
                """,
                SqlParams.Positional(
                    data.SummaryId.Value, summary,
                    highlight.Length == 0 ? null : highlight,
                    JsonSerializer.Serialize(
                        new IdeaEndpoints.StoredSummary { Themes = clean, ActionPlan = plan }),
                    rendered.Length == 0 ? null : rendered,
                    data.Period));
            return Results.Ok(new { ok = true });
        });
    }

    // Untuk Super Admin atau PM, di grup yang memakai token internal.
    public static RouteGroupBuilder MapBotAdminEndpoints(this RouteGroupBuilder api)
    {
        api.MapDelete("/external-users/{userId:int}/telegram", async (
            int userId, HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireProjectManagerAsync(db, http.CurrentUser());
            await ExternalSchema.RequireAsync(db);
            var affected = await db.ExecuteAsync(
                "UPDATE dbo.ExternalUsers SET TelegramId=NULL WHERE Id=@p0",
                SqlParams.Positional(userId));
            if (affected == 0) throw ApiException.NotFound("External user not found");
            return Results.Ok(new { ok = true });
        });
        return api;
    }

    private static BotIdentifyResponse Ok(AuthService auth, ExternalUserRow row) => new()
    {
        Status = "ok",
        Name = row.Name,
        AccessToken = auth.CreateAccessToken(
            row.Id, row.Email, role: null, kind: AuthService.ExternalKind,
            expireMinutes: TokenMinutes),
    };

    // Dibandingkan lewat hash supaya waktu pengecekan tidak membocorkan isi kunci.
    internal static void RequireBotKey(
        HttpContext http, IConfiguration cfg, string header = "X-Bot-Key")
    {
        var expected = cfg["TELEGRAM_BOT_SECRET"];
        if (string.IsNullOrWhiteSpace(expected))
            throw ApiException.ServiceUnavailable("Bot Telegram belum dikonfigurasi.");

        var given = http.Request.Headers[header].ToString();
        var a = SHA256.HashData(Encoding.UTF8.GetBytes(given));
        var b = SHA256.HashData(Encoding.UTF8.GetBytes(expected));
        if (!CryptographicOperations.FixedTimeEquals(a, b))
            throw ApiException.Unauthorized($"Invalid {header}");
    }
}
