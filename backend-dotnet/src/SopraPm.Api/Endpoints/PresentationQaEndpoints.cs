using Dapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using SopraPm.Api.Auth;
using SopraPm.Api.Data;
using SopraPm.Api.Http;
using SopraPm.Api.Models;

namespace SopraPm.Api.Endpoints;

/// <summary>
/// The Q&amp;A a presenter files alongside their recording.
///
/// Written on the Weekly Presenter page when the video goes up, and read
/// (never written) by the weekly dashboard's Q&amp;A tab. Both halves of each
/// pair are the presenter's own words, so unlike
/// <see cref="PresentationCommentEndpoints"/> there is no threading, no
/// delivery state and no per-author permission — anyone who may edit the
/// recording may edit its Q&amp;A.
///
/// The write is a whole-list replace rather than per-row CRUD: the form edits
/// the rows inline and saves once, so sending the final list is both simpler
/// for the client and atomic for a reader.
/// </summary>
public static class PresentationQaEndpoints
{
    public static RouteGroupBuilder MapPresentationQaEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/presentations/{id:int}/qa", async (int id, Db db) =>
        {
            await EnsurePresentationAsync(db, id);
            return await LoadAsync(db, id);
        });

        api.MapPut("/presentations/{id:int}/qa", async (
            int id, PresentationQaReplace data, HttpContext http, Db db) =>
        {
            await EnsurePresentationAsync(db, id);
            var rows = Normalize(data.Items);

            // Replace wholesale, inside one transaction: a reader never sees
            // the list half-rewritten, and a failed insert leaves the previous
            // Q&A intact rather than wiping it.
            await db.TransactionAsync(async (conn, transaction) =>
            {
                await ReplaceAsync(conn, transaction, id, rows, http.CurrentUser().Name);
                return 0;
            });

            return await LoadAsync(db, id);
        });

        // The dashboard's project chips mark which projects carry Q&A at all,
        // so the whole week comes back in one call rather than one per video.
        api.MapGet("/presentations/qa-counts", async (
            [FromQuery(Name = "week")] string? week, Db db) =>
            await LoadCountsAsync(db, week));

        // Answering from the weekly dashboard, where a reader actually meets
        // the open question — the Weekly Presenter form is the other way in.
        api.MapPatch("/presentations/{id:int}/qa/{qaId:int}", async (
            int id, int qaId, PresentationQaAnswer data, HttpContext http, Db db,
            WeeklyWebhookNotifier notifier) =>
        {
            var presentation = await PresentationCommentEndpoints.EnsurePresentationAsync(db, id);
            var before = (await LoadAsync(db, id)).FirstOrDefault(q => q.Id == qaId)
                ?? throw ApiException.NotFound("That question is not on this recording");

            // Clearing an answer is legitimate — it puts the question back to
            // open — so an empty string means blank it, not "leave alone".
            var answer = string.IsNullOrWhiteSpace(data.Answer) ? null : data.Answer.Trim();

            var user = http.CurrentUser();
            var affected = await db.ExecuteAsync(
                """
                UPDATE dbo.PresentationQa
                   SET Answer=@p0, AnsweredBy=@p1, UpdatedAt=SYSUTCDATETIME()
                 WHERE Id=@p2 AND PresentationId=@p3
                """,
                SqlParams.Positional(answer, AnsweredBy(before, answer, user.Name), qaId, id));
            if (affected == 0) throw ApiException.NotFound("That question is not on this recording");

            // Only a new or changed answer is news to the presenter. Not awaited:
            // saving must not wait on, or fail with, the webhook.
            if (answer is not null && answer != before.Answer)
                foreach (var telegramId in PresentationCommentEndpoints.Recipients(user.Id,
                             (presentation.PresenterId, presentation.PresenterTelegramId), (null, null)))
                    _ = notifier.SendAsync(new
                    {
                        @event = "weekly.qa_answered",
                        telegram_id = telegramId,
                        qa_id = qaId,
                        project = presentation.ProjectName,
                        video_title = presentation.Title,
                        author_name = user.Name,
                        body = answer,
                        parent_body = before.Question,
                    }, qaId);

            return await LoadAsync(db, id);
        });

        return api;
    }

    /// <summary>
    /// The same list for the unauthenticated management link. The reader is the
    /// owner, who is not signed in, so they may answer a question here (shown to
    /// the presenter as "Pak Subagio"); questions themselves are only written by the
    /// presenter on the Weekly Presenter page.
    /// </summary>
    public static RouteGroupBuilder MapPublicPresentationQaEndpoints(this RouteGroupBuilder pub)
    {
        pub.MapGet("/presentations/{id:int}/qa", async (
            int id,
            [FromQuery(Name = "k")] string? key,
            IConfiguration cfg,
            Db db) =>
        {
            var required = cfg["PUBLIC_REPORT_TOKEN"];
            if (!string.IsNullOrWhiteSpace(required) && key != required)
                throw new ApiException(401, "This report link is not valid");

            await EnsurePresentationAsync(db, id);
            return await LoadAsync(db, id);
        });

        pub.MapPatch("/presentations/{id:int}/qa/{qaId:int}", async (
            int id, int qaId, PresentationQaAnswer data,
            [FromQuery(Name = "k")] string? key,
            IConfiguration cfg, Db db, WeeklyWebhookNotifier notifier) =>
        {
            var required = cfg["PUBLIC_REPORT_TOKEN"];
            if (!string.IsNullOrWhiteSpace(required) && key != required)
                throw new ApiException(401, "This report link is not valid");

            var presentation = await PresentationCommentEndpoints.EnsurePresentationAsync(db, id);
            var before = (await LoadAsync(db, id)).FirstOrDefault(q => q.Id == qaId)
                ?? throw ApiException.NotFound("That question is not on this recording");

            // An empty string reopens the question, as on the signed-in page.
            var answer = string.IsNullOrWhiteSpace(data.Answer) ? null : data.Answer.Trim();
            if (answer is { Length: > 2000 }) answer = answer[..2000];

            var affected = await db.ExecuteAsync(
                """
                UPDATE dbo.PresentationQa
                   SET Answer=@p0, AnsweredBy=@p1, UpdatedAt=SYSUTCDATETIME()
                 WHERE Id=@p2 AND PresentationId=@p3
                """,
                SqlParams.Positional(answer, AnsweredBy(before, answer, PresentationCommentEndpoints.OwnerName), qaId, id));
            if (affected == 0) throw ApiException.NotFound("That question is not on this recording");

            // actorId 0 matches no team member, so the presenter is always told.
            // Not awaited: saving must not wait on, or fail with, the webhook.
            if (answer is not null && answer != before.Answer)
                foreach (var telegramId in PresentationCommentEndpoints.Recipients(0,
                             (presentation.PresenterId, presentation.PresenterTelegramId), (null, null)))
                    _ = notifier.SendAsync(new
                    {
                        @event = "weekly.qa_answered",
                        telegram_id = telegramId,
                        qa_id = qaId,
                        project = presentation.ProjectName,
                        video_title = presentation.Title,
                        author_name = PresentationCommentEndpoints.OwnerName,
                        body = answer,
                        parent_body = before.Question,
                    }, qaId);

            return await LoadAsync(db, id);
        });

        pub.MapGet("/presentations/qa-counts", async (
            [FromQuery(Name = "week")] string? week,
            [FromQuery(Name = "k")] string? key,
            IConfiguration cfg,
            Db db) =>
        {
            var required = cfg["PUBLIC_REPORT_TOKEN"];
            if (!string.IsNullOrWhiteSpace(required) && key != required)
                throw new ApiException(401, "This report link is not valid");

            return await LoadCountsAsync(db, week);
        });

        return pub;
    }

    /// <summary>
    /// Per recording: how many questions it carries and how many are still
    /// unanswered. A recording with no Q&amp;A has no row at all, which is what
    /// the chips use to decide whether to show their marker.
    /// </summary>
    private static async Task<List<PresentationQaCountDto>> LoadCountsAsync(Db db, string? week)
    {
        var monday = MondayOf(week);
        var sql = """
            SELECT q.PresentationId,
                   COUNT(*) AS Total,
                   SUM(CASE WHEN q.Answer IS NULL OR LEN(LTRIM(RTRIM(q.Answer))) = 0
                            THEN 1 ELSE 0 END) AS Unanswered
              FROM dbo.PresentationQa q
              JOIN dbo.WeeklyPresentations w ON w.Id = q.PresentationId
            """;
        var values = new List<object?>();
        if (monday is not null)
        {
            sql += $" WHERE w.WeekStart={SqlParams.Name(values.Count)}";
            values.Add(monday);
        }
        sql += " GROUP BY q.PresentationId";

        return await db.FetchAllAsync<PresentationQaCountDto>(sql, SqlParams.Positional(values));
    }

    /// <summary>Weeks are stored as their Monday, so any day in the week matches.</summary>
    private static DateTime? MondayOf(string? date)
    {
        if (string.IsNullOrWhiteSpace(date)) return null;
        if (!DateTime.TryParse(date, System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.None, out var parsed))
            throw ApiException.BadRequest($"'{date}' is not a date (expected yyyy-MM-dd)");
        var offset = ((int)parsed.DayOfWeek + 6) % 7;
        return parsed.Date.AddDays(-offset);
    }

    private const string SelectSql = """
        SELECT q.Id, q.PresentationId, q.Question, q.Answer, q.AnsweredBy, q.SortOrder, q.CreatedAt, q.UpdatedAt
          FROM dbo.PresentationQa q
        """;

    /// <summary>
    /// Trimmed pairs in the order given. Blank questions are dropped: they are what
    /// an untouched "add another" line looks like, and would fail the CHECK.
    /// </summary>
    internal static List<PresentationQaItem> Normalize(IEnumerable<PresentationQaItem?>? items)
    {
        var rows = (items ?? Enumerable.Empty<PresentationQaItem?>())
            .Select(i => new PresentationQaItem
            {
                Question = (i?.Question ?? "").Trim(),
                Answer = string.IsNullOrWhiteSpace(i?.Answer) ? null : i.Answer.Trim(),
            })
            .Where(i => i.Question!.Length > 0)
            .ToList();

        if (rows.Any(r => r.Question!.Length > 500))
            throw ApiException.BadRequest("A question is limited to 500 characters");
        return rows;
    }

    /// <summary>
    /// The name to store with an answer. Saving the same words again does not
    /// make them someone else's.
    /// </summary>
    private static string? AnsweredBy(PresentationQaDto before, string? answer, string name) =>
        answer is null ? null
        : answer == before.Answer ? before.AnsweredBy ?? name
        : name;

    /// <summary>
    /// Swaps a recording's whole list, inside the caller's transaction. A pair
    /// that did not change keeps who answered it; a new or changed answer is
    /// <paramref name="answeredBy"/>'s, or nobody's when that is not known.
    /// </summary>
    internal static async Task ReplaceAsync(SqlConnection conn, SqlTransaction transaction,
        int presentationId, List<PresentationQaItem> rows, string? answeredBy = null)
    {
        var stored = (await conn.QueryAsync<PresentationQaRow>(
            SelectSql + " WHERE q.PresentationId=@p0",
            SqlParams.Positional(presentationId), transaction)).ToList();

        await conn.ExecuteAsync(
            "DELETE FROM dbo.PresentationQa WHERE PresentationId=@p0",
            SqlParams.Positional(presentationId), transaction);

        for (var i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            var same = stored.FirstOrDefault(s => s.Question == row.Question && s.Answer == row.Answer);
            var name = row.Answer is null ? null : same is null ? answeredBy : same.AnsweredBy;
            await conn.ExecuteAsync(
                """
                INSERT INTO dbo.PresentationQa (PresentationId, Question, Answer, AnsweredBy, SortOrder)
                VALUES (@p0, @p1, @p2, @p3, @p4)
                """,
                SqlParams.Positional(presentationId, row.Question, row.Answer, name, i), transaction);
        }
    }

    /// <summary>Whether the stored Q&amp;A already reads exactly like this list.</summary>
    internal static bool Same(List<PresentationQaDto> stored, List<PresentationQaItem> rows) =>
        stored.Select(s => (s.Question, s.Answer))
            .SequenceEqual(rows.Select(r => (r.Question!, r.Answer)));

    internal static async Task<List<PresentationQaDto>> LoadAsync(Db db, int presentationId)
    {
        var rows = await db.FetchAllAsync<PresentationQaRow>(
            SelectSql + " WHERE q.PresentationId=@p0 ORDER BY q.SortOrder, q.Id",
            SqlParams.Positional(presentationId));
        return rows.Select(r => r.ToDto()).ToList();
    }

    private static async Task EnsurePresentationAsync(Db db, int id)
    {
        var exists = await db.FetchOneAsync<int?>(
            "SELECT TOP 1 Id FROM dbo.WeeklyPresentations WHERE Id=@p0", SqlParams.Positional(id));
        if (exists is null) throw ApiException.NotFound("Presentation not found");
    }
}
