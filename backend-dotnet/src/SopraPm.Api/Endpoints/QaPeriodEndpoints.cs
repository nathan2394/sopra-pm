using SopraPm.Api.Auth;
using SopraPm.Api.Data;
using SopraPm.Api.Http;
using SopraPm.Api.Models;
using static SopraPm.Api.Data.RowHelpers;

namespace SopraPm.Api.Endpoints;

public static class QaPeriodEndpoints
{
    internal const string Columns = """
        qp.Id, qp.ProjectId, p.Name AS ProjectName, p.Code AS ProjectCode,
        p.Color AS ProjectColor, qp.[Environment], qp.Name, qp.StartDate,
        qp.EndDate, qp.[Status], qp.ClosedAt,
        ISNULL(f.FindingCount, 0) AS FindingCount,
        ISNULL(f.OpenCount, 0) AS OpenCount,
        ISNULL(f.CriticalCount, 0) AS CriticalCount
        FROM dbo.QaProjectPeriods qp
        JOIN dbo.Projects p ON p.Id = qp.ProjectId
        OUTER APPLY (
            SELECT COUNT(*) AS FindingCount,
                   SUM(CASE WHEN [Status] NOT IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS OpenCount,
                   SUM(CASE WHEN Severity = 'Critical' AND [Status] <> 'Closed' THEN 1 ELSE 0 END) AS CriticalCount
              FROM dbo.QaFindings qf
             WHERE qf.QaPeriodId = qp.Id
        ) f
        """;

    public static RouteGroupBuilder MapQaPeriodEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/qa-periods", async (int? project_id, HttpContext http, Db db) =>
        {
            await RequireSchemaAsync(db);
            var filters = new List<string>();
            if (project_id.HasValue) filters.Add("qp.ProjectId=@p0");
            var visible = await ProjectAccess.VisibleProjectIdsAsync(db, http.CurrentUser());
            if (visible is not null) filters.Add(ProjectAccess.InClause("qp.ProjectId", visible));
            var where = filters.Count == 0 ? "" : $" WHERE {string.Join(" AND ", filters)}";
            var rows = await db.FetchAllAsync<QaPeriodRow>(
                $"SELECT {Columns}{where} ORDER BY p.Name, qp.[Environment], qp.StartDate DESC",
                project_id.HasValue ? SqlParams.Positional(project_id.Value) : null);
            return rows.Select(r => r.ToDto()).ToList();
        });

        api.MapPost("/qa-periods", async (QaPeriodCreate data, HttpContext http, Db db) =>
        {
            await RequireSchemaAsync(db);
            await ProjectEndpoints.FetchProjectDtoAsync(db, data.ProjectId);
            await ProjectAccess.RequireTesterAsync(db, http.CurrentUser(), data.ProjectId);
            if (data.Environment is "Production")
                throw ApiException.BadRequest("Production uses its lifetime period and cannot be created again.");
            if (data.Environment is not ("SIT" or "Testing"))
                throw ApiException.BadRequest("Environment must be SIT, Testing or Production.");

            var label = data.Environment == "Testing" ? "UAT" : "SIT";
            if (string.IsNullOrWhiteSpace(data.EndDate))
                throw ApiException.BadRequest($"A {label} period requires an end date.");
            if (!DateOnly.TryParse(data.StartDate, out var startDate) ||
                !DateOnly.TryParse(data.EndDate, out var endDate))
                throw ApiException.BadRequest($"Use valid {label} start and end dates.");
            if (endDate < startDate)
                throw ApiException.BadRequest($"The {label} end date cannot be before its start date.");

            var active = await db.FetchOneAsync<int>(
                "SELECT COUNT(*) FROM dbo.QaProjectPeriods WHERE ProjectId=@p0 AND [Environment]=@p1 AND [Status]='Active'",
                SqlParams.Positional(data.ProjectId, data.Environment));
            if (active > 0)
                throw ApiException.BadRequest($"This project already has an active {label} period.");

            var id = await db.InsertReturningIdAsync(
                """
                INSERT INTO dbo.QaProjectPeriods
                    (ProjectId, [Environment], Name, StartDate, EndDate, [Status])
                VALUES (@p0, @p1, @p2, @p3, @p4, 'Active')
                """,
                SqlParams.Positional(
                    data.ProjectId,
                    data.Environment,
                    string.IsNullOrWhiteSpace(data.Name) ? $"{label} {data.StartDate}" : data.Name.Trim(),
                    data.StartDate,
                    data.EndDate));
            return (await FetchPeriodAsync(db, id)).ToDto();
        });

        api.MapPost("/qa-periods/{periodId:int}/close", async (int periodId, HttpContext http, Db db) =>
        {
            var period = await FetchPeriodAsync(db, periodId);
            await ProjectAccess.RequireTesterAsync(db, http.CurrentUser(), period.ProjectId);
            if (period.Environment == "Production")
                throw ApiException.BadRequest("The production lifetime period cannot be closed.");
            var affected = await db.ExecuteAsync(
                "UPDATE dbo.QaProjectPeriods SET [Status]='Closed', ClosedAt=SYSUTCDATETIME(), UpdatedAt=SYSUTCDATETIME() WHERE Id=@p0 AND [Status]='Active'",
                SqlParams.Positional(periodId));
            if (affected == 0)
                throw ApiException.BadRequest("This period is already closed.");
            return (await FetchPeriodAsync(db, periodId)).ToDto();
        });

        return api;
    }

    private static async Task<QaPeriodRow> FetchPeriodAsync(Db db, int periodId) =>
        await db.FetchOneAsync<QaPeriodRow>(
            $"SELECT {Columns} WHERE qp.Id=@p0",
            SqlParams.Positional(periodId))
        ?? throw ApiException.NotFound("QA period not found");

    private static async Task RequireSchemaAsync(Db db)
    {
        var ready = await db.FetchOneAsync<int>(
            "SELECT CASE WHEN OBJECT_ID('dbo.QaProjectPeriods', 'U') IS NULL THEN 0 ELSE 1 END") == 1;
        if (!ready)
            throw ApiException.ServiceUnavailable(
                "Run database migration 014_qa_project_periods.sql before using QA periods.");
    }
}
