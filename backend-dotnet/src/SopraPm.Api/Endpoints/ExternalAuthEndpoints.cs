using System.Net.Mail;
using System.Text;
using Microsoft.Data.SqlClient;
using SopraPm.Api.Auth;
using SopraPm.Api.Data;
using SopraPm.Api.Http;
using SopraPm.Api.Models;

namespace SopraPm.Api.Endpoints;

/// <summary>
/// Daftar, login, dan profil user eksternal. Akun baru belum bisa melihat proyek
/// apa pun sampai Super Admin atau PM memberinya akses.
/// </summary>
public static class ExternalAuthEndpoints
{
    private const int MaxNameLength = 120;
    private const int MaxEmailLength = 200;
    private const int MinPasswordLength = 8;
    // BCrypt mengabaikan karakter setelah 72 byte.
    private const int MaxPasswordBytes = 72;

    public static void MapExternalAuthEndpoints(this WebApplication app)
    {
        var external = app.MapGroup("/api/external");

        external.MapPost("/register", async (
            ExternalRegisterRequest data, Db db, AuthService authService) =>
        {
            await ExternalSchema.RequireAsync(db);

            var name = ValidName(data.Name);
            var email = ValidEmail(data.Email);
            var password = data.Password ?? "";
            CheckPassword(password);

            int id;
            try
            {
                id = await db.InsertReturningIdAsync(
                    "INSERT INTO dbo.ExternalUsers (Name, Email, PasswordHash) VALUES (@p0, @p1, @p2)",
                    SqlParams.Positional(name, email, AuthService.HashPassword(password)));
            }
            // 2601 dan 2627: melanggar unik, di sini hanya mungkin dari Email.
            catch (SqlException ex) when (ex.Number is 2601 or 2627)
            {
                throw new ApiException(409, "Email sudah terdaftar.");
            }

            return SignIn(await FetchAsync(db, id), authService);
        });

        external.MapPost("/login", async (LoginRequest data, Db db, AuthService authService) =>
        {
            await ExternalSchema.RequireAsync(db);

            var row = await db.FetchOneAsync<ExternalUserRow>(
                "SELECT * FROM dbo.ExternalUsers WHERE Email=@p0",
                SqlParams.Positional(NormalizeEmail(data.Email)));

            if (row is null || !AuthService.VerifyPassword(data.Password, row.PasswordHash))
                throw new ApiException(401, "Invalid email or password");

            return SignIn(row, authService);
        });

        external.MapGet("/me", (HttpContext http) => ToDto(http.CurrentExternalUser()))
            .RequireExternalBearer();
    }

    private static string NormalizeEmail(string? email) =>
        (email ?? "").Trim().ToLowerInvariant();

    // Dipakai juga oleh admin saat mengubah akun (ExternalMemberEndpoints).
    internal static string ValidName(string? value)
    {
        var name = (value ?? "").Trim();
        if (name.Length == 0 || name.Length > MaxNameLength)
            throw ApiException.BadRequest($"Nama wajib diisi, maksimal {MaxNameLength} karakter.");
        return name;
    }

    internal static string ValidEmail(string? value)
    {
        var email = NormalizeEmail(value);
        if (email.Length > MaxEmailLength
            || !MailAddress.TryCreate(email, out var parsed) || parsed.Address != email)
            throw ApiException.BadRequest("Format email tidak valid.");
        return email;
    }

    internal static void CheckPassword(string password)
    {
        if (password.Length < MinPasswordLength
            || Encoding.UTF8.GetByteCount(password) > MaxPasswordBytes)
            throw ApiException.BadRequest(
                $"Password minimal {MinPasswordLength} dan maksimal {MaxPasswordBytes} karakter.");
    }

    private static ExternalLoginResponse SignIn(ExternalUserRow row, AuthService authService) => new()
    {
        AccessToken = authService.CreateAccessToken(
            row.Id, row.Email, role: null, kind: AuthService.ExternalKind),
        User = ToDto(row),
    };

    // PasswordHash sengaja tidak pernah ikut keluar.
    private static ExternalUserDto ToDto(ExternalUserRow row) => new()
    {
        Id = row.Id,
        Name = row.Name,
        Email = row.Email,
        TelegramLinked = row.TelegramId is not null,
    };

    private static async Task<ExternalUserRow> FetchAsync(Db db, int id) =>
        await db.FetchOneAsync<ExternalUserRow>(
            "SELECT * FROM dbo.ExternalUsers WHERE Id=@p0", SqlParams.Positional(id))
        ?? throw ApiException.NotFound("External user not found");
}
