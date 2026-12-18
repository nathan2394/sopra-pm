using System.Text.Json.Serialization;
using Dapper;
using SopraPm.Api.Auth;
using SopraPm.Api.Data;
using SopraPm.Api.Http;

namespace SopraPm.Api.Endpoints;

/// <summary>
/// Super Admin atau PM memilihkan proyek untuk user eksternal.
/// Hasilnya tidak memuat password hash maupun Telegram ID.
/// </summary>
public static class ExternalMemberEndpoints
{
    public sealed class ExternalUserListItem
    {
        public int Id { get; init; }
        public string Name { get; init; } = "";
        public string Email { get; init; } = "";
        public int ProjectCount { get; init; }
        public bool TelegramLinked { get; init; }
        public List<int> ProjectIds { get; set; } = new();

        // Ringkasan laporan dari dbo.QaFindings.ReportedByExternalId.
        public int ReportCount { get; init; }
        public int OpenCount { get; init; }
        [JsonIgnore] public DateTime? LastReport { get; init; }
        public string? LastReportAt => RowHelpers.Iso(LastReport);
    }

    private sealed class MemberLink
    {
        public int ProjectId { get; init; }
        public int ExternalUserId { get; init; }
    }

    public sealed class ExternalMember
    {
        public int Id { get; init; }
        public string Name { get; init; } = "";
        public string Email { get; init; } = "";
    }

    public sealed class ExternalMembersUpdate
    {
        public List<int> ExternalUserIds { get; set; } = new();
    }

    // Semua field opsional: hanya yang dikirim yang diubah.
    public sealed class ExternalUserUpdate
    {
        public string? Name { get; set; }
        public string? Email { get; set; }
        public string? Password { get; set; }
    }

    public static RouteGroupBuilder MapExternalMemberEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/external-users", async (HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireProjectManagerAsync(db, http.CurrentUser());
            await ExternalSchema.RequireAsync(db);
            var users = (await db.FetchAllAsync<ExternalUserListItem>(
                """
                SELECT u.Id, u.Name, u.Email,
                       (SELECT COUNT(*) FROM dbo.ProjectMembers pm
                         WHERE pm.ExternalUserId = u.Id) AS ProjectCount,
                       CAST(CASE WHEN u.TelegramId IS NULL THEN 0 ELSE 1 END AS bit) AS TelegramLinked,
                       ISNULL(r.ReportCount, 0) AS ReportCount,
                       ISNULL(r.OpenCount, 0) AS OpenCount,
                       r.LastReport
                  FROM dbo.ExternalUsers u
                  LEFT JOIN (
                       -- Closed = retest OK atau di luar lingkup (sama dengan statusOf di FE).
                       SELECT ReportedByExternalId,
                              COUNT(*) AS ReportCount,
                              SUM(CASE WHEN RetestStatus IN (N'OK', N'Diluar Lingkup')
                                       THEN 0 ELSE 1 END) AS OpenCount,
                              MAX(CreatedAt) AS LastReport
                         FROM dbo.QaFindings
                        WHERE ReportedByExternalId IS NOT NULL
                        GROUP BY ReportedByExternalId
                  ) r ON r.ReportedByExternalId = u.Id
                 ORDER BY u.Name
                """)).ToList();

            // Satu query untuk proyek semua akun, supaya halaman tidak bertanya per proyek.
            var links = await db.FetchAllAsync<MemberLink>(
                "SELECT ProjectId, ExternalUserId FROM dbo.ProjectMembers");
            var byUser = links.ToLookup(l => l.ExternalUserId, l => l.ProjectId);
            foreach (var user in users)
                user.ProjectIds = byUser[user.Id].ToList();

            return users;
        });

        // Ubah nama, email, atau reset password. TelegramId tidak disentuh.
        api.MapPatch("/external-users/{userId:int}", async (
            int userId, ExternalUserUpdate data, HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireProjectManagerAsync(db, http.CurrentUser());
            await ExternalSchema.RequireAsync(db);

            var sets = new List<string>();
            var values = new List<object?>();
            if (data.Name is not null)
            {
                sets.Add($"Name=@p{values.Count}");
                values.Add(ExternalAuthEndpoints.ValidName(data.Name));
            }
            if (data.Email is not null)
            {
                sets.Add($"Email=@p{values.Count}");
                values.Add(ExternalAuthEndpoints.ValidEmail(data.Email));
            }
            if (!string.IsNullOrEmpty(data.Password))
            {
                ExternalAuthEndpoints.CheckPassword(data.Password);
                sets.Add($"PasswordHash=@p{values.Count}");
                values.Add(AuthService.HashPassword(data.Password));
            }
            if (sets.Count == 0) throw ApiException.BadRequest("Tidak ada yang diubah.");

            values.Add(userId);
            int affected;
            try
            {
                affected = await db.ExecuteAsync(
                    $"UPDATE dbo.ExternalUsers SET {string.Join(", ", sets)} WHERE Id=@p{values.Count - 1}",
                    SqlParams.Positional(values.ToArray()));
            }
            // 2601 dan 2627: melanggar unik, di sini hanya mungkin dari Email.
            catch (Microsoft.Data.SqlClient.SqlException ex) when (ex.Number is 2601 or 2627)
            {
                throw new ApiException(409, "Email sudah terdaftar.");
            }
            if (affected == 0) throw ApiException.NotFound("External user not found");

            return await db.FetchOneAsync<ExternalMember>(
                "SELECT Id, Name, Email FROM dbo.ExternalUsers WHERE Id=@p0",
                SqlParams.Positional(userId));
        });

        // Hanya akun tanpa laporan; laporan lama tidak boleh kehilangan pelapornya.
        api.MapDelete("/external-users/{userId:int}", async (
            int userId, HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireProjectManagerAsync(db, http.CurrentUser());
            await ExternalSchema.RequireAsync(db);

            var affected = await db.ExecuteAsync(
                """
                DELETE FROM dbo.ExternalUsers
                 WHERE Id=@p0
                   AND NOT EXISTS (SELECT 1 FROM dbo.QaFindings
                                    WHERE ReportedByExternalId=@p0)
                """,
                SqlParams.Positional(userId));
            if (affected == 0)
            {
                var reports = await db.FetchOneAsync<int>(
                    "SELECT COUNT(*) FROM dbo.QaFindings WHERE ReportedByExternalId=@p0",
                    SqlParams.Positional(userId));
                if (reports > 0)
                    throw ApiException.BadRequest(
                        $"Akun ini sudah punya {reports} laporan, jadi tidak bisa dihapus.");
                throw ApiException.NotFound("External user not found");
            }
            return Results.Ok(new { ok = true });
        });

        api.MapGet("/projects/{projectId:int}/external-members", async (
            int projectId, HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireProjectManagerAsync(db, http.CurrentUser());
            await ExternalSchema.RequireAsync(db);
            await ProjectEndpoints.FetchProjectDtoAsync(db, projectId);
            return await db.FetchAllAsync<ExternalMember>(
                """
                SELECT u.Id, u.Name, u.Email
                  FROM dbo.ProjectMembers pm
                  JOIN dbo.ExternalUsers u ON u.Id = pm.ExternalUserId
                 WHERE pm.ProjectId=@p0
                 ORDER BY u.Name
                """,
                SqlParams.Positional(projectId));
        });

        // Mengganti seluruh daftar akun eksternal untuk satu proyek.
        api.MapPut("/projects/{projectId:int}/external-members", async (
            int projectId, ExternalMembersUpdate data, HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireProjectManagerAsync(db, http.CurrentUser());
            await ExternalSchema.RequireAsync(db);
            await ProjectEndpoints.FetchProjectDtoAsync(db, projectId);

            var ids = data.ExternalUserIds.Distinct().ToList();
            if (ids.Count > 0)
            {
                var found = await db.FetchOneAsync<int>(
                    $"SELECT COUNT(*) FROM dbo.ExternalUsers WHERE Id IN ({string.Join(",", ids)})");
                if (found != ids.Count)
                    throw ApiException.BadRequest("Ada akun eksternal yang tidak ditemukan.");
            }

            await db.TransactionAsync(async (conn, transaction) =>
            {
                await conn.ExecuteAsync(
                    "DELETE FROM dbo.ProjectMembers WHERE ProjectId=@p0",
                    SqlParams.Positional(projectId),
                    transaction);
                foreach (var id in ids)
                    await conn.ExecuteAsync(
                        "INSERT INTO dbo.ProjectMembers (ProjectId, ExternalUserId) VALUES (@p0, @p1)",
                        SqlParams.Positional(projectId, id),
                        transaction);
                return ids.Count;
            });
            return Results.Ok(new { ok = true });
        });

        return api;
    }
}