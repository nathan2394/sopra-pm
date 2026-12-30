using Microsoft.AspNetCore.Mvc;
using SopraPm.Api.Data;
using SopraPm.Api.Http;
using SopraPm.Api.Models;

namespace SopraPm.Api.Endpoints;

/// <summary>
/// The Weekly Presenter module: who presented which project this week, and the
/// recording of it.
///
/// This is also where the weekly dashboard gets its videos. One store, so the
/// list a presenter files on Monday is exactly the list management plays on
/// Friday — there is no second place to keep in step.
/// </summary>
public static class PresentationEndpoints
{
    public static RouteGroupBuilder MapPresentationEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/presentations", async (
            [FromQuery(Name = "week")] string? week,
            [FromQuery(Name = "project_id")] int? projectId,
            [FromQuery(Name = "presenter_id")] int? presenterId,
            Db db) =>
        {
            var where = new List<string>();
            var values = new List<object?>();
            void Filter(string clause, object? v)
            {
                if (v is null or "") return;
                where.Add(string.Format(clause, SqlParams.Name(values.Count)));
                values.Add(v);
            }

            // A week filter accepts any day in that week, so callers can pass
            // the report's own window start without first snapping it.
            Filter("w.WeekStart = {0}", week is null ? null : MondayOf(week));
            Filter("w.ProjectId = {0}", projectId);
            Filter("w.PresenterId = {0}", presenterId);

            var sql = SelectSql;
            if (where.Count > 0) sql += " WHERE " + string.Join(" AND ", where);
            sql += " ORDER BY w.WeekStart DESC, w.SortOrder, w.Id";

            var rows = await db.FetchAllAsync<PresentationRow>(sql, SqlParams.Positional(values));
            return rows.Select(r => r.ToDto()).ToList();
        });

        api.MapPost("/presentations", async (PresentationCreate data, Db db) =>
        {
            var url = (data.Url ?? "").Trim();
            if (url.Length == 0) throw ApiException.BadRequest("Paste the video link");

            var videoId = ProjectVideos.ExtractId(url);
            if (videoId is null)
                throw ApiException.BadRequest("That is not a YouTube link");

            if (data.ProjectId <= 0) throw ApiException.BadRequest("Pick the project being presented");
            await EnsureProjectAsync(db, data.ProjectId);

            var week = MondayOf(data.WeekStart) ?? MondayOf(DateTime.UtcNow)!.Value;

            // The unique index would reject this anyway; catching it here lets
            // us say which project and week it clashes with.
            var clash = await db.FetchOneAsync<int?>(
                "SELECT TOP 1 Id FROM dbo.WeeklyPresentations WHERE ProjectId=@p0 AND WeekStart=@p1 AND VideoId=@p2",
                SqlParams.Positional(data.ProjectId, week, videoId));
            if (clash is not null)
                throw ApiException.BadRequest("That video is already filed for this project and week");

            var newId = await db.InsertReturningIdAsync(
                """
                INSERT INTO dbo.WeeklyPresentations
                       (ProjectId, PresenterId, WeekStart, Title, [Description], VideoUrl, VideoId, SortOrder)
                VALUES (@p0, @p1, @p2, @p3, @p4, @p5, @p6, @p7)
                """,
                SqlParams.Positional(data.ProjectId, data.PresenterId, week,
                    Trimmed(data.Title), Trimmed(data.Description), url, videoId,
                    data.SortOrder ?? 0));

            return await FetchOneOrThrowAsync(db, newId);
        });

        api.MapPatch("/presentations/{id:int}", async (int id, PresentationUpdate data, Db db) =>
        {
            var fields = new List<string>();
            var values = new List<object?>();

            void Set(string column, object? value)
            {
                if (value is null) return;
                fields.Add($"{column}={SqlParams.Name(values.Count)}");
                values.Add(value);
            }

            if (data.ProjectId is > 0)
            {
                await EnsureProjectAsync(db, data.ProjectId.Value);
                Set("ProjectId", data.ProjectId);
            }
            Set("PresenterId", data.PresenterId);
            Set("WeekStart", MondayOf(data.WeekStart));
            Set("SortOrder", data.SortOrder);

            // Title and description are text the user can legitimately clear,
            // so an empty string means "blank it" rather than "leave alone".
            if (data.Title is not null) Set("Title", Trimmed(data.Title) ?? (object?)"");
            if (data.Description is not null) Set("[Description]", Trimmed(data.Description) ?? (object?)"");

            if (data.Url is not null)
            {
                var url = data.Url.Trim();
                var videoId = ProjectVideos.ExtractId(url);
                if (videoId is null) throw ApiException.BadRequest("That is not a YouTube link");
                Set("VideoUrl", url);
                Set("VideoId", videoId);
            }

            if (fields.Count == 0) return await FetchOneOrThrowAsync(db, id);

            fields.Add("UpdatedAt=SYSUTCDATETIME()");
            var affected = await db.ExecuteAsync(
                $"UPDATE dbo.WeeklyPresentations SET {string.Join(", ", fields)} WHERE Id={SqlParams.Name(values.Count)}",
                SqlParams.Positional(values.Append(id)));
            if (affected == 0) throw ApiException.NotFound("Presentation not found");

            return await FetchOneOrThrowAsync(db, id);
        });

        api.MapDelete("/presentations/{id:int}", async (int id, Db db) =>
        {
            var affected = await db.ExecuteAsync(
                "DELETE FROM dbo.WeeklyPresentations WHERE Id=@p0", SqlParams.Positional(id));
            if (affected == 0) throw ApiException.NotFound("Presentation not found");
            return Results.Ok(new { ok = true });
        });

        return api;
    }

    internal const string SelectSql = """
        SELECT w.Id, w.ProjectId, w.PresenterId, w.WeekStart, w.Title, w.[Description],
               w.VideoUrl, w.VideoId, w.SortOrder, w.CreatedAt, w.UpdatedAt,
               p.Name AS ProjectName, p.Code AS ProjectCode, p.Color AS ProjectColor,
               m.Name AS PresenterName
          FROM dbo.WeeklyPresentations w
          JOIN dbo.Projects p          ON p.Id = w.ProjectId
          LEFT JOIN dbo.TeamMembers m  ON m.Id = w.PresenterId
        """;

    internal static string? Trimmed(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    /// <summary>
    /// The Monday on or before the given date. Weeks are stored as their Monday
    /// so that two people entering "this week" on different days land on the
    /// same row, whatever the server's first-day-of-week happens to be.
    /// </summary>
    internal static DateTime? MondayOf(string? date)
    {
        if (string.IsNullOrWhiteSpace(date)) return null;
        if (!DateTime.TryParse(date, System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.None, out var parsed))
            throw ApiException.BadRequest($"'{date}' is not a date (expected yyyy-MM-dd)");
        return MondayOf(parsed);
    }

    internal static DateTime? MondayOf(DateTime value)
    {
        var offset = ((int)value.DayOfWeek + 6) % 7; // Sunday counts as the 7th day
        return value.Date.AddDays(-offset);
    }

    internal static async Task EnsureProjectAsync(Db db, int projectId)
    {
        var exists = await db.FetchOneAsync<int?>(
            "SELECT TOP 1 Id FROM dbo.Projects WHERE Id=@p0", SqlParams.Positional(projectId));
        if (exists is null) throw ApiException.NotFound("Project not found");
    }

    internal static async Task<PresentationDto> FetchOneOrThrowAsync(Db db, int id)
    {
        var row = await db.FetchOneAsync<PresentationRow>(
            SelectSql + " WHERE w.Id=@p0", SqlParams.Positional(id))
            ?? throw ApiException.NotFound("Presentation not found");
        return row.ToDto();
    }
}
