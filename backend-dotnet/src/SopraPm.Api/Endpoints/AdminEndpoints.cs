using SopraPm.Api.Data;

namespace SopraPm.Api.Endpoints;

/// <summary>
/// Data-quality checks (guideline §32). The live database has lost most of its
/// foreign keys, so referential integrity now rests on the API alone — this
/// endpoint is how you find out when something slipped past it.
///
/// Read-only and behind the normal bearer token; it reports, it never repairs.
/// </summary>
public static class AdminEndpoints
{
    public static RouteGroupBuilder MapAdminEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/admin/data-integrity", async (Db db) =>
        {
            var checks = new (string Name, string Description, string Sql)[]
            {
                ("backlog_without_project", "Backlog items pointing at a project that no longer exists",
                 "SELECT COUNT(*) FROM dbo.BacklogItems b WHERE b.ProjectId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Projects p WHERE p.Id=b.ProjectId)"),
                ("backlog_without_sprint", "Backlog items pointing at a sprint that no longer exists",
                 "SELECT COUNT(*) FROM dbo.BacklogItems b WHERE b.SprintId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Sprints s WHERE s.Id=b.SprintId)"),
                ("backlog_bad_assignee", "Backlog assignees that are not team members",
                 """
                 SELECT COUNT(*) FROM dbo.BacklogItems b
                  WHERE (b.DevAssigneeId     IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.TeamMembers m WHERE m.Id=b.DevAssigneeId))
                     OR (b.QaAssigneeId      IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.TeamMembers m WHERE m.Id=b.QaAssigneeId))
                     OR (b.UiuxAssigneeId    IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.TeamMembers m WHERE m.Id=b.UiuxAssigneeId))
                     OR (b.DataEngAssigneeId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.TeamMembers m WHERE m.Id=b.DataEngAssigneeId))
                 """),
                ("orphan_activity", "Activity rows whose backlog item was deleted (no FK on the live DB)",
                 "SELECT COUNT(*) FROM dbo.Activity a WHERE NOT EXISTS (SELECT 1 FROM dbo.BacklogItems b WHERE b.Id=a.ItemId)"),
                ("task_without_backlog", "Tasks whose backlog item is missing",
                 "SELECT COUNT(*) FROM dbo.Tasks t WHERE NOT EXISTS (SELECT 1 FROM dbo.BacklogItems b WHERE b.Id=t.BacklogItemId)"),
                ("task_without_workdate", "Tasks with no work date — invisible to the daily view",
                 "SELECT COUNT(*) FROM dbo.Tasks WHERE WorkDate IS NULL"),
                ("task_legacy_status", "Tasks still holding a pre-migration-007 status value",
                 "SELECT COUNT(*) FROM dbo.Tasks WHERE [Status] NOT IN ('Complete','Incomplete')"),
                ("backlog_invalid_status", "Backlog items with a status outside the agreed five",
                 "SELECT COUNT(*) FROM dbo.BacklogItems WHERE [Status] NOT IN ('Backlog','In Progress','Pending','In Review','Done')"),
                ("sprint_bad_dates", "Sprints that end before they start",
                 "SELECT COUNT(*) FROM dbo.Sprints WHERE EndDate < StartDate"),
                ("sprint_overlap_same_quarter", "Sprints in the same quarter whose dates overlap",
                 """
                 SELECT COUNT(*) FROM dbo.Sprints a
                  JOIN dbo.Sprints b ON b.Id > a.Id AND b.Quarter = a.Quarter
                   AND a.StartDate <= b.EndDate AND b.StartDate <= a.EndDate
                 """),
                ("done_without_actual_date", "Items marked Done with no delivery date — they vanish from the weekly report",
                 "SELECT COUNT(*) FROM dbo.BacklogItems WHERE [Status]='Done' AND ActualDate IS NULL"),
                ("support_dangling_task", "Support requests whose source task was deleted",
                 "SELECT COUNT(*) FROM dbo.PendingSupports s WHERE NOT EXISTS (SELECT 1 FROM dbo.Tasks t WHERE t.Id=s.SourceTaskId)"),
            };

            var results = new List<Dictionary<string, object?>>();
            foreach (var (name, description, sql) in checks)
            {
                var count = await db.FetchOneAsync<int>(sql);
                results.Add(new Dictionary<string, object?>
                {
                    ["check"] = name,
                    ["description"] = description,
                    ["count"] = count,
                    ["ok"] = count == 0,
                });
            }

            return new Dictionary<string, object?>
            {
                ["checked_at"] = DateTime.Now.ToString("yyyy-MM-ddTHH:mm:ss"),
                ["failing"] = results.Count(r => !(bool)r["ok"]!),
                ["checks"] = results,
            };
        });

        return api;
    }
}
