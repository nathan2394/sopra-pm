using Dapper;
using Microsoft.AspNetCore.Mvc;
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

        api.MapPut("/presentations/{id:int}/qa", async (int id, PresentationQaReplace data, Db db) =>
        {
            await EnsurePresentationAsync(db, id);

            // Blank rows are what an untouched "add another" line looks like;
            // dropping them here keeps the CHECK constraint from turning a
            // stray empty row into a failed save.
            var rows = (data.Items ?? new List<PresentationQaItem>())
                .Select(i => new
                {
                    Question = (i.Question ?? "").Trim(),
                    Answer = string.IsNullOrWhiteSpace(i.Answer) ? null : i.Answer.Trim(),
                })
                .Where(i => i.Question.Length > 0)
                .ToList();

            foreach (var row in rows)
                if (row.Question.Length > 500)
                    throw ApiException.BadRequest("A question is limited to 500 characters");

            // Replace wholesale, inside one transaction: a reader never sees
            // the list half-rewritten, and a failed insert leaves the previous
            // Q&A intact rather than wiping it.
            await db.TransactionAsync(async (conn, transaction) =>
            {
                await conn.ExecuteAsync(
                    "DELETE FROM dbo.PresentationQa WHERE PresentationId=@p0",
                    SqlParams.Positional(id), transaction);

                for (var i = 0; i < rows.Count; i++)
                    await conn.ExecuteAsync(
                        """
                        INSERT INTO dbo.PresentationQa (PresentationId, Question, Answer, SortOrder)
                        VALUES (@p0, @p1, @p2, @p3)
                        """,
                        SqlParams.Positional(id, rows[i].Question, rows[i].Answer, i), transaction);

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
            int id, int qaId, PresentationQaAnswer data, Db db) =>
        {
            await EnsurePresentationAsync(db, id);

            // Clearing an answer is legitimate — it puts the question back to
            // open — so an empty string means blank it, not "leave alone".
            var answer = string.IsNullOrWhiteSpace(data.Answer) ? null : data.Answer.Trim();

            var affected = await db.ExecuteAsync(
                """
                UPDATE dbo.PresentationQa
                   SET Answer=@p0, UpdatedAt=SYSUTCDATETIME()
                 WHERE Id=@p1 AND PresentationId=@p2
                """,
                SqlParams.Positional(answer, qaId, id));
            if (affected == 0) throw ApiException.NotFound("That question is not on this recording");

            return await LoadAsync(db, id);
        });

        return api;
    }

    /// <summary>
    /// The same list for the unauthenticated management link. Read only: the
    /// public report shows the Q&amp;A but has no write path into it.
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
        SELECT q.Id, q.PresentationId, q.Question, q.Answer, q.SortOrder, q.CreatedAt, q.UpdatedAt
          FROM dbo.PresentationQa q
        """;

    private static async Task<List<PresentationQaDto>> LoadAsync(Db db, int presentationId)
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
