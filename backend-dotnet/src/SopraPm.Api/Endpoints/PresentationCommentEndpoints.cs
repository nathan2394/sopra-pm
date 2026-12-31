using Dapper;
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
/// A reply's ParentId is the message it answers, which may itself be a reply:
/// that is what decides who gets notified. The panel still shows one flat list
/// under each top-level note, so reading groups every reply by its root.
///
/// A new note or reply is handed to the AI team's webhook, which carries it to
/// Telegram: see <see cref="DeliverAsync"/>. 'Sent' means the webhook took it,
/// not that the person has seen it.
/// </summary>
public static class PresentationCommentEndpoints
{
    public static RouteGroupBuilder MapPresentationCommentEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/presentations/{id:int}/comments", async (int id, Db db) =>
        {
            await EnsurePresentationAsync(db, id);
            return NameOwner(await LoadThreadAsync(db, id));
        });

        // The dashboard's project chips carry "how many notes here are still
        // waiting on the presenter". Asking per recording would be one request
        // per video on every page load, so the whole week comes back at once.
        api.MapGet("/presentations/comment-counts", async (
            [FromQuery(Name = "week")] string? week, Db db) =>
            await LoadCountsAsync(db, week));

        api.MapPost("/presentations/{id:int}/comments", async (
            int id, PresentationCommentCreate data, HttpContext http, Db db,
            WeeklyWebhookNotifier notifier, ILogger<WeeklyWebhookNotifier> log) =>
        {
            var presentation = await EnsurePresentationAsync(db, id);

            var body = (data.Body ?? "").Trim();
            if (body.Length == 0) throw ApiException.BadRequest("Write something before sending");

            // A reply must point at a message on this same recording.
            PresentationCommentRow? parent = null;
            if (data.ParentId is > 0)
            {
                parent = await db.FetchOneAsync<PresentationCommentRow>(
                    SelectSql + " WHERE c.Id=@p0", SqlParams.Positional(data.ParentId.Value))
                    ?? throw ApiException.NotFound("That comment no longer exists");
                if (parent.PresentationId != id)
                    throw ApiException.BadRequest("That comment belongs to another recording");
            }

            var user = http.CurrentUser();

            var parentAuthorTelegramId = parent?.AuthorId is int parentAuthorId
                ? await db.FetchOneAsync<long?>(
                    "SELECT TelegramId FROM dbo.TeamMembers WHERE Id=@p0",
                    SqlParams.Positional(parentAuthorId))
                : null;
            var recipients = Recipients(user.Id,
                (presentation.PresenterId, presentation.PresenterTelegramId),
                (parent?.AuthorId, parentAuthorTelegramId));

            var newId = await db.InsertReturningIdAsync(
                """
                INSERT INTO dbo.PresentationComments
                       (PresentationId, ParentId, AuthorId, Body, AtSeconds, [Source], DeliveryStatus)
                VALUES (@p0, @p1, @p2, @p3, @p4, @p5, @p6)
                """,
                SqlParams.Positional(id, data.ParentId, user.Id, body, NormalizeAt(data.AtSeconds),
                    "App", InitialStatus(data.ParentId, recipients.Count > 0)));

            // An answer anywhere in the thread closes the loop on its top-level
            // note, so the panel can show "Replied" without counting rows on
            // every render.
            if (parent is not null)
            {
                var rows = await db.FetchAllAsync<PresentationCommentRow>(
                    SelectSql + " WHERE c.PresentationId=@p0", SqlParams.Positional(id));
                await db.ExecuteAsync(
                    "UPDATE dbo.PresentationComments SET DeliveryStatus='Replied', UpdatedAt=SYSUTCDATETIME() WHERE Id=@p0",
                    SqlParams.Positional(RootOf(parent.Id, rows.ToDictionary(r => r.Id, r => r.ParentId))));
            }

            var saved = await FetchOneOrThrowAsync(db, newId);

            // Not awaited: the Send button must not wait on, or fail with, the webhook.
            if (recipients.Count > 0)
                _ = DeliverAsync(db, notifier, log, saved, parent?.Body, presentation, recipients);

            return saved;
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

            if (existing.ParentId is int above)
                // Answers to a deleted reply are other people's words: they move
                // up to the message it answered instead of going with it.
                await db.TransactionAsync(async (conn, transaction) =>
                {
                    await conn.ExecuteAsync(
                        "UPDATE dbo.PresentationComments SET ParentId=@p0 WHERE ParentId=@p1",
                        SqlParams.Positional(above, id), transaction);
                    return await conn.ExecuteAsync(
                        "DELETE FROM dbo.PresentationComments WHERE Id=@p0",
                        SqlParams.Positional(id), transaction);
                });
            else
                // A top-level note takes its whole thread. One statement, because
                // the self-reference is NO ACTION and is checked when it ends.
                await db.ExecuteAsync(
                    """
                    WITH Thread AS (
                        SELECT Id FROM dbo.PresentationComments WHERE Id=@p0
                        UNION ALL
                        SELECT c.Id FROM dbo.PresentationComments c JOIN Thread t ON c.ParentId = t.Id
                    )
                    DELETE FROM dbo.PresentationComments WHERE Id IN (SELECT Id FROM Thread)
                    """,
                    SqlParams.Positional(id));
            return Results.Ok(new { ok = true });
        });

        return api;
    }

    /// <summary>
    /// The same thread, for the unauthenticated management link. The reader is
    /// the owner, who is not signed in: a note written here has no AuthorId and
    /// is shown as <see cref="OwnerName"/>. There is no edit or delete here — without a login
    /// there is no way to tell whose note it is.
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
            return NameOwner(await LoadThreadAsync(db, id));
        });

        pub.MapPost("/presentations/{id:int}/comments", async (
            int id,
            PresentationCommentCreate data,
            [FromQuery(Name = "k")] string? key,
            IConfiguration cfg,
            Db db,
            WeeklyWebhookNotifier notifier,
            ILogger<WeeklyWebhookNotifier> log) =>
        {
            var required = cfg["PUBLIC_REPORT_TOKEN"];
            if (!string.IsNullOrWhiteSpace(required) && key != required)
                throw new ApiException(401, "This report link is not valid");

            var presentation = await EnsurePresentationAsync(db, id);

            var body = (data.Body ?? "").Trim();
            if (body.Length == 0) throw ApiException.BadRequest("Write something before sending");
            if (body.Length > MaxPublicBody) body = body[..MaxPublicBody];

            PresentationCommentRow? parent = null;
            if (data.ParentId is > 0)
            {
                parent = await db.FetchOneAsync<PresentationCommentRow>(
                    SelectSql + " WHERE c.Id=@p0", SqlParams.Positional(data.ParentId.Value))
                    ?? throw ApiException.NotFound("That comment no longer exists");
                if (parent.PresentationId != id)
                    throw ApiException.BadRequest("That comment belongs to another recording");
            }

            var parentAuthorTelegramId = parent?.AuthorId is int parentAuthorId
                ? await db.FetchOneAsync<long?>(
                    "SELECT TelegramId FROM dbo.TeamMembers WHERE Id=@p0",
                    SqlParams.Positional(parentAuthorId))
                : null;
            // actorId 0 matches no team member, so the presenter is always told.
            var recipients = Recipients(0,
                (presentation.PresenterId, presentation.PresenterTelegramId),
                (parent?.AuthorId, parentAuthorTelegramId));

            var newId = await db.InsertReturningIdAsync(
                """
                INSERT INTO dbo.PresentationComments
                       (PresentationId, ParentId, AuthorId, Body, AtSeconds, [Source], DeliveryStatus)
                VALUES (@p0, @p1, @p2, @p3, @p4, @p5, @p6)
                """,
                SqlParams.Positional(id, data.ParentId, (int?)null, body, NormalizeAt(data.AtSeconds),
                    "App", InitialStatus(data.ParentId, recipients.Count > 0)));

            if (parent is not null)
            {
                var rows = await db.FetchAllAsync<PresentationCommentRow>(
                    SelectSql + " WHERE c.PresentationId=@p0", SqlParams.Positional(id));
                await db.ExecuteAsync(
                    "UPDATE dbo.PresentationComments SET DeliveryStatus='Replied', UpdatedAt=SYSUTCDATETIME() WHERE Id=@p0",
                    SqlParams.Positional(RootOf(parent.Id, rows.ToDictionary(r => r.Id, r => r.ParentId))));
            }

            var saved = await FetchOneOrThrowAsync(db, newId);
            saved.AuthorName = OwnerName;

            // Not awaited: the Send button must not wait on, or fail with, the webhook.
            if (recipients.Count > 0)
                _ = DeliverAsync(db, notifier, log, saved, parent?.Body, presentation, recipients);

            return saved;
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

    internal const string OwnerName = "Pak Subagio";
    private const int MaxPublicBody = 2000;

    /// <summary>
    /// A note with no author came from the public link, whose reader is the
    /// owner. A note whose author has left the team looks the same and gets
    /// the same name.
    /// </summary>
    private static List<PresentationCommentDto> NameOwner(List<PresentationCommentDto> thread)
    {
        void Fix(PresentationCommentDto c)
        {
            if (c.AuthorId is null && c.AuthorName is null) c.AuthorName = OwnerName;
            if (c.ReplyToName == "Unknown") c.ReplyToName = OwnerName;
            foreach (var r in c.Replies) Fix(r);
        }
        foreach (var c in thread) Fix(c);
        return thread;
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
    /// Top-level notes oldest first, each with every reply in its thread under it.
    /// One query, threaded in memory: a recording's thread is small, and this
    /// keeps the ordering rule in one place.
    /// </summary>
    private static async Task<List<PresentationCommentDto>> LoadThreadAsync(Db db, int presentationId)
    {
        var rows = await db.FetchAllAsync<PresentationCommentRow>(
            SelectSql + " WHERE c.PresentationId=@p0 ORDER BY c.CreatedAt, c.Id",
            SqlParams.Positional(presentationId));

        return Thread(rows.Select(r => r.ToDto()).ToList());
    }

    internal static List<PresentationCommentDto> Thread(List<PresentationCommentDto> dtos)
    {
        var byId = dtos.ToDictionary(d => d.Id);
        var parents = dtos.ToDictionary(d => d.Id, d => d.ParentId);
        var roots = new List<PresentationCommentDto>();

        foreach (var dto in dtos)
        {
            var rootId = RootOf(dto.Id, parents);
            if (rootId == dto.Id)
            {
                roots.Add(dto);
                continue;
            }
            if (dto.ParentId is int parentId && parentId != rootId)
                dto.ReplyToName = byId[parentId].AuthorName ?? "Unknown";
            byId[rootId].Replies.Add(dto);
        }

        return roots;
    }

    /// <summary>The top-level note a message belongs to, however deep its reply sits.</summary>
    internal static int RootOf(int id, IReadOnlyDictionary<int, int?> parents)
    {
        while (parents.TryGetValue(id, out var parent) && parent is int up && parents.ContainsKey(up))
            id = up;
        return id;
    }

    /// <summary>
    /// A note with someone to notify starts as 'Pending' until the webhook
    /// answers. One with nobody to notify — no presenter, no TelegramId, or the
    /// presenter's own note — is 'Failed' from the start rather than waiting
    /// forever. A reply's status is not shown, so it is simply 'Sent'.
    /// </summary>
    private static string InitialStatus(int? parentId, bool hasRecipient) =>
        parentId is > 0 ? "Sent"
        : hasRecipient ? "Pending"
        : "Failed";

    /// <summary>
    /// The presenter and, for a reply, whoever wrote the message being answered.
    /// Nobody is notified of their own action, and nobody twice.
    /// </summary>
    internal static List<long> Recipients(int actorId,
        (int? Id, long? TelegramId) presenter, (int? Id, long? TelegramId) parentAuthor) =>
        new[] { presenter, parentAuthor }
            .Where(p => p.Id is not null && p.Id != actorId && p.TelegramId is not null)
            .Select(p => p.TelegramId!.Value)
            .Distinct()
            .ToList();

    private static async Task DeliverAsync(Db db, WeeklyWebhookNotifier notifier, ILogger log,
        PresentationCommentDto comment, string? parentBody,
        PresentationReachability presentation, List<long> recipients)
    {
        try
        {
            var isReply = comment.ParentId is not null;
            var results = await Task.WhenAll(recipients.Select(telegramId =>
                notifier.SendAsync(new
                {
                    @event = isReply ? "weekly.comment_replied" : "weekly.comment_created",
                    telegram_id = telegramId,
                    comment_id = comment.Id,
                    project = presentation.ProjectName,
                    video_title = presentation.Title,
                    author_name = comment.AuthorName,
                    body = comment.Body,
                    parent_body = parentBody,
                    at = comment.AtSeconds is int s ? $"{s / 60:00}:{s % 60:00}" : null,
                }, comment.Id)));

            // A reply's status is not shown, so its failure only goes to the log.
            if (isReply) return;

            // Only from Pending, so an answer that got in first keeps 'Replied'.
            var sent = results.All(ok => ok);
            await db.ExecuteAsync(
                """
                UPDATE dbo.PresentationComments
                   SET DeliveryStatus=@p0, SentAt=@p1, UpdatedAt=SYSUTCDATETIME()
                 WHERE Id=@p2 AND DeliveryStatus='Pending'
                """,
                SqlParams.Positional(sent ? "Sent" : "Failed",
                    sent ? DateTime.UtcNow : (object?)null, comment.Id));
        }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Status kirim komentar {Id} gagal disimpan", comment.Id);
        }
    }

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

    internal static async Task<PresentationReachability> EnsurePresentationAsync(Db db, int id)
    {
        var row = await db.FetchOneAsync<PresentationReachability>(
            """
            SELECT w.Id, w.Title, p.Name AS ProjectName,
                   w.PresenterId, m.Name AS PresenterName, m.TelegramId AS PresenterTelegramId
              FROM dbo.WeeklyPresentations w
              LEFT JOIN dbo.Projects p ON p.Id = w.ProjectId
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
