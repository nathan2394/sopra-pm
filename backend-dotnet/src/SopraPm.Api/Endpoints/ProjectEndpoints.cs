using Dapper;
using SopraPm.Api.Auth;
using SopraPm.Api.Data;
using SopraPm.Api.Http;
using SopraPm.Api.Models;
using static SopraPm.Api.Data.RowHelpers;

namespace SopraPm.Api.Endpoints;

public static class ProjectEndpoints
{
    public static RouteGroupBuilder MapProjectEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/projects", async (Db db) =>
        {
            var rows = await db.FetchAllAsync<ProjectRow>("SELECT * FROM dbo.Projects ORDER BY Id");
            var controllers = await HasQaControllerSchemaAsync(db)
                ? await db.FetchAllAsync<ProjectQaControllerRow>(
                    "SELECT ProjectId, MemberId FROM dbo.ProjectQaControllers")
                : new List<ProjectQaControllerRow>();
            var byProject = controllers
                .GroupBy(c => c.ProjectId)
                .ToDictionary(g => g.Key, g => g.Select(c => c.MemberId).ToList());
            return rows.Select(r =>
            {
                var dto = r.ToDto();
                dto.QaControllerIds = byProject.GetValueOrDefault(r.Id) ?? new List<int>();
                return dto;
            }).ToList();
        });

        api.MapPost("/projects", async (ProjectCreate data, HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireProjectManagerAsync(db, http.CurrentUser());
            await RequireQaSchemaAsync(db);
            var controllers = await ValidateQaControllersAsync(db, data.QaControllerIds);
            var members = await ValidateMembersAsync(db, data.MemberIds);

            var newId = await db.TransactionAsync(async (conn, transaction) =>
            {
                var id = await conn.ExecuteScalarAsync<int?>(
                    """
                    INSERT INTO dbo.Projects (Name, Code, [Description], [System], OwnerId, Color, [Status])
                    VALUES (@p0, @p1, @p2, @p3, @p4, @p5, @p6);
                    SELECT CAST(SCOPE_IDENTITY() AS INT);
                    """,
                    SqlParams.Positional(data.Name, data.Code, data.Description, data.System,
                        data.OwnerId, data.Color, data.Status),
                    transaction);

                if (id is null) throw new InvalidOperationException("Project insert did not return an id");
                await ReplaceQaControllersAsync(conn, transaction, id.Value, controllers);

                if (members.Count > 0)
                    await conn.ExecuteAsync(
                        "UPDATE dbo.Projects SET MemberIds=@p0 WHERE Id=@p1",
                        SqlParams.Positional(CsvJoin(members.Select(i => i.ToString())), id.Value),
                        transaction);

                await conn.ExecuteAsync(
                    """
                    INSERT INTO dbo.QaProjectPeriods
                        (ProjectId, [Environment], Name, StartDate, [Status])
                    VALUES (@p0, 'Production', 'Production lifetime', CONVERT(date, SYSUTCDATETIME()), 'Active')
                    """,
                    SqlParams.Positional(id.Value),
                    transaction);
                return id.Value;
            });

            return await FetchProjectDtoAsync(db, newId);
        });

        api.MapGet("/projects/{projectId:int}", async (int projectId, Db db) =>
            await FetchProjectDtoAsync(db, projectId));

        api.MapPatch("/projects/{projectId:int}", async (
            int projectId, ProjectUpdate data, HttpContext http, Db db) =>
        {
            var current = await FetchProjectDtoAsync(db, projectId);
            var membersChanged = Differs(data.MemberIds, current.MemberIds);
            if (membersChanged || Differs(data.QaControllerIds, current.QaControllerIds))
                await ProjectAccess.RequireProjectManagerAsync(db, http.CurrentUser());
            List<int>? members = membersChanged
                ? await ValidateMembersAsync(db, data.MemberIds!)
                : null;
            List<int>? controllers = data.QaControllerIds is null
                ? null
                : await ValidateQaControllersAsync(db, data.QaControllerIds);

            await db.TransactionAsync(async (conn, transaction) =>
            {
                var fields = new List<string>();
                var values = new List<object?>();

                void Set(string column, object? value)
                {
                    if (value is null) return;
                    fields.Add($"{column}={SqlParams.Name(values.Count)}");
                    values.Add(value);
                }

                Set("Name", data.Name);
                Set("Code", data.Code);
                Set("[Description]", data.Description);
                Set("[System]", data.System);
                Set("OwnerId", data.OwnerId);
                Set("Color", data.Color);
                Set("[Status]", data.Status);
                if (data.Videos is not null)
                {
                    fields.Add($"Videos={SqlParams.Name(values.Count)}");
                    values.Add(ProjectVideos.Serialize(data.Videos));
                }

                if (members is not null)
                {
                    fields.Add($"MemberIds={SqlParams.Name(values.Count)}");
                    values.Add(CsvJoin(members.Select(i => i.ToString())));
                }

                if (fields.Count > 0)
                {
                    values.Add(projectId);
                    await conn.ExecuteAsync(
                        $"UPDATE dbo.Projects SET {string.Join(", ", fields)} WHERE Id={SqlParams.Name(values.Count - 1)}",
                        SqlParams.Positional(values),
                        transaction);
                }

                if (controllers is not null)
                    await ReplaceQaControllersAsync(conn, transaction, projectId, controllers);

                return true;
            });

            return await FetchProjectDtoAsync(db, projectId);
        });

        api.MapDelete("/projects/{projectId:int}", async (int projectId,HttpContext http, Db db) =>
        {
            await ProjectAccess.RequireSuperAdminAsync(db, http.CurrentUser());

            var affected = await db.TransactionAsync(async (conn, transaction) =>
            {
                await conn.ExecuteAsync(
                    "UPDATE dbo.QaFindings SET QaPeriodId=NULL WHERE ProjectId=@p0",
                    SqlParams.Positional(projectId),
                    transaction);
                return await conn.ExecuteAsync(
                    "DELETE FROM dbo.Projects WHERE Id=@p0",
                    SqlParams.Positional(projectId),
                    transaction);
            });
            if (affected == 0) throw ApiException.NotFound("Project not found");
            return Results.Ok(new { ok = true });
        });

        api.MapGet("/projects/{projectId:int}/summary", async (int projectId, Db db) =>
        {
            var project = await FetchProjectDtoAsync(db, projectId);
            var items = await db.FetchAllAsync<BacklogItemRow>(
                $"SELECT {BacklogEndpoints.ItemColumns} FROM dbo.BacklogItems WHERE ProjectId=@p0",
                SqlParams.Positional(projectId));

            var totalSp = items.Sum(i => i.StoryPoints);
            var doneSp = items.Where(i => i.Status == "Done").Sum(i => i.StoryPoints);
            var phases = new Dictionary<string, PhaseSummaryDto>();
            foreach (var item in items)
            {
                var phaseName = string.IsNullOrEmpty(item.Phase) ? "Unphased" : item.Phase;
                if (!phases.TryGetValue(phaseName, out var phase))
                {
                    phase = new PhaseSummaryDto { Phase = phaseName };
                    phases[phaseName] = phase;
                }

                phase.Items += 1;
                phase.TotalSp += item.StoryPoints;
                switch (item.Status)
                {
                    case "Done":
                        phase.DoneSp += item.StoryPoints;
                        phase.Done += 1;
                        break;
                    case "Pending":
                        phase.Pending += 1;
                        break;
                    case "In Progress":
                        phase.InProgress += 1;
                        break;
                    case "In Review":
                        phase.InReview += 1;
                        break;
                    default:
                        phase.Backlog += 1;
                        break;
                }
            }

            var phaseList = phases.Values.OrderBy(p => p.Phase, StringComparer.Ordinal).ToList();
            foreach (var phase in phaseList) phase.CompletionPct = Pct(phase.DoneSp, phase.TotalSp);

            return new ProjectSummaryDto
            {
                Project = project,
                Items = items.Count,
                TotalSp = totalSp,
                DoneSp = doneSp,
                CompletionPct = Pct(doneSp, totalSp),
                Phases = phaseList,
            };
        });

        return api;
    }

    internal static async Task<List<int>> ValidateQaControllersAsync(Db db, IEnumerable<int> requested)
    {
        var ids = requested.Distinct().ToList();
        if (ids.Count == 0)
            throw ApiException.BadRequest("Every project requires at least one QA controller.");

        var rows = await db.FetchAllAsync<TeamMemberRow>(
            $"SELECT * FROM dbo.TeamMembers WHERE Id IN ({string.Join(",", ids.Select((_, i) => $"@p{i}"))})",
            SqlParams.Positional(ids.Cast<object?>()));
        if (rows.Count != ids.Count)
            throw ApiException.BadRequest("One or more QA controllers do not exist.");
        if (rows.Any(r => !string.Equals(r.Role, "QA", StringComparison.OrdinalIgnoreCase)))
            throw ApiException.BadRequest("QA controllers must be team members with the QA role.");
        return ids;
    }

    private static async Task<List<int>> ValidateMembersAsync(Db db, IEnumerable<int> requested)
    {
        var ids = requested.Distinct().OrderBy(i => i).ToList();
        if (ids.Count == 0) return ids;
        if (!await ProjectAccess.HasSchemaAsync(db))
            throw ApiException.ServiceUnavailable(
                "Run database migration 020_project_member_ids.sql first.");

        var rows = await db.FetchAllAsync<TeamMemberRow>(
            $"SELECT * FROM dbo.TeamMembers WHERE Id IN ({string.Join(",", ids.Select((_, i) => $"@p{i}"))})",
            SqlParams.Positional(ids.Cast<object?>()));
        if (rows.Count != ids.Count)
            throw ApiException.BadRequest("One or more project members do not exist.");
        if (rows.Any(r => !ProjectAccess.MemberRoles.Contains(r.Role, StringComparer.OrdinalIgnoreCase)))
            throw ApiException.BadRequest("Project members must be Backend Dev, AI Engineer, or UI/UX.");
        return ids;
    }

    private static bool Differs(IEnumerable<int>? next, List<int> current) =>
        next is not null && !next.ToHashSet().SetEquals(current);

    private static async Task ReplaceQaControllersAsync(
        Microsoft.Data.SqlClient.SqlConnection conn,
        Microsoft.Data.SqlClient.SqlTransaction transaction,
        int projectId,
        IEnumerable<int> controllers)
    {
        await conn.ExecuteAsync(
            "DELETE FROM dbo.ProjectQaControllers WHERE ProjectId=@p0",
            SqlParams.Positional(projectId),
            transaction);
        foreach (var memberId in controllers)
            await conn.ExecuteAsync(
                "INSERT INTO dbo.ProjectQaControllers (ProjectId, MemberId) VALUES (@p0, @p1)",
                SqlParams.Positional(projectId, memberId),
                transaction);
    }

    internal static async Task<ProjectDto> FetchProjectDtoAsync(Db db, int projectId)
    {
        var row = await FetchProjectAsync(db, projectId);
        var controllers = await HasQaControllerSchemaAsync(db)
            ? await db.FetchAllAsync<int>(
                "SELECT MemberId FROM dbo.ProjectQaControllers WHERE ProjectId=@p0 ORDER BY MemberId",
                SqlParams.Positional(projectId))
            : new List<int>();
        var dto = row.ToDto();
        dto.QaControllerIds = controllers;
        return dto;
    }

    private static async Task<bool> HasQaControllerSchemaAsync(Db db) =>
        await db.FetchOneAsync<int>(
            "SELECT CASE WHEN OBJECT_ID('dbo.ProjectQaControllers', 'U') IS NULL THEN 0 ELSE 1 END") == 1;

    private static async Task RequireQaSchemaAsync(Db db)
    {
        var ready = await db.FetchOneAsync<int>(
            """
            SELECT CASE
                WHEN OBJECT_ID('dbo.ProjectQaControllers', 'U') IS NULL
                  OR OBJECT_ID('dbo.QaProjectPeriods', 'U') IS NULL
                THEN 0 ELSE 1 END
            """) == 1;
        if (!ready)
            throw ApiException.ServiceUnavailable(
                "Run QA migrations 013 and 014 before creating a project with QA controls.");
    }

    private static async Task<ProjectRow> FetchProjectAsync(Db db, int projectId) =>
        await db.FetchOneAsync<ProjectRow>(
            "SELECT * FROM dbo.Projects WHERE Id=@p0", SqlParams.Positional(projectId))
        ?? throw ApiException.NotFound("Project not found");
}
