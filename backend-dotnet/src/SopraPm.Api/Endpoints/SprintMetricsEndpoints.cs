using Microsoft.AspNetCore.Mvc;
using SopraPm.Api.Data;
using SopraPm.Api.Http;
using SopraPm.Api.Models;

namespace SopraPm.Api.Endpoints;

/// <summary>
/// Sprint as a weekly commitment rather than a folder: what was committed
/// against capacity, what is done, and what is at risk of carrying over.
///
/// Story points are the unit, not task counts — a sprint of five one-point
/// chores is not the same commitment as one five-point item.
/// </summary>
public static class SprintMetricsEndpoints
{
    public static RouteGroupBuilder MapSprintMetricsEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/sprints/{sprintId:int}/metrics", async (int sprintId, Db db) =>
        {
            var sprint = await db.FetchOneAsync<SprintRow>(
                "SELECT * FROM dbo.Sprints WHERE Id=@p0", SqlParams.Positional(sprintId))
                ?? throw ApiException.NotFound("Sprint not found");

            var items = await db.FetchAllAsync<BacklogItemRow>(
                $"SELECT {BacklogEndpoints.ItemColumns} FROM dbo.BacklogItems WHERE SprintId=@p0",
                SqlParams.Positional(sprintId));

            var blockedIds = await db.FetchAllAsync<int>(
                """
                SELECT DISTINCT b.Id
                  FROM dbo.BacklogItems b
                  JOIN dbo.Tasks t ON t.BacklogItemId = b.Id
                 WHERE b.SprintId = @p0
                   AND t.Blocker IS NOT NULL AND LTRIM(RTRIM(t.Blocker)) <> ''
                """,
                SqlParams.Positional(sprintId));

            var today = DateTime.Today;
            var committed = items.Sum(i => i.StoryPoints);
            var done = items.Where(i => i.Status == "Done").Sum(i => i.StoryPoints);
            var overdue = items.Count(i =>
                i.Status != "Done" && i.TargetDate is not null && i.TargetDate < today);

            // Anything unfinished when the timebox ends is a carry-over candidate —
            // the PM decides, nothing moves automatically.
            var carryOver = items
                .Where(i => i.Status != "Done")
                .Select(i => new CarryOverCandidateDto
                {
                    Id = i.Id,
                    WbRef = i.WbRef,
                    Title = i.Title,
                    Status = i.Status,
                    StoryPoints = i.StoryPoints,
                    PercentDone = i.PercentDone,
                    Blocked = blockedIds.Contains(i.Id),
                })
                .OrderByDescending(x => x.StoryPoints)
                .ToList();

            return new SprintMetricsDto
            {
                SprintId = sprint.Id,
                Name = sprint.Name,
                Quarter = sprint.Quarter,
                StartDate = RowHelpers.IsoDate(sprint.StartDate),
                EndDate = RowHelpers.IsoDate(sprint.EndDate),
                Status = sprint.Status,
                Goal = sprint.Goal,
                CapacitySp = sprint.CapacitySp,
                CommittedSp = committed,
                DoneSp = done,
                RemainingSp = committed - done,
                Progress = RowHelpers.Pct(done, committed),
                Utilization = RowHelpers.Pct(committed, sprint.CapacitySp),
                OverCapacitySp = Math.Max(0, committed - sprint.CapacitySp),
                Items = new SprintItemCountsDto
                {
                    Total = items.Count,
                    Done = items.Count(i => i.Status == "Done"),
                    InProgress = items.Count(i => i.Status == "In Progress"),
                    InReview = items.Count(i => i.Status == "In Review"),
                    Pending = items.Count(i => i.Status == "Pending"),
                    Backlog = items.Count(i => i.Status == "Backlog"),
                },
                Risks = new SprintRisksDto
                {
                    Blocked = blockedIds.Count,
                    Overdue = overdue,
                    CarryOverCandidates = carryOver.Count,
                },
                CarryOver = carryOver,
            };
        });

        api.MapPost("/sprints/{sprintId:int}/carry-over", async (
            int sprintId, CarryOverRequest data, Db db) =>
        {
            if (data.ItemIds is null || data.ItemIds.Count == 0)
                throw ApiException.BadRequest("Pick at least one item to carry over");

            // "Return to backlog" is target = null; otherwise the target sprint
            // must exist and still be open.
            if (data.TargetSprintId is int target)
            {
                var sprint = await db.FetchOneAsync<SprintRow>(
                    "SELECT * FROM dbo.Sprints WHERE Id=@p0", SqlParams.Positional(target))
                    ?? throw ApiException.BadRequest($"Sprint {target} does not exist");
                if (string.Equals(sprint.Status, "Completed", StringComparison.OrdinalIgnoreCase))
                    throw ApiException.BadRequest($"Sprint {sprint.Name} is already completed.");
            }

            var moved = 0;
            foreach (var id in data.ItemIds)
            {
                moved += await db.ExecuteAsync(
                    "UPDATE dbo.BacklogItems SET SprintId=@p0 WHERE Id=@p1 AND SprintId=@p2",
                    SqlParams.Positional(data.TargetSprintId, id, sprintId));
            }

            return new Dictionary<string, object?>
            {
                ["ok"] = true,
                ["moved"] = moved,
                ["target_sprint_id"] = data.TargetSprintId,
            };
        });

        return api;
    }
}
