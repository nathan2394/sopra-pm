using Dapper;
using SopraPm.Api.Data;
using SopraPm.Api.Http;
using SopraPm.Api.Models;

namespace SopraPm.Api.Endpoints;

/// <summary>
/// Jalur untuk penjadwal tim AI (n8n): memasukkan video YouTube mingguan ke
/// Weekly Presenter. Memakai kunci X-Api-Key, bukan login. Tidak ada bot Telegram.
/// </summary>
public static class BotPresentationEndpoints
{
    private const string KeyHeader = "X-Api-Key";

    public sealed class BotProjectDto
    {
        public int Id { get; init; }
        public string Name { get; init; } = "";
        public string? Code { get; init; }
    }

    // Sengaja minim: tanpa email atau data akun. TelegramId ada supaya bot bisa
    // menandai (mention) anggota tim; null bila anggota belum menautkan Telegram.
    public sealed class BotTeamMemberDto
    {
        public int Id { get; init; }
        public string Name { get; init; } = "";
        public string Role { get; init; } = "";
        public long? TelegramId { get; init; }
    }

    // Seperti PresentationCreate, tetapi proyek boleh dicari lewat kodenya.
    public sealed class BotPresentationCreate
    {
        public int? ProjectId { get; set; }
        public string? ProjectCode { get; set; }
        public int? PresenterId { get; set; }
        public string? WeekStart { get; set; }
        public string? Title { get; set; }
        public string? Description { get; set; }
        public string? Url { get; set; }
        public int? SortOrder { get; set; }
        // Q&A dari deskripsi YouTube. Kosong atau tidak dikirim = Q&A lama tidak disentuh.
        public List<PresentationQaItem>? Qa { get; set; }
    }

    public static void MapBotPresentationEndpoints(this WebApplication app)
    {
        // Agar AI tahu project_id / code yang boleh dipakai.
        app.MapGet("/api/bot/projects", async (
            HttpContext http, Db db, IConfiguration cfg) =>
        {
            BotEndpoints.RequireBotKey(http, cfg, KeyHeader);
            return await db.FetchAllAsync<BotProjectDto>(
                "SELECT Id, Name, Code FROM dbo.Projects ORDER BY Name",
                SqlParams.Positional());
        });

        // Agar AI tahu presenter_id yang boleh dipakai.
        app.MapGet("/api/bot/team", async (
            HttpContext http, Db db, IConfiguration cfg) =>
        {
            BotEndpoints.RequireBotKey(http, cfg, KeyHeader);
            return await db.FetchAllAsync<BotTeamMemberDto>(
                "SELECT Id, Name, Role, TelegramId FROM dbo.TeamMembers ORDER BY Name",
                SqlParams.Positional());
        });

        // Semua presentasi apa adanya; tim AI memfilter sendiri sebelum menambah video.
        app.MapGet("/api/bot/presentations", async (
            HttpContext http, Db db, IConfiguration cfg) =>
        {
            BotEndpoints.RequireBotKey(http, cfg, KeyHeader);
            var rows = await db.FetchAllAsync<PresentationRow>(
                PresentationEndpoints.SelectSql + " ORDER BY w.WeekStart DESC, w.SortOrder, w.Id",
                SqlParams.Positional());
            return rows.Select(r => r.ToDto()).ToList();
        });

        // Video yang sudah ada dijawab 200 "exists", bukan error, supaya
        // penjadwal harian yang mengirim ulang tidak dianggap gagal.
        app.MapPost("/api/bot/presentations", async (
            BotPresentationCreate data, HttpContext http, Db db, IConfiguration cfg) =>
        {
            BotEndpoints.RequireBotKey(http, cfg, KeyHeader);

            var url = (data.Url ?? "").Trim();
            if (url.Length == 0) throw ApiException.BadRequest("url wajib diisi.");
            var videoId = ProjectVideos.ExtractId(url)
                ?? throw ApiException.BadRequest("Itu bukan link YouTube.");

            var projectId = data.ProjectId ?? 0;
            if (projectId <= 0 && !string.IsNullOrWhiteSpace(data.ProjectCode))
            {
                projectId = await db.FetchOneAsync<int?>(
                    "SELECT TOP 1 Id FROM dbo.Projects WHERE Code=@p0",
                    SqlParams.Positional(data.ProjectCode.Trim())) ?? 0;
            }
            if (projectId <= 0)
                throw ApiException.BadRequest("project_id atau project_code wajib diisi.");
            await PresentationEndpoints.EnsureProjectAsync(db, projectId);

            // Id yang salah akan gagal di FK; dijawab 400 supaya bot tahu sebabnya.
            if (data.PresenterId is int presenterId
                && await db.FetchOneAsync<int>(
                    "SELECT COUNT(*) FROM dbo.TeamMembers WHERE Id=@p0",
                    SqlParams.Positional(presenterId)) == 0)
                throw ApiException.BadRequest("presenter_id tidak dikenal.");

            var week = PresentationEndpoints.MondayOf(data.WeekStart)
                ?? PresentationEndpoints.MondayOf(DateTime.UtcNow)!.Value;

            // Diperiksa sebelum menyimpan apa pun, supaya kiriman yang salah tidak masuk setengah.
            var qa = PresentationQaEndpoints.Normalize(data.Qa);

            var clash = await db.FetchOneAsync<int?>(
                "SELECT TOP 1 Id FROM dbo.WeeklyPresentations WHERE ProjectId=@p0 AND WeekStart=@p1 AND VideoId=@p2",
                SqlParams.Positional(projectId, week, videoId));
            if (clash is int existingId)
            {
                // Q&A selalu mengikuti YouTube, kecuali kiriman ini tidak membawanya.
                var changed = qa.Count > 0
                    && !PresentationQaEndpoints.Same(
                        await PresentationQaEndpoints.LoadAsync(db, existingId), qa);
                if (changed)
                    await db.TransactionAsync(async (conn, transaction) =>
                    {
                        await PresentationQaEndpoints.ReplaceAsync(conn, transaction, existingId, qa);
                        return 0;
                    });

                return Results.Ok(new
                {
                    status = "exists",
                    qa_updated = changed,
                    presentation = await PresentationEndpoints.FetchOneOrThrowAsync(db, existingId),
                });
            }

            // Rekaman dan Q&A masuk bersama, atau tidak sama sekali.
            var newId = await db.TransactionAsync(async (conn, transaction) =>
            {
                var id = await conn.ExecuteScalarAsync<int>(
                    """
                    INSERT INTO dbo.WeeklyPresentations
                           (ProjectId, PresenterId, WeekStart, Title, [Description], VideoUrl, VideoId, SortOrder)
                    VALUES (@p0, @p1, @p2, @p3, @p4, @p5, @p6, @p7);
                    SELECT CAST(SCOPE_IDENTITY() AS INT);
                    """,
                    SqlParams.Positional(projectId, data.PresenterId, week,
                        PresentationEndpoints.Trimmed(data.Title),
                        PresentationEndpoints.Trimmed(data.Description),
                        url, videoId, data.SortOrder ?? 0),
                    transaction);
                if (qa.Count > 0)
                    await PresentationQaEndpoints.ReplaceAsync(conn, transaction, id, qa);
                return id;
            });

            return Results.Ok(new
            {
                status = "created",
                qa_updated = qa.Count > 0,
                presentation = await PresentationEndpoints.FetchOneOrThrowAsync(db, newId),
            });
        });
    }
}
