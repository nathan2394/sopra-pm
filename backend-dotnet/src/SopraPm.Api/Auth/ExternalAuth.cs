using SopraPm.Api.Data;
using SopraPm.Api.Http;

namespace SopraPm.Api.Auth;

/// <summary>
/// Pasangan RequireAuthFilter untuk user eksternal: hanya menerima token berjenis
/// "external" dan mencarinya di dbo.ExternalUsers.
/// </summary>
public sealed class RequireExternalFilter : IEndpointFilter
{
    public const string CurrentUserKey = "SopraPm.CurrentExternalUser";

    private readonly AuthService _auth;
    private readonly Db _db;

    public RequireExternalFilter(AuthService auth, Db db)
    {
        _auth = auth;
        _db = db;
    }

    public async ValueTask<object?> InvokeAsync(
        EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;

        var token = RequireAuthFilter.ReadBearerToken(http);
        if (string.IsNullOrWhiteSpace(token))
            throw ApiException.Unauthorized("Not authenticated");

        var identity = await _auth.DecodeAccessTokenAsync(token);
        if (identity.FindFirst(AuthService.KindClaim)?.Value != AuthService.ExternalKind)
            throw ApiException.Forbidden("Halaman ini khusus user eksternal.");
        if (!int.TryParse(identity.FindFirst("sub")?.Value, out var userId))
            throw ApiException.Unauthorized("Invalid token");

        await ExternalSchema.RequireAsync(_db);
        var row = await _db.FetchOneAsync<ExternalUserRow>(
            "SELECT * FROM dbo.ExternalUsers WHERE Id=@p0", SqlParams.Positional(userId))
            ?? throw ApiException.Unauthorized("Account disabled");

        http.Items[CurrentUserKey] = row;
        return await next(context);
    }
}

/// <summary>Tabel user eksternal baru ada setelah migrasi 021.</summary>
public static class ExternalSchema
{
    public static async Task<bool> ExistsAsync(Db db) =>
        await db.FetchOneAsync<int>(
           """
           SELECT CASE WHEN OBJECT_ID('dbo.ExternalUsers', 'U') IS NULL OR OBJECT_ID('dbo.ProjectMembers', 'U') IS NULL OR COL_LENGTH('dbo.QaFindings', 'ReportedByExternalId') IS NULL THEN 0 ELSE 1 END
           """) == 1;

    public static async Task RequireAsync(Db db)
    {
        if (!await ExistsAsync(db))
            throw ApiException.ServiceUnavailable(
                "Fitur user eksternal belum aktif. Jalankan migrasi 021.");
    }
}

public static class ExternalAuthExtensions
{
    public static TBuilder RequireExternalBearer<TBuilder>(this TBuilder builder)
        where TBuilder : IEndpointConventionBuilder
    {
        builder.AddEndpointFilter<TBuilder, RequireExternalFilter>();
        builder.WithMetadata(new RequiresBearerAttribute());
        return builder;
    }

    /// <summary>Hanya berlaku di route yang memakai RequireExternalBearer.</summary>
    public static ExternalUserRow CurrentExternalUser(this HttpContext http) =>
        http.Items[RequireExternalFilter.CurrentUserKey] as ExternalUserRow
        ?? throw new InvalidOperationException("No authenticated external user on this request.");
}
