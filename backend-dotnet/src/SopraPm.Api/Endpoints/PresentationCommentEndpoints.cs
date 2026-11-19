using Microsoft.AspNetCore.Mvc;
using SopraPm.Api.Auth;
using SopraPm.Api.Data;
using SopraPm.Api.Http;
using SopraPm.Api.Models;

namespace SopraPm.Api.Endpoints;

/// <summary>
/// Owner comments on a weekly recording — the notes the dashboard shows under
/// the player, and the presenter's answers coming back.
///
/// Threading is one level deep on purpose. A note is addressed to the
/// presenter and the presenter answers it; anything deeper would be a
/// discussion thread, which is what the backlog item's activity feed is for.
/// A reply therefore carries ParentId, and a reply cannot itself be replied to.
///
/// Delivery to Telegram is recorded here but NOT performed here: see
/// <see cref="MarkDelivery"/>. Until an outbound sender exists, a new note
/// stays 'Pending' and the dashboard says so rather than claiming it was sent.
/// </summary>
public static class PresentationCommentEndpoints
{
    public static RouteGroupBuilder MapPresentationCommentEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/presentations/{id:int}/comments", async (int id, Db db) =>
        {
            await EnsurePresentationAsync(db, id);
            return await LoadThreadAsync(db, id);
        });

        // The dashboard's project chips carry "how many notes here are still
        // waiting on the presenter". Asking per recording would be one request
        // per video on every page load, so the whole week comes back at once.
        api.MapGet("/presentations/comment-counts", async (
            [FromQuery(Name = "week")] string? week, Db db) =>
            await LoadCountsAsync(db, week));

        api.MapPost("/presentations/{id:int}/comments", async (
            int id, PresentationCommentCreate data, HttpContext http, Db db) =>
        {
            var presentation = await EnsurePresentationAsync(db, id);

            var body = (data.Body ?? "").Trim();
            if (body.Length == 0) throw ApiException.BadRequest("Write something before sending");

            // A reply must point at a note on this same recording, and at a
            // top-level one. Checking the parent's own ParentId is what keeps
            // the thread one level deep.
            if (data.ParentId is > 0)
            {
                var parent = await db.FetchOneAsync<PresentationCommentRow>(
                    SelectSql + " WHERE c.Id=@p0", SqlParams.Positional(data.ParentId.Value))
                    ?? throw ApiException.NotFound("That comment no longer exists");
                if (parent.PresentationId != id)
                    throw ApiException.BadRequest("That comment belongs to another recording");
                if (parent.ParentId is not null)
                    throw ApiException.BadRequest("A reply cannot be replied to");
            }

            var user = http.CurrentUser();

            var newId = await db.InsertReturningIdAsync(
                """
                INSERT INTO dbo.PresentationComments
                       (PresentationId, ParentId, AuthorId, Body, AtSeconds, [Source], DeliveryStatus)
                VALUES (@p0, @p1, @p2, @p3, @p4, @p5, @p6)
                """,
                SqlParams.Positional(id, data.ParentId, user.Id, body, NormalizeAt(data.AtSeconds),
                    "App", InitialStatus(data.ParentId, presentation)));

            // An answer closes the loop on the note it answers, so the panel
            // can show "Replied" without counting rows on every render.
            if (data.ParentId is > 0)
                await db.ExecuteAsync(
                    "UPDATE dbo.PresentationComments SET DeliveryStatus='Replied', UpdatedAt=SYSUTCDATETIME() WHERE Id=@p0",
                    SqlParams.Positional(data.ParentId.Value));

            return await FetchOneOrThrowAsync(db, newId);
        });

        api.MapPatch("/presentation-comments/{id:int}", async (
            int id, PresentationCommentUpdate data, HttpContext http, Db db) =>
        {
            var existing = await db.FetchOneAsync<PresentationCommentRow>(
                SelectSql + " WHERE c.Id=@p0", SqlParams.Positional(id))
                ?? throw ApiException.NotFound("Comment not found");

            var fields = new List<string>();
            var values = new List<object?>();
            void Set(string column, object? value)
            {
                fields.Add($"{column}={SqlParams.Name(values.Count)}");
                values.Add(value);
            }

            if (data.Body is not null)
            {
                // Only the author rewrites their own words. Delivery status is
                // a different matter — see below.
                if (existing.AuthorId != http.CurrentUser().Id)
                    throw new ApiException(403, "You can only edit your own comment");
                var body = data.Body.Trim();
                if (body.Length == 0) throw ApiException.BadRequest("A comment cannot be emptied");
                Set("Body", body);
            }

            if (data.AtSeconds is not null) Set("AtSeconds", NormalizeAt(data.AtSeconds));

            // Written by whatever ends up carrying the note to Telegram, not by
            // the person typing it, so it is not gated on authorship.
            if (data.DeliveryStatus is not null)
            {
                var status = MarkDelivery(data.DeliveryStatus);
                Set("DeliveryStatus", status);
                if (status == "Sent") Set("SentAt", DateTime.UtcNow);
            }

            if (fields.Count == 0) return await FetchOneOrThrowAsync(db, id);

            fields.Add("UpdatedAt=SYSUTCDATETIME()");
            await db.ExecuteAsync(
                $"UPDATE dbo.PresentationComments SET {string.Join(", ", fields)} WHERE Id={SqlParams.Name(values.Count)}",
                SqlParams.Positional(values.Append(id)));

            return await FetchOneOrThrowAsync(db, id);
        });

        api.MapDelete("/presentation-comments/{id:int}", async (int id, HttpContext http, Db db) =>
        {
            var existing = await db.FetchOneAsync<PresentationCommentRow>(
                SelectSql + " WHERE c.Id=@p0", SqlParams.Positional(id))
                ?? throw ApiException.NotFound("Comment not found");
            if (existing.AuthorId != http.CurrentUser().Id)
                throw new ApiException(403, "You can only delete your own comment");

            // The self-reference is NO ACTION, so replies have to go first.
            await db.ExecuteAsync(
                "DELETE FROM dbo.PresentationComments WHERE ParentId=@p0", SqlParams.Positional(id));
            await db.ExecuteAsync(
                "DELETE FROM dbo.PresentationComments WHERE Id=@p0", SqlParams.Positional(id));
            return Results.Ok(new { ok = true });
        });

        return api;
    }

    /// <summary>
    /// The same thread, for the unauthenticated management link. Read only —
    /// the public report renders the conversation but cannot add to it, so
    /// there is no anonymous write path into this table.
    /// </summary>
    public static RouteGroupBuilder MapPublicPresentationCommentEndpoints(this RouteGroupBuilder pub)
    {
        pub.MapGet("/presentations/{id:int}/comments", async (
            int id,
            [FromQuery(Name = "k")] string? key,
            IConfiguration cfg,
            Db db) =>
        {
            var required = cfg["PUBLIC_REPORT_TOKEN"];
            if (!string.IsNullOrWhiteSpace(required) && key != required)
                throw new ApiException(401, "This report link is not valid");

            await EnsurePresentationAsync(db, id);
            return await LoadThreadAsync(db, id);
        });

        pub.MapGet("/presentations/comment-counts", async (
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
    /// Per recording: how many notes it carries, and how many of those are
    /// still waiting on the presenter. "Waiting" is a top-level note that has
    /// not been answered — delivery may have failed, which is still something
    /// the owner needs to see, so Failed counts too.
    /// </summary>
    private static async Task<List<PresentationCommentCountDto>> LoadCountsAsync(Db db, string? week)
    {
        var monday = MondayOf(week);
        var sql = """
            SELECT c.PresentationId,
                   COUNT(*) AS Total,
                   SUM(CASE WHEN c.ParentId IS NULL AND c.DeliveryStatus <> 'Replied'
                            THEN 1 ELSE 0 END) AS Unanswered
              FROM dbo.PresentationComments c
              JOIN dbo.WeeklyPresentations w ON w.Id = c.PresentationId
            """;
        var values = new List<object?>();
        if (monday is not null)
        {
            sql += $" WHERE w.WeekStart={SqlParams.Name(values.Count)}";
            values.Add(monday);
        }
        sql += " GROUP BY c.PresentationId";

        return await db.FetchAllAsync<PresentationCommentCountDto>(sql, SqlParams.Positional(values));
    }

    /// <summary>
    /// Weeks are stored as their Monday, so a caller can pass any day in the
    /// week — the report's own window start, for instance — and still match.
    /// </summary>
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
        SELECT c.Id, c.PresentationId, c.ParentId, c.AuthorId, c.Body, c.AtSeconds,
               c.[Source], c.DeliveryStatus, c.SentAt, c.CreatedAt, c.UpdatedAt,
               a.Name AS AuthorName, a.Role AS AuthorRole
          FROM dbo.PresentationComments c
          LEFT JOIN dbo.TeamMembers a ON a.Id = c.AuthorId
        """;

    /// <summary>
    /// Top-level notes oldest first, each with its replies nested under it.
    /// One query, threaded in memory: a recording's thread is small, and this
    /// keeps the ordering rule in one place.
    /// </summary>
    private static async Task<List<PresentationCommentDto>> LoadThreadAsync(Db db, int presentationId)
    {
        var rows = await db.FetchAllAsync<PresentationCommentRow>(
            SelectSql + " WHERE c.PresentationId=@p0 ORDER BY c.CreatedAt, c.Id",
            SqlParams.Positional(presentationId));

        var dtos = rows.Select(r => r.ToDto()).ToList();
        var byId = dtos.ToDictionary(d => d.Id);
        var roots = new List<PresentationCommentDto>();

        foreach (var dto in dtos)
        {
            if (dto.ParentId is int parentId && byId.TryGetValue(parentId, out var parent))
                parent.Replies.Add(dto);
            else
                roots.Add(dto);
        }

        return roots;
    }

    /// <summary>
    /// A note addressed to a presenter who is reachable on Telegram starts as
    /// 'Pending' — something still has to carry it. A note on a recording with
    /// no presenter, or a presenter with no TelegramId, has nowhere to go, so
    /// it is 'Failed' from the start rather than waiting forever. Replies are
    /// not delivered anywhere and are marked 'Sent' on arrival.
    /// </summary>
    private static string InitialStatus(int? parentId, PresentationReachability presentation) =>
        parentId is > 0 ? "Sent"
        : presentation.PresenterTelegramId is null ? "Failed"
        : "Pending";

    private static string MarkDelivery(string value)
    {
        var status = value.Trim();
        var allowed = new[] { "Pending", "Sent", "Replied", "Failed" };
        if (!allowed.Contains(status, StringComparer.OrdinalIgnoreCase))
            throw ApiException.BadRequest($"'{value}' is not a delivery status");
        return allowed.First(a => a.Equals(status, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>Negative offsets are a caller bug; null stays null.</summary>
    private static int? NormalizeAt(int? atSeconds) =>
        atSeconds is null ? null : Math.Max(0, atSeconds.Value);

    private static async Task<PresentationReachability> EnsurePresentationAsync(Db db, int id)
    {
        var row = await db.FetchOneAsync<PresentationReachability>(
            """
            SELECT w.Id, w.PresenterId, m.Name AS PresenterName, m.TelegramId AS PresenterTelegramId
              FROM dbo.WeeklyPresentations w
              LEFT JOIN dbo.TeamMembers m ON m.Id = w.PresenterId
             WHERE w.Id=@p0
            """,
            SqlParams.Positional(id));
        return row ?? throw ApiException.NotFound("Presentation not found");
    }

    private static async Task<PresentationCommentDto> FetchOneOrThrowAsync(Db db, int id)
    {
        var row = await db.FetchOneAsync<PresentationCommentRow>(
            SelectSql + " WHERE c.Id=@p0", SqlParams.Positional(id))
            ?? throw ApiException.NotFound("Comment not found");
        return row.ToDto();
    }
}
