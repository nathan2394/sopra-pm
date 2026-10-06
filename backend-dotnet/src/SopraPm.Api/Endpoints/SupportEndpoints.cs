using Microsoft.AspNetCore.Mvc;
using SopraPm.Api.Data;
using SopraPm.Api.Http;
using SopraPm.Api.Models;

namespace SopraPm.Api.Endpoints;

/// <summary>
/// Support requests raised off a blocked task — the existing dbo.PendingSupports
/// table, which already had the right shape but no API or UI.
///
/// A blocker says "this is stuck"; a support request says "and I need YOU to
/// unstick it", which is the part that was missing.
/// </summary>
public static class SupportEndpoints
{
    private const string Waiting = "WAITING";
    private const string Resolved = "RESOLVED";
    private const string Cancelled = "CANCELLED";

    public static RouteGroupBuilder MapSupportEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/supports", async (
            [FromQuery(Name = "status")] string? status,
            [FromQuery(Name = "target_member_id")] int? targetId,
            [FromQuery(Name = "requester_id")] int? requesterId,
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
            Filter("s.[Status] = {0}", status);
            Filter("s.TargetMemberId = {0}", targetId);
            Filter("s.RequesterId = {0}", requesterId);

            var sql = """
                SELECT s.Id, s.SourceTaskId, s.RequesterId, s.TargetMemberId, s.[Message],
                       s.[Status], s.CreatedAt, s.ResolvedAt,
                       t.Title AS TaskTitle, t.Blocker AS TaskBlocker,
                       b.Id AS BacklogItemId, b.WbRef AS ItemWbRef, b.Title AS ItemTitle,
                       p.Name AS ProjectName, p.Code AS ProjectCode,
                       req.Name AS RequesterName, tgt.Name AS TargetMemberName
                  FROM dbo.PendingSupports s
                  JOIN dbo.Tasks t        ON t.Id = s.SourceTaskId
                  JOIN dbo.BacklogItems b ON b.Id = t.BacklogItemId
                  LEFT JOIN dbo.Projects p    ON p.Id = b.ProjectId
                  LEFT JOIN dbo.TeamMembers req ON req.Id = s.RequesterId
                  LEFT JOIN dbo.TeamMembers tgt ON tgt.Id = s.TargetMemberId
                """;
            if (where.Count > 0) sql += " WHERE " + string.Join(" AND ", where);
            sql += " ORDER BY CASE WHEN s.[Status]='WAITING' THEN 0 ELSE 1 END, s.CreatedAt DESC";

            var rows = await db.FetchAllAsync<SupportRow>(sql, SqlParams.Positional(values));
            return rows.Select(r => r.ToDto()).ToList();
        });

        api.MapPost("/tasks/{taskId:int}/support", async (int taskId, SupportCreate data, Db db) =>
        {
            var message = (data.Message ?? "").Trim();
            if (message.Length == 0) throw ApiException.BadRequest("Say what you need help with");
            if (data.TargetMemberId is null) throw ApiException.BadRequest("Pick who should help");

            var task = await db.FetchOneAsync<TaskRow>(
                "SELECT Id, Title, BacklogItemId, AssigneeId, [Status], Blocker FROM dbo.Tasks WHERE Id=@p0",
                SqlParams.Positional(taskId)) ?? throw ApiException.NotFound("Task not found");

            // The requester defaults to whoever owns the task.
            var requesterId = data.RequesterId ?? task.AssigneeId;

            var newId = await db.InsertReturningIdAsync(
                """
                INSERT INTO dbo.PendingSupports (SourceTaskId, RequesterId, TargetMemberId, [Message], [Status])
                VALUES (@p0, @p1, @p2, @p3, @p4)
                """,
                SqlParams.Positional(taskId, requesterId, data.TargetMemberId, message, Waiting));

            return await FetchSupportAsync(db, newId);
        });

        api.MapPatch("/supports/{supportId:int}", async (int supportId, SupportUpdate data, Db db) =>
        {
            var status = (data.Status ?? "").Trim().ToUpperInvariant();
            if (status is not (Waiting or Resolved or Cancelled))
                throw ApiException.BadRequest("Status must be WAITING, RESOLVED or CANCELLED");

            var affected = await db.ExecuteAsync(
                """
                UPDATE dbo.PendingSupports
                   SET [Status] = @p0,
                       ResolvedAt = CASE WHEN @p0 = 'WAITING' THEN NULL ELSE GETDATE() END
                 WHERE Id = @p1
                """,
                SqlParams.Positional(status, supportId));
            if (affected == 0) throw ApiException.NotFound("Support request not found");

            return await FetchSupportAsync(db, supportId);
        });

        api.MapDelete("/supports/{supportId:int}", async (int supportId, Db db) =>
        {
            var affected = await db.ExecuteAsync(
                "DELETE FROM dbo.PendingSupports WHERE Id=@p0", SqlParams.Positional(supportId));
            if (affected == 0) throw ApiException.NotFound("Support request not found");
            return Results.Ok(new { ok = true });
        });

        return api;
    }

    private static async Task<SupportDto> FetchSupportAsync(Db db, int id)
    {
        var row = await db.FetchOneAsync<SupportRow>(
            """
            SELECT s.Id, s.SourceTaskId, s.RequesterId, s.TargetMemberId, s.[Message],
                   s.[Status], s.CreatedAt, s.ResolvedAt,
                   t.Title AS TaskTitle, t.Blocker AS TaskBlocker,
                   b.Id AS BacklogItemId, b.WbRef AS ItemWbRef, b.Title AS ItemTitle,
                   p.Name AS ProjectName, p.Code AS ProjectCode,
                   req.Name AS RequesterName, tgt.Name AS TargetMemberName
              FROM dbo.PendingSupports s
              JOIN dbo.Tasks t        ON t.Id = s.SourceTaskId
              JOIN dbo.BacklogItems b ON b.Id = t.BacklogItemId
              LEFT JOIN dbo.Projects p      ON p.Id = b.ProjectId
              LEFT JOIN dbo.TeamMembers req ON req.Id = s.RequesterId
              LEFT JOIN dbo.TeamMembers tgt ON tgt.Id = s.TargetMemberId
             WHERE s.Id = @p0
            """,
            SqlParams.Positional(id)) ?? throw ApiException.NotFound("Support request not found");
        return row.ToDto();
    }
}
