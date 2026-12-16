using System.Security.Cryptography;
using System.Text;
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
    private static void RequireBotKey(HttpContext http, IConfiguration cfg)
    {
        var expected = cfg["TELEGRAM_BOT_SECRET"];
        if (string.IsNullOrWhiteSpace(expected))
            throw ApiException.ServiceUnavailable("Bot Telegram belum dikonfigurasi.");

        var given = http.Request.Headers["X-Bot-Key"].ToString();
        var a = SHA256.HashData(Encoding.UTF8.GetBytes(given));
        var b = SHA256.HashData(Encoding.UTF8.GetBytes(expected));
        if (!CryptographicOperations.FixedTimeEquals(a, b))
            throw ApiException.Unauthorized("Invalid bot key");
    }
}
